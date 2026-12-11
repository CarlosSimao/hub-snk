/**
 * Camada em HTML por cima das guias, para o que o shell precisa mostrar na frente delas:
 * a lista de arquivos baixados (como a do navegador) e o aviso de "o HUB já está aberto".
 *
 * As guias são views que cobrem a janela abaixo da barra, então nada desenhado na barra
 * apareceria sobre elas. A camada é uma view própria, readicionada ao topo a cada uso.
 *
 * O download é salvo na pasta Downloads, sem diálogo — igual ao navegador. A página da
 * camada só enxerga id, nome, tamanho e estado: o caminho fica aqui, e abrir o arquivo é
 * sempre pelo id.
 */
import { existsSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { app, BrowserWindow, shell, WebContents, WebContentsView } from 'electron';
import { logEvento } from '../log';
import {
  estadoDoDownloadTerminado,
  motivoDaFalhaDoDownload,
  podeTentarDeNovo,
  type EstadoDoDownload,
} from './situacaoDoDownload';

/** O que a barra e a camada recebem de cada download — sem o caminho. */
export interface DownloadVisivel {
  id: number;
  nome: string;
  recebidos: number;
  total: number;
  estado: EstadoDoDownload;
  /** Por que falhou; vazio fora do estado `interrompido`. */
  motivo: string;
  /** O arquivo foi apagado ou movido depois de baixado. */
  sumiu: boolean;
  /** Se falhar, dá para baixar de novo: só o que veio de um GET http(s). */
  podeTentarDeNovo: boolean;
}

interface Download extends DownloadVisivel {
  caminho: string;
  /** Endereço e sessão de onde veio: é por eles que o "Tentar de novo" baixa outra vez. */
  url: string;
  sessao: Electron.Session;
}

export type TipoDoAviso = 'info' | 'perigo';

const LIMITE_DA_LISTA = 30;
const FUNDO_TRANSPARENTE = '#00000000';
const LARGURA_DO_AVISO = 380;
const ALTURA_DO_AVISO = 96;
const MARGEM = 16;
const DURACAO_DO_AVISO_MS = 5_000;

/** `relatorio.pdf` que já existe vira `relatorio (1).pdf`: nunca sobrescreve. */
export function nomeLivre(pasta: string, nome: string, existe: (c: string) => boolean): string {
  const limpo = basename(nome) || 'download';
  const ext = extname(limpo);
  const base = limpo.slice(0, limpo.length - ext.length);
  let candidato = limpo;
  for (let n = 1; existe(join(pasta, candidato)); n++) candidato = `${base} (${n})${ext}`;
  return join(pasta, candidato);
}

export class CamadaDoHub {
  readonly #janela: BrowserWindow;
  readonly #downloads: Download[] = [];
  #proximoId = 1;
  #camada: WebContentsView | null = null;
  #modo: 'downloads' | 'aviso' | null = null;
  #ancora = { x: 0, y: 0 };
  #avisoAtual: { titulo: string; texto: string; tipo: TipoDoAviso } | null = null;
  #temporizadorDoAviso: NodeJS.Timeout | null = null;
  #aoMudarDownloads: ((lista: DownloadVisivel[]) => void) | null = null;

  constructor(janela: BrowserWindow) {
    this.#janela = janela;
  }

  ehRemetente(remetente: WebContents): boolean {
    return remetente === this.#camada?.webContents;
  }

  aoMudarDownloads(cb: (lista: DownloadVisivel[]) => void): void {
    this.#aoMudarDownloads = cb;
  }

  listaDeDownloads(): DownloadVisivel[] {
    return this.#downloads.map(
      ({ caminho: _caminho, url: _url, sessao: _sessao, ...visivel }) => visivel,
    );
  }

  /** Chamado no `will-download` de qualquer sessão: define o destino e acompanha. */
  acompanhar(item: Electron.DownloadItem, sessao: Electron.Session, veioDeEnvio: boolean): void {
    const pasta = app.getPath('downloads');
    const caminho = nomeLivre(pasta, item.getFilename(), existsSync);
    item.setSavePath(caminho);
    const download: Download = {
      id: this.#proximoId++,
      nome: basename(caminho),
      caminho,
      recebidos: 0,
      total: item.getTotalBytes(),
      estado: 'baixando',
      motivo: '',
      sumiu: false,
      podeTentarDeNovo: podeTentarDeNovo(item.getURL(), veioDeEnvio),
      url: item.getURL(),
      sessao,
    };
    this.#downloads.unshift(download);
    this.#downloads.length = Math.min(this.#downloads.length, LIMITE_DA_LISTA);
    // Interrompido no `updated` fica parado sem nunca chegar ao `done`: já é a falha. Se o
    // Chromium retomar sozinho, volta a baixar.
    item.on('updated', (_e, estado) => {
      download.recebidos = item.getReceivedBytes();
      download.total = item.getTotalBytes();
      if (estado === 'interrupted') {
        this.#marcarFalha(download);
      } else if (download.estado === 'interrompido') {
        download.estado = 'baixando';
        download.motivo = '';
      }
      this.#publicar();
    });
    item.once('done', (_e, estado) => {
      download.recebidos = item.getReceivedBytes();
      const final = estadoDoDownloadTerminado(estado);
      if (final === 'interrompido') this.#marcarFalha(download);
      else download.estado = final;
      this.#publicar();
    });
    this.#publicar();
  }

  /**
   * A falha aparece fora da lista: o motivo fica na linha, e o aviso de canto chama para ela
   * (a lista aberta já mostra a linha, então o aviso não a cobre).
   */
  #marcarFalha(download: Download): void {
    if (download.estado === 'interrompido') return;
    download.estado = 'interrompido';
    download.motivo = motivoDaFalhaDoDownload(download.recebidos, download.total);
    logEvento('download-falhou', { nome: download.nome, recebidos: download.recebidos });
    if (this.#modo === 'downloads') return;
    this.mostrarAviso(
      'O download falhou',
      download.podeTentarDeNovo
        ? `${download.nome}. Abra os downloads para tentar de novo.`
        : `${download.nome}. Baixe de novo pela página de onde ele veio.`,
      'perigo',
    );
  }

  /** Baixa de novo, da mesma sessão, o arquivo de um download que falhou. */
  tentarDeNovo(id: number): boolean {
    const indice = this.#downloads.findIndex(
      (d) => d.id === id && d.estado === 'interrompido' && d.podeTentarDeNovo,
    );
    const download = this.#downloads[indice];
    if (!download) return false;
    this.#downloads.splice(indice, 1);
    this.#publicar();
    download.sessao.downloadURL(download.url);
    logEvento('download-tentado-de-novo', { nome: download.nome });
    return true;
  }

  /** Abre o arquivo no programa padrão; `false` se ele já não existe. */
  abrirDownload(id: number): boolean {
    const download = this.#downloads.find((d) => d.id === id);
    if (!download || download.estado !== 'concluido') return false;
    if (!existsSync(download.caminho)) {
      download.sumiu = true;
      this.#publicar();
      return false;
    }
    void shell.openPath(download.caminho).then((erro) => {
      if (erro) logEvento('download-abrir-falhou', { erro });
    });
    return true;
  }

  mostrarNaPasta(id: number): boolean {
    const download = this.#downloads.find((d) => d.id === id);
    if (!download) return false;
    if (!existsSync(download.caminho)) {
      download.sumiu = true;
      this.#publicar();
      return false;
    }
    shell.showItemInFolder(download.caminho);
    return true;
  }

  limparConcluidos(): void {
    for (let i = this.#downloads.length - 1; i >= 0; i--) {
      if (this.#downloads[i]!.estado !== 'baixando') this.#downloads.splice(i, 1);
    }
    this.#publicar();
    if (this.#downloads.length === 0) this.fechar();
  }

  abrirPainelDeDownloads(x: number, y: number): void {
    this.#cancelarAviso();
    this.#modo = 'downloads';
    this.#ancora = { x: Math.round(x), y: Math.round(y) };
    const [largura, altura] = this.#janela.getContentSize();
    this.#exibir({ x: 0, y: 0, width: largura, height: altura });
    this.#enviar();
  }

  /** Aviso de canto, sem pegar clique fora do cartão: a view só tem o tamanho dele. */
  mostrarAviso(titulo: string, texto: string, tipo: TipoDoAviso = 'info'): void {
    this.#cancelarAviso();
    this.#modo = 'aviso';
    this.#avisoAtual = { titulo, texto, tipo };
    const [largura] = this.#janela.getContentSize();
    this.#exibir({
      x: Math.max(0, largura - LARGURA_DO_AVISO - MARGEM),
      y: MARGEM + 40,
      width: LARGURA_DO_AVISO,
      height: ALTURA_DO_AVISO,
    });
    this.#enviar();
    this.#temporizadorDoAviso = setTimeout(() => this.fechar(), DURACAO_DO_AVISO_MS);
  }

  fechar(): void {
    this.#cancelarAviso();
    if (!this.#camada?.getVisible()) return;
    this.#camada.setVisible(false);
    this.#modo = null;
  }

  /** Janela redimensionada: o painel fecha; o aviso volta ao canto. */
  reposicionar(): void {
    if (this.#modo === 'downloads') this.fechar();
    else if (this.#modo === 'aviso' && this.#avisoAtual) {
      const { titulo, texto, tipo } = this.#avisoAtual;
      this.mostrarAviso(titulo, texto, tipo);
    }
  }

  #cancelarAviso(): void {
    if (this.#temporizadorDoAviso) clearTimeout(this.#temporizadorDoAviso);
    this.#temporizadorDoAviso = null;
  }

  #publicar(): void {
    this.#aoMudarDownloads?.(this.listaDeDownloads());
    if (this.#modo === 'downloads') this.#enviar();
  }

  #exibir(limites: Electron.Rectangle): void {
    const camada = this.#camada ?? this.#criarCamada();
    // Readicionar leva a camada para o topo, acima de guia ou painel abertos depois dela.
    this.#janela.contentView.addChildView(camada);
    camada.setBounds(limites);
    camada.setVisible(true);
    if (this.#modo === 'downloads') camada.webContents.focus();
  }

  #criarCamada(): WebContentsView {
    const camada = new WebContentsView({
      webPreferences: {
        preload: join(__dirname, '..', 'preloads', 'preloadCamada.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
      },
    });
    camada.setBackgroundColor(FUNDO_TRANSPARENTE);
    camada.webContents.on('will-navigate', (evento) => evento.preventDefault());
    camada.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    // Não o `did-finish-load`: nele o `isLoading()` ainda é `true` e o `#enviar` desistia,
    // deixando a camada vazia e invisível por cima da janela, comendo os cliques.
    camada.webContents.on('did-stop-loading', () => this.#enviar());
    camada.webContents.loadFile(join(__dirname, '..', '..', 'telas', 'camada.html'));
    this.#camada = camada;
    return camada;
  }

  #enviar(): void {
    const camada = this.#camada;
    if (!camada || camada.webContents.isLoading() || !this.#modo) return;
    camada.webContents.send('camada:mostrar', {
      modo: this.#modo,
      downloads: this.listaDeDownloads(),
      aviso: this.#avisoAtual,
      ...this.#ancora,
    });
  }
}

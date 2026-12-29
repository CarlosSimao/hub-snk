/**
 * Ponte da camada do HUB (camada.html): a lista de downloads e o aviso de canto. Só o
 * que ela precisa — receber o conteúdo, abrir um download pelo id e pedir para fechar.
 * Nenhuma outra página recebe este preload.
 */
import { contextBridge, ipcRenderer } from 'electron';

/*
 * Tema do Painel nesta tela (aplicado por `telas/tema.js`). Repetido em cada preload porque o
 * preload com sandbox não importa arquivo local.
 */
contextBridge.exposeInMainWorld('temaHub', {
  /** Lido na carga do preload, síncrono: a tela já nasce no tema certo, sem piscar. */
  inicial: ipcRenderer.sendSync('tema:atual') as unknown,
  aoMudar: (cb: (tema: string) => void) => ipcRenderer.on('tema:mudou', (_e, tema) => cb(tema)),
});

interface DownloadVisivel {
  id: number;
  nome: string;
  recebidos: number;
  total: number;
  estado: 'baixando' | 'concluido' | 'cancelado' | 'interrompido';
  /** Por que falhou; vazio fora do estado `interrompido`. */
  motivo: string;
  sumiu: boolean;
  podeTentarDeNovo: boolean;
}

interface Conteudo {
  modo: 'downloads' | 'aviso';
  downloads: DownloadVisivel[];
  aviso: { titulo: string; texto: string; tipo: 'info' | 'perigo' } | null;
  x: number;
  y: number;
}

contextBridge.exposeInMainWorld('camadaHub', {
  aoMostrar: (cb: (dados: Conteudo) => void) =>
    ipcRenderer.on('camada:mostrar', (_e, dados) => cb(dados)),
  abrirDownload: (id: number) => ipcRenderer.invoke('camada:abrirDownload', id),
  mostrarNaPasta: (id: number) => ipcRenderer.invoke('camada:mostrarNaPasta', id),
  /** Baixa de novo o arquivo de um download que falhou. */
  tentarDeNovo: (id: number) => ipcRenderer.invoke('camada:tentarDeNovo', id),
  limpar: () => ipcRenderer.invoke('camada:limparDownloads'),
  fechar: () => ipcRenderer.invoke('camada:fechar'),
});

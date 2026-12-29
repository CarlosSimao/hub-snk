/**
 * Inspetor de campos: mostra de qual tabela e coluna vem cada campo das telas do Sankhya
 * Om (e das telas de addon), com opções do campo, Raio-x e objetos do banco.
 *
 * O processo principal injeta o script (`telas/inspetor.js`) em cada frame do Sankhya ao
 * fim do carregamento dele. Não é preload de sessão, como o Ruffle: o Electron não roda o
 * preload no primeiro carregamento do iframe que o Sankhya cria para a tela, só quando ele
 * recarrega. Ligar vale na hora; desligado, nenhum frame novo recebe nada, e o script das
 * telas já abertas fica inerte até recarregar.
 *
 * O clique direito ganha o item "Sankhya: tabela/campo" só nos frames do Sankhya, e ele
 * age no frame exato do clique — as telas ficam em iframes dentro do `system.jsp`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Menu,
  app,
  session,
  webContents,
  webFrameMain,
  type Session,
  type WebContents,
  type WebFrameMain,
} from 'electron';
import { HUB_URL } from '../config';
import { logEvento, origemSemQuery } from '../log';

const ARQUIVO_DO_SCRIPT = join(__dirname, '..', '..', 'telas', 'inspetor.js');
/** Telas do Sankhya Om (`/mge`, `/mgecom`...) e telas de addon (`/<addon>/Tela.xhtml5`). */
const CAMINHO_DO_SANKHYA_OM = /^\/mge[a-z]*\//i;
const CAMINHO_DE_TELA_DE_ADDON = /\.xhtml5$/i;
const QUEBRA_DE_LINHA = '\n';

interface PreferenciasDoInspetor {
  ligado: boolean;
  raioX: boolean;
  objetosDoBanco: boolean;
}

const sessoes = new Set<Session>();
let preferencias: PreferenciasDoInspetor | null = null;
let codigoDoScript: string | null = null;

function arquivoDasPreferencias(): string {
  return join(app.getPath('userData'), 'inspetor.json');
}

/**
 * Só o Inspetor fica gravado. O Raio-x e os Objetos do banco pesam na tela ou no banco e
 * abrem sempre desligados: valem só depois de o usuário marcar, e até fechar o HUB.
 */
function lerPreferencias(): PreferenciasDoInspetor {
  const desligadas = { ligado: false, raioX: false, objetosDoBanco: false };
  try {
    const dados = JSON.parse(readFileSync(arquivoDasPreferencias(), 'utf8')) as Record<
      string,
      unknown
    >;
    return { ...desligadas, ligado: dados.ligado === true };
  } catch {
    // Primeira execução, ou arquivo corrompido: desligado, que não gasta nada.
    return desligadas;
  }
}

function gravarPreferencias({ ligado }: PreferenciasDoInspetor): void {
  try {
    writeFileSync(arquivoDasPreferencias(), JSON.stringify({ ligado }, null, 2), 'utf8');
  } catch (err) {
    // A sessão atual respeita a escolha; a próxima abre com a anterior.
    logEvento('inspetor-preferencia-nao-gravada', { erro: (err as Error).message });
  }
}

export function preferenciasDoInspetor(): Readonly<PreferenciasDoInspetor> {
  preferencias ??= lerPreferencias();
  return preferencias;
}

function ehEnderecoDoSankhya(endereco: string): boolean {
  try {
    const { protocol: esquema, pathname } = new URL(endereco);
    if (esquema !== 'http:' && esquema !== 'https:') return false;
    return CAMINHO_DO_SANKHYA_OM.test(pathname) || CAMINHO_DE_TELA_DE_ADDON.test(pathname);
  } catch {
    return false;
  }
}

/** Tela de addon com caminho fora do padrão ainda conta, se estiver dentro do Sankhya. */
function ehFrameDoSankhya(frame: WebFrameMain): boolean {
  return ehEnderecoDoSankhya(frame.url) || ehEnderecoDoSankhya(frame.top?.url ?? '');
}

type Tema = 'claro' | 'escuro';

/**
 * O tema é escolhido no Painel e gravado no `localStorage` dele, de outra origem: só a
 * própria página do Painel sabe dizer qual está valendo.
 */
async function temaDoHub(): Promise<Tema> {
  const painel = webContents
    .getAllWebContents()
    .find((conteudo) => conteudo.getURL().startsWith(`${new URL(HUB_URL).origin}/`));
  if (!painel) return 'escuro';
  try {
    const tema: unknown = await painel.executeJavaScript('document.documentElement.dataset.theme');
    return tema === 'light' ? 'claro' : 'escuro';
  } catch (err) {
    logEvento('inspetor-tema-nao-lido', { erro: (err as Error).message });
    return 'escuro';
  }
}

/** O que o script da página precisa saber: com o Inspetor desligado, nada fica ligado. */
async function configuracaoDaPagina(): Promise<string> {
  const { ligado, raioX, objetosDoBanco } = preferenciasDoInspetor();
  return JSON.stringify({
    raioX: ligado && raioX,
    objetosDoBanco: ligado && objetosDoBanco,
    tema: await temaDoHub(),
  });
}

/** O `configurar` do fim vale quando o frame já tinha o script: o tema pode ter mudado. */
async function codigoParaAPagina(): Promise<string> {
  codigoDoScript ??= readFileSync(ARQUIVO_DO_SCRIPT, 'utf8');
  const configuracao = await configuracaoDaPagina();
  return [
    `window.__hubSnkInspetorConfig = ${configuracao};`,
    codigoDoScript,
    `window.__hubSnkInspetor.configurar(${configuracao});`,
  ].join(QUEBRA_DE_LINHA);
}

function executarNoFrame(frame: WebFrameMain, codigo: Promise<string>, evento: string): void {
  codigo
    .then((texto) => frame.executeJavaScript(texto))
    .catch((err: Error) => {
      // Frame que navegou ou fechou entre o clique e a execução.
      logEvento(evento, { url: origemSemQuery(frame.url), erro: err.message });
    });
}

function inspecionar(frame: WebFrameMain): void {
  logEvento('inspetor-inspecao', { url: origemSemQuery(frame.url) });
  // Com o script junto: frame que escapou da injeção ainda responde, ao menos com a tela.
  const codigo = codigoParaAPagina().then((texto) =>
    [texto, 'window.__hubSnkInspetor.inspecionar();'].join(QUEBRA_DE_LINHA),
  );
  executarNoFrame(frame, codigo, 'inspetor-inspecao-falhou');
}

function oferecerInspecao(conteudo: WebContents, frame: WebFrameMain | null): void {
  if (!preferenciasDoInspetor().ligado || !frame || !sessoes.has(conteudo.session)) return;
  if (!ehFrameDoSankhya(frame)) return;
  Menu.buildFromTemplate([
    { label: 'Sankhya: tabela/campo', click: () => inspecionar(frame) },
  ]).popup();
}

/** Injetar de novo no mesmo frame só reconfigura: o script se recusa a rodar duas vezes. */
function injetarNoFrame(conteudo: WebContents, processo: number, rota: number): void {
  if (!preferenciasDoInspetor().ligado || !sessoes.has(conteudo.session)) return;
  const frame = webFrameMain.fromId(processo, rota);
  if (frame && ehFrameDoSankhya(frame)) {
    executarNoFrame(frame, codigoParaAPagina(), 'inspetor-injecao-falhou');
  }
}

/** Ligado, injeta onde ainda não há script; desligado, só apaga o Raio-x dos já abertos. */
function aplicarNasTelasAbertas(): void {
  const codigo = preferenciasDoInspetor().ligado
    ? codigoParaAPagina()
    : configuracaoDaPagina().then((texto) => `window.__hubSnkInspetor?.configurar(${texto})`);
  for (const conteudo of webContents.getAllWebContents()) {
    if (!sessoes.has(conteudo.session)) continue;
    for (const frame of conteudo.mainFrame.framesInSubtree) {
      if (ehFrameDoSankhya(frame)) executarNoFrame(frame, codigo, 'inspetor-configuracao-falhou');
    }
  }
}

/** Uma vez, no boot: a injeção e o clique direito de toda página que surgir. */
export function registrarInspetor(): void {
  app.on('web-contents-created', (_evento, conteudo) => {
    conteudo.on('did-frame-finish-load', (_e, _principal, processo, rota) =>
      injetarNoFrame(conteudo, processo, rota),
    );
    conteudo.on('context-menu', (_e, parametros) => oferecerInspecao(conteudo, parametros.frame));
  });
}

/** Uma vez por partição com página do Sankhya: a das guias principais e a de cada base. */
export function prepararParticaoParaInspetor(particao: string): void {
  sessoes.add(session.fromPartition(particao));
}

function alterarPreferencias(mudanca: Partial<PreferenciasDoInspetor>): void {
  preferencias = { ...preferenciasDoInspetor(), ...mudanca };
  gravarPreferencias(preferencias);
  aplicarNasTelasAbertas();
  logEvento('inspetor-preferencias', { ...preferencias });
}

/** Religar o Inspetor não traz de volta o Raio-x nem os Objetos do banco. */
export function alternarInspetor(): void {
  alterarPreferencias({
    ligado: !preferenciasDoInspetor().ligado,
    raioX: false,
    objetosDoBanco: false,
  });
}

export function alternarRaioX(): void {
  alterarPreferencias({ raioX: !preferenciasDoInspetor().raioX });
}

export function alternarObjetosDoBanco(): void {
  alterarPreferencias({ objetosDoBanco: !preferenciasDoInspetor().objetosDoBanco });
}

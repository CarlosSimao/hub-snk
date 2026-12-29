/**
 * Página que o shell mostra numa guia (ou no painel de comunicação) quando o endereço não
 * carrega ou a página para de responder: sem ela, a VPN fora do ar ou o host caído deixavam a
 * página crua de erro do Chromium ou uma tela branca, sem dizer o que houve nem como tentar
 * de novo.
 *
 * Fica fora dos módulos do Electron porque é pura: é o que os testes exercitam.
 */
import type { Tema } from './temaDasTelas';

/** Navegação cancelada (outra navegação, `stop()`): acontece num login normal. */
const NAVEGACAO_CANCELADA = -3;

/** Faixa dos erros de certificado do Chromium (`net_error_list.h`). */
const PRIMEIRO_ERRO_DE_CERTIFICADO = -299;
const ULTIMO_ERRO_DE_CERTIFICADO = -200;

const CONFIRA_A_REDE = 'Confira se a VPN está conectada e se a rede está funcionando.';

/** Códigos de `net_error_list.h` do Chromium que têm explicação própria. */
const MOTIVO_POR_CODIGO: Readonly<Record<number, string>> = {
  [-105]: `O endereço não foi encontrado. ${CONFIRA_A_REDE}`,
  [-137]: `O endereço não foi encontrado. ${CONFIRA_A_REDE}`,
  [-106]: 'O computador está sem conexão com a internet.',
  [-102]: 'O servidor recusou a conexão: ele pode estar fora do ar ou reiniciando.',
  [-118]: `O servidor demorou demais para responder. ${CONFIRA_A_REDE}`,
  [-7]: `O servidor demorou demais para responder. ${CONFIRA_A_REDE}`,
  [-109]: `Não foi possível chegar ao servidor. ${CONFIRA_A_REDE}`,
  [-104]: `Não foi possível chegar ao servidor. ${CONFIRA_A_REDE}`,
  [-100]: 'A conexão caiu antes de a página chegar.',
  [-101]: 'A conexão caiu antes de a página chegar.',
  [-324]: 'O servidor fechou a conexão sem mandar a página.',
  [-21]: 'A rede mudou durante o carregamento (a VPN conectou ou desconectou).',
};

/**
 * Por que a página não carregou, em português; `null` quando não é falha que valha mostrar
 * (a navegação cancelada).
 */
export function motivoDaFalhaDeCarga(codigo: number, descricao: string): string | null {
  if (codigo === NAVEGACAO_CANCELADA) return null;
  const conhecido = MOTIVO_POR_CODIGO[codigo];
  if (conhecido) return conhecido;
  if (codigo >= PRIMEIRO_ERRO_DE_CERTIFICADO && codigo <= ULTIMO_ERRO_DE_CERTIFICADO) {
    return 'O certificado de segurança do site não é válido.';
  }
  return `O carregamento falhou (${descricao || `erro ${codigo}`}).`;
}

/** Título da página quando o processo da página caiu (`render-process-gone`). */
export const TITULO_DA_PAGINA_QUE_PAROU = 'A página parou de responder';

/**
 * Por que o processo da página acabou; `null` para o encerramento normal (a guia fechada).
 * As razões são as do `render-process-gone` do Electron.
 */
export function motivoDoProcessoEncerrado(razao: string): string | null {
  if (razao === 'clean-exit') return null;
  if (razao === 'oom' || razao === 'memory-eviction') {
    return 'A página ficou sem memória e foi encerrada.';
  }
  if (razao === 'killed') return 'O processo da página foi encerrado por outro programa.';
  return 'O processo da página travou e foi encerrado.';
}

export interface ConteudoDaPaginaDeFalha {
  titulo: string;
  motivo: string;
  tema: Tema;
  /** Título da página (o que a guia avulsa mostra no nome); sem ele, o `titulo`. */
  tituloDaJanela?: string;
  /** Endereço que não carregou, mostrado embaixo do motivo. */
  endereco?: string;
  /** Botão da página: navega para `url`, que precisa ser http(s). */
  acao?: { rotulo: string; url: string };
  /** Em andamento (reiniciando): mostra o anel girando no lugar do ícone de alerta. */
  emAndamento?: boolean;
}

function ehEnderecoWeb(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

const ENTIDADES_HTML: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (caractere) => ENTIDADES_HTML[caractere] ?? caractere);
}

/*
 * As cores são as de `telas/tema.css` (a página é `data:`, sem acesso aos arquivos do shell):
 * texto 14,7 / 16,3, texto-fraco 5,4 / 5,9, botão (branco sobre o azul) 4,9 / 5,2 e ícone de
 * alerta 7,7 / 3,8.
 */
const CORES_DO_TEMA: Readonly<Record<Tema, string>> = {
  dark: '--fundo:#12151b;--cartao:#1b1f27;--borda:#2a2f3a;--texto:#e6e6e6;--fraco:#8b93a3;--destaque:#2d6cdf;--alerta:#f59e0b;--foco:#60a5fa;color-scheme:dark',
  light:
    '--fundo:#f1f5f9;--cartao:#ffffff;--borda:#cbd5e1;--texto:#0f172a;--fraco:#56657a;--destaque:#2563eb;--alerta:#c76c05;--foco:#2563eb;color-scheme:light',
};

const ESTILO = `
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
  background: var(--fundo); color: var(--texto); font: 14px/1.5 system-ui, sans-serif; }
main { max-width: 460px; margin: 24px; padding: 28px 32px; border: 1px solid var(--borda);
  border-radius: 14px; background: var(--cartao); text-align: center; }
.icone { width: 44px; height: 44px; margin: 0 auto 14px; color: var(--alerta); }
.anel { width: 36px; height: 36px; margin: 4px auto 18px; border-radius: 50%;
  border: 4px solid var(--destaque); border-top-color: transparent; animation: girar 0.9s linear infinite; }
@keyframes girar { to { transform: rotate(360deg); } }
h1 { margin: 0 0 8px; font-size: 18px; }
p { margin: 0 0 6px; }
.endereco { color: var(--fraco); font-size: 12.5px; word-break: break-all; }
a.botao { display: inline-block; margin-top: 18px; padding: 8px 18px; border-radius: 8px;
  background: var(--destaque); color: #fff; font-weight: 600; text-decoration: none; }
a.botao:focus-visible { outline: 2px solid var(--foco); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .anel { animation: none; } }
`;

const ICONE_DE_ALERTA = `<svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>`;

export function htmlDaPaginaDeFalha(conteudo: ConteudoDaPaginaDeFalha): string {
  const { titulo, motivo, tema, endereco, acao, emAndamento, tituloDaJanela } = conteudo;
  const destaque = emAndamento ? '<div class="anel" aria-hidden="true"></div>' : ICONE_DE_ALERTA;
  const linhaDoEndereco = endereco ? `<p class="endereco">${escaparHtml(endereco)}</p>` : '';
  const botao =
    acao && ehEnderecoWeb(acao.url)
      ? `<a class="botao" href="${escaparHtml(acao.url)}" autofocus>${escaparHtml(acao.rotulo)}</a>`
      : '';
  return `<!doctype html><html lang="pt-br" style="${CORES_DO_TEMA[tema]}"><head><meta charset="utf-8"><title>${escaparHtml(tituloDaJanela ?? titulo)}</title><style>${ESTILO}</style></head><body><main role="${emAndamento ? 'status' : 'alert'}"${emAndamento ? ' aria-busy="true"' : ''}>${destaque}<h1>${escaparHtml(titulo)}</h1><p>${escaparHtml(motivo)}</p>${linhaDoEndereco}${botao}</main></body></html>`;
}

/** Prefixo das páginas do shell: é por ele que a guia sabe que está mostrando uma. */
export const PREFIXO_DA_PAGINA_DE_FALHA = 'data:text/html;charset=utf-8,';

export function urlDaPaginaDeFalha(conteudo: ConteudoDaPaginaDeFalha): string {
  return PREFIXO_DA_PAGINA_DE_FALHA + encodeURIComponent(htmlDaPaginaDeFalha(conteudo));
}

export function ehPaginaDeFalha(url: string): boolean {
  return url.startsWith(PREFIXO_DA_PAGINA_DE_FALHA);
}

/**
 * Parâmetros do retorno de login (SSO, OAuth): o código é de uso único e o token não pode
 * aparecer na barra de endereço nem ir para a página de falha.
 */
const PARAMETROS_DE_LOGIN: ReadonlySet<string> = new Set([
  'code',
  'state',
  'token',
  'session_state',
  'id_token',
  'access_token',
  'refresh_token',
  'samlresponse',
  'ticket',
]);

function temParametroDeLogin(parametros: URLSearchParams): boolean {
  return [...parametros.keys()].some((chave) => PARAMETROS_DE_LOGIN.has(chave.toLowerCase()));
}

/**
 * Para onde o "Tentar de novo" e o Recarregar voltam depois de uma falha. O retorno de um
 * login (código ou token na query ou no fragmento) não se repete: volta à URL inicial da
 * guia, ou à origem e caminho sem a query. O resto volta ao endereço como estava.
 */
export function enderecoParaNovaTentativa(endereco: string, urlInicial = ''): string {
  let url: URL;
  try {
    url = new URL(endereco);
  } catch {
    return urlInicial;
  }
  const doFragmento = new URLSearchParams(url.hash.slice(1));
  if (!temParametroDeLogin(url.searchParams) && !temParametroDeLogin(doFragmento)) {
    return endereco;
  }
  return urlInicial || `${url.origin}${url.pathname}`;
}

/**
 * Entrada do histórico que sobrou de uma falha, para o Voltar levar à última página boa: a
 * página de falha já superada (logo antes da atual) ou, com a página de falha na tela, a
 * entrada do endereço que falhou logo antes dela. `-1` quando não sobra nada.
 */
export function entradaQueSobraNoHistorico(
  enderecos: readonly string[],
  ativa: number,
  enderecoQueFalhou: string,
): number {
  if (ativa < 1) return -1;
  const anterior = enderecos[ativa - 1] ?? '';
  if (ehPaginaDeFalha(anterior)) return ativa - 1;
  const atual = enderecos[ativa] ?? '';
  if (ehPaginaDeFalha(atual) && enderecoQueFalhou && anterior === enderecoQueFalhou) {
    return ativa - 1;
  }
  return -1;
}

/**
 * Janela invisível dedicada à Agenda de Recursos do SankhyaOm.
 *
 * Por que existe: provado em teste que o login por API (`MobileLoginSP.login`) cria uma
 * sessão com ACL restrito — `AgendaRecursosSP.carregarAgendas` responde "Acesso negado ao
 * serviço" para o mesmo usuário que, logado pela WEB, tem acesso normal. Só o login web
 * libera o serviço. Esta janela faz esse login web sozinha, numa PARTIÇÃO de sessão
 * própria (separada da aba ERP que o usuário vê), abre a tela da Agenda nela mesma e chama
 * o serviço pelo `ServiceProxy` da própria página — o mesmo caminho de um clique real.
 *
 * Como é uma janela dedicada e escondida, recarregá-la para relogar não atrapalha nada do
 * usuário — ao contrário do fluxo antigo, que pegava carona na aba visível e a derrubava.
 */
import { session, type BrowserWindow, type WebContents } from 'electron';
import * as cofre from './cofreCredenciais';
import { ERP_URL, PARTICAO, URL_REALM_SANKHYA_PASS, URL_WORKSPACE_ERP } from '../config';
import { logEvento } from '../log';
import {
  criarJanelaOculta,
  entrarPeloSankhyaPass,
  estadoDoLogin,
  MENSAGEM_DO_SANKHYA_PASS,
  pedeOUsuario,
  pedidoDoSankhyaOm,
} from './loginOcultoSankhya';
import type { ResultadoCaptura } from './navegador';

/** Resultado bruto de uma consulta na Agenda: o JSON do Sankhya em texto, ou um erro. */
export interface ResultadoFetch {
  ok: boolean;
  conteudo?: string;
  erro?: string;
}

/** Arquivo do `/mge`: a resposta com o corpo ainda por ler, ou o motivo da falha. */
export type ArquivoDoMge = { ok: true; resposta: Response } | { ok: false; erro: string };

/**
 * Contrato do que consulta a Agenda de Recursos, para o `bridgeServer` não depender da
 * implementação concreta.
 *
 * `interativo` é o pedido de uma ação do usuário: com a sessão caída, ele abre a janela de
 * login e espera o usuário entrar. Sem ele (tarefa em segundo plano), nada abre: com o
 * login pedindo o usuário, a chamada falha na hora.
 */
export interface ConsultorDeAgenda {
  buscar(de: string, ate: string, interativo: boolean): Promise<ResultadoFetch>;
  buscarNegociacoes(codParceiro: string, interativo: boolean): Promise<ResultadoFetch>;
  chamarNoMge(
    serviceName: string,
    requestBody: unknown,
    consulta?: Record<string, string>,
    interativo?: boolean,
  ): Promise<ResultadoFetch>;
  baixarNoMge(caminho: string, interativo: boolean): Promise<ArquivoDoMge>;
}

/** Abre a janela de login do SankhyaOm e espera o usuário entrar nela. */
export type EntrarComOUsuario = () => Promise<ResultadoCaptura>;

/** Falha com motivo, no formato das duas respostas da janela (`ResultadoFetch` e `ArquivoDoMge`). */
function falhar<T extends ResultadoFetch | ArquivoDoMge>(erro: string): T {
  const falha: { ok: false; erro: string } = { ok: false, erro };
  return falha as T;
}

const MENSAGEM_DO_USUARIO_ENTRANDO = 'o SankhyaOm está esperando o seu login na janela aberta';
const MENSAGEM_DO_LOGIN_NAO_TERMINADO =
  'o login do SankhyaOm não terminou — clique em Entrar no aviso do HUB SNK e tente de novo';

/** Pronta, ou a falha; `pedeOUsuario` quando só o usuário destrava o login. */
type Prontidao = ResultadoFetch & { pedeOUsuario?: boolean };

const MENSAGEM_DE_HTML_NO_ARQUIVO = 'o Sankhya respondeu HTML em vez do arquivo — a sessão caiu';

/** Partição isolada da Agenda — nunca a da aba ERP visível, senão relogar uma afetaria a outra. */
export const PARTICAO_AGENDA = 'persist:sankhya-hub-agenda';
const RES = 'br.com.sankhya.os.mov.agenda.recursos';
const MARCADOR_TELA = 'AgendaRecursos.xhtml5';
/**
 * O workspace abre a tela ao receber este hash — o mesmo efeito de um clique de menu, que
 * registra o `resourceID` na sessão. Carregar o `.xhtml5` direto por URL responde 500: a
 * tela não existe sem esse registro server-side (descoberto no diagnóstico ao vivo).
 */
const HASH_TELA_AGENDA = `#app/${Buffer.from(RES, 'utf8').toString('base64')}`;

const INTERVALO_MS = 1_000;
/** Tempo para o POST de login redirecionar antes de considerar autenticado. */
/** Tempo para o workspace montar a tela da Agenda no iframe e expor o `ServiceProxy`. */
const TELA_PRONTA_TIMEOUT_MS = 90_000;

const ESPERA_CONCORRENCIA_MS = 700;

const CLIENT_EVENT = { clientEvent: [{ $: 'br.com.sankhya.mgeserv.event.envio.email' }] };

function pausa(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Localiza o `ServiceProxy` VIVO da tela, que roda num iframe (`AgendaRecursos.xhtml5`)
 * dentro do workspace — é a mesma função que o clique real usa, e a única que o servidor
 * aceita (a chamada precisa do contador e do `resourceID` que o Angular da tela mantém).
 */
function trechoLocalizarServiceProxy(): string {
  return `
    const iframe = [...document.querySelectorAll('iframe')].find(
      (q) => q.src && q.src.includes(${JSON.stringify(MARCADOR_TELA)}),
    );
    if (!iframe || !iframe.contentWindow) {
      resolve({ ok: false, erro: 'a tela da Agenda ainda não abriu no workspace' });
      return;
    }
    let serviceProxy;
    try {
      const janela = iframe.contentWindow;
      serviceProxy = janela.angular.element(janela.document.body).injector().get('ServiceProxy');
    } catch (e) {
      resolve({ ok: false, erro: 'não achei o ServiceProxy da tela: ' + String(e) });
      return;
    }
  `;
}

function scriptChamarServico(serviceName: string, requestBody: unknown): string {
  const corpo = JSON.stringify(requestBody);
  return `new Promise((resolve) => {
    ${trechoLocalizarServiceProxy()}
    const devolver = (dados) => resolve({ ok: true, conteudo: JSON.stringify(dados) });
    // Rejeição com \`status\` é resposta do Sankhya; sem ele (rede caída ao voltar da
    // hibernação) virava "{}" com ok e passava por resposta vazia.
    const recusar = (motivo) =>
      motivo && typeof motivo === 'object' && 'status' in motivo
        ? devolver(motivo)
        : resolve({ ok: false, erro: 'a chamada ao Sankhya falhou: ' + String(motivo) });
    serviceProxy
      .callService(${JSON.stringify(serviceName)}, ${corpo}, { ignorePopUpErrorMsgs: true })
      .then(devolver, recusar);
  })`;
}

/**
 * `fetch` no `/mge/service.sbr` de dentro da página do workspace, com os cookies dela — a
 * mesma chamada que a tela do ERP faz (ver docs/specs/ocorrencia-agenda-erp.md, §3). O
 * corpo é decodificado pelo charset do cabeçalho: o Sankhya responde em ISO-8859-1 e
 * `Response.text()` estragaria os acentos.
 */
function scriptFetchNoMge(
  serviceName: string,
  requestBody: unknown,
  consulta: Record<string, string>,
): string {
  const extras = new URLSearchParams(consulta).toString();
  const url =
    `/mge/service.sbr?serviceName=${encodeURIComponent(serviceName)}&outputType=json` +
    (extras ? `&${extras}` : '');
  const corpo = JSON.stringify({ serviceName, requestBody });
  return `(async () => {
    try {
      let url = ${JSON.stringify(url)};
      const achar = (s) => { const m = /[?&]mgeSession=([^&#]+)/.exec(s || ''); return m && m[1]; };
      let sessao = achar(location.search) || achar(location.hash);
      if (!sessao) { const c = /(?:^|;\\s*)JSESSIONID=([^;.]+)/.exec(document.cookie || ''); sessao = c && c[1]; }
      if (sessao) url += '&mgeSession=' + encodeURIComponent(sessao);
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=UTF-8' },
        credentials: 'same-origin',
        body: ${JSON.stringify(corpo)},
      });
      const cs = ((r.headers.get('content-type') || '').match(/charset=([^;]+)/i) || [])[1] || 'utf-8';
      return { ok: true, conteudo: new TextDecoder(cs.trim().toLowerCase()).decode(await r.arrayBuffer()) };
    } catch (e) {
      return { ok: false, erro: 'a chamada ao Sankhya falhou: ' + String(e) };
    }
  })()`;
}

/**
 * Baixa um arquivo do `/mge` pelo processo principal, com os cookies da partição da janela.
 * O corpo fica na resposta, para seguir em fluxo: antes ele vinha inteiro em base64 de
 * dentro da página, e um teto de 25 MB barrava vídeo. HTML no lugar do arquivo é a tela de
 * login (sessão caída).
 */
async function baixarPelaSessao(caminho: string): Promise<ArquivoDoMge> {
  let resposta: Response;
  try {
    resposta = await session.fromPartition(PARTICAO_AGENDA).fetch(new URL(caminho, ERP_URL).href);
  } catch (erro) {
    return { ok: false, erro: `o download no Sankhya falhou: ${String(erro)}` };
  }
  if (!resposta.ok) {
    await resposta.body?.cancel();
    return { ok: false, erro: `o Sankhya respondeu HTTP ${resposta.status} ao baixar o arquivo` };
  }
  if (/text\/html/i.test(resposta.headers.get('content-type') ?? '')) {
    await resposta.body?.cancel();
    return { ok: false, erro: MENSAGEM_DE_HTML_NO_ARQUIVO };
  }
  return { ok: true, resposta };
}

/** `true` quando o iframe da tela já está montado e o `ServiceProxy` dele acessível. */
function scriptServiceProxyPronto(): string {
  return `(() => {
    try {
      const iframe = [...document.querySelectorAll('iframe')].find(
        (q) => q.src && q.src.includes(${JSON.stringify(MARCADOR_TELA)}),
      );
      if (!iframe || !iframe.contentWindow) return false;
      const janela = iframe.contentWindow;
      return !!janela.angular.element(janela.document.body).injector().get('ServiceProxy');
    } catch (e) {
      return false;
    }
  })()`;
}

/** Abre a tela da Agenda pelo hash do workspace (equivale ao clique de menu). */
function scriptAbrirTela(): string {
  return `(() => { location.hash = ${JSON.stringify(HASH_TELA_AGENDA)}; return location.href; })()`;
}

export class JanelaAgendaOculta implements ConsultorDeAgenda {
  #janela: BrowserWindow | null = null;
  /** Serializa tudo: uma requisição por vez, e nenhum setup concorrente. */
  #fila: Promise<unknown> = Promise.resolve();
  readonly #entrarComOUsuario: EntrarComOUsuario;
  /** Quando a janela de login aberta por uma ação terminou sem o usuário entrar. */
  #loginNaoTerminouEm = 0;

  constructor(entrarComOUsuario: EntrarComOUsuario) {
    this.#entrarComOUsuario = entrarComOUsuario;
  }

  buscar(de: string, ate: string, interativo: boolean): Promise<ResultadoFetch> {
    const requestBody = {
      params: {
        filter: {},
        start: de,
        end: ate,
        filtroRapido: {},
        mostraUsuarioLogado: false,
        resourceId: RES,
        resourceIdListaUsuarios: `${RES}.list.Executante`,
      },
      ...CLIENT_EVENT,
    };
    return this.#naFila(interativo, () =>
      this.#comRelogin(interativo, () =>
        this.#chamar('mgeos@AgendaRecursosSP.carregarAgendas', requestBody),
      ),
    );
  }

  buscarNegociacoes(codParceiro: string, interativo: boolean): Promise<ResultadoFetch> {
    const requestBody = { params: { codParceiro: { $: codParceiro } }, ...CLIENT_EVENT };
    return this.#naFila(interativo, () =>
      this.#comRelogin(interativo, () =>
        this.#chamar('mgeos@AgendaRecursosSP.getNegociacoes', requestBody),
      ),
    );
  }

  /**
   * Qualquer serviço do `/mge` (CRUD, botão de ação) chamado por `fetch` na página do
   * workspace, na mesma fila e com o mesmo relogin da Agenda. Devolve o JSON em texto.
   */
  chamarNoMge(
    serviceName: string,
    requestBody: unknown,
    consulta: Record<string, string> = {},
    interativo = false,
  ): Promise<ResultadoFetch> {
    return this.#naFila(interativo, () =>
      this.#comRelogin(interativo, () => this.#fetchNoMge(serviceName, requestBody, consulta)),
    );
  }

  /**
   * Arquivo do `/mge` (`caminho` relativo à origem do ERP). Só a sessão caída reloga e
   * tenta de novo: relogar por qualquer falha escondia o motivo real (o arquivo grande
   * demais virava "a sessão caiu", porque a chave do anexo morre com a sessão antiga).
   */
  baixarNoMge(caminho: string, interativo: boolean): Promise<ArquivoDoMge> {
    return this.#naFila(interativo, async () => {
      const prontidao = await this.#garantirPronta(interativo);
      if (!prontidao.ok) return { ok: false, erro: prontidao.erro ?? 'a janela da Agenda falhou' };

      const primeira = await baixarPelaSessao(caminho);
      if (primeira.ok || primeira.erro !== MENSAGEM_DE_HTML_NO_ARQUIVO) return primeira;

      logEvento('agenda-oculta-relogin', { motivo: primeira.erro });
      this.destruir();
      const novaProntidao = await this.#garantirPronta(interativo);
      if (!novaProntidao.ok) {
        return { ok: false, erro: novaProntidao.erro ?? 'a janela da Agenda falhou' };
      }
      return baixarPelaSessao(caminho);
    });
  }

  /** Fecha a janela — usado no encerramento do app. */
  destruir(): void {
    if (this.#janela && !this.#janela.isDestroyed()) this.#janela.destroy();
    this.#janela = null;
  }

  /**
   * Põe na fila, menos a tarefa em segundo plano com o login pedindo o usuário: ela falha
   * na hora, em vez de esperar na fila o login de outra chamada (até 5 minutos, com a
   * janela do usuário aberta) para dar no mesmo pedido. Com o pedido em aberto a janela não
   * está pronta: ela só volta a ficar depois de alguém entrar, o que encerra o pedido.
   */
  async #naFila<T extends ResultadoFetch | ArquivoDoMge>(
    interativo: boolean,
    tarefa: () => Promise<T>,
  ): Promise<T> {
    const recusa = interativo ? '' : await this.#recusaDoSegundoPlano();
    if (recusa) return falhar<T>(recusa);
    const pedidaEm = Date.now();
    // Ações que entraram na fila antes de o usuário desistir da janela não a reabrem uma a
    // uma: ele acabou de dizer que não vai entrar agora.
    const execucao = this.#fila.then(() =>
      this.#loginNaoTerminouEm > pedidaEm ? falhar<T>(MENSAGEM_DO_LOGIN_NAO_TERMINADO) : tarefa(),
    );
    this.#fila = execucao.catch(() => undefined);
    return execucao;
  }

  /** O motivo de a tarefa em segundo plano não entrar na fila; vazio quando ela pode. */
  async #recusaDoSegundoPlano(): Promise<string> {
    if (estadoDoLogin.usuarioEntrando('sankhya-erp')) return MENSAGEM_DO_USUARIO_ENTRANDO;
    if (!estadoDoLogin.pedido('sankhya-erp')) return '';
    const pedido = await pedidoDoSankhyaOm();
    return pedido ? MENSAGEM_DO_SANKHYA_PASS[pedido.motivo] : '';
  }

  /**
   * Chama o serviço; se a resposta indicar sessão caída (HTML, "Não autorizado" ou
   * "Acesso negado"), reloga do zero e tenta uma única vez mais.
   */
  async #comRelogin(
    interativo: boolean,
    chamar: () => Promise<ResultadoFetch>,
  ): Promise<ResultadoFetch> {
    const prontidao = await this.#garantirPronta(interativo);
    if (!prontidao.ok) return prontidao;

    const primeira = await chamar();
    if (primeira.ok && !sessaoCaiu(primeira.conteudo ?? '')) return primeira;

    logEvento('agenda-oculta-relogin', { motivo: primeira.erro ?? 'sessao-caiu' });
    this.destruir();
    const novaProntidao = await this.#garantirPronta(interativo);
    if (!novaProntidao.ok) return novaProntidao;
    return chamar();
  }

  async #chamar(serviceName: string, requestBody: unknown): Promise<ResultadoFetch> {
    const wc = this.#janela?.webContents;
    if (!wc || wc.isDestroyed()) return { ok: false, erro: 'a janela da Agenda não está aberta' };

    const resultado = (await wc.executeJavaScript(
      scriptChamarServico(serviceName, requestBody),
      true,
    )) as ResultadoFetch;
    return textoJson(resultado);
  }

  async #fetchNoMge(
    serviceName: string,
    requestBody: unknown,
    consulta: Record<string, string>,
  ): Promise<ResultadoFetch> {
    const wc = this.#janela?.webContents;
    if (!wc || wc.isDestroyed()) return { ok: false, erro: 'a janela da Agenda não está aberta' };

    const executar = async () =>
      textoJson(
        (await wc.executeJavaScript(
          scriptFetchNoMge(serviceName, requestBody, consulta),
          true,
        )) as ResultadoFetch,
      );
    const primeira = await executar();
    // `status 4` sem `clientEvents` é "cancelado por concorrência" (outra chamada na mesma
    // sessão, inclusive da própria tela do ERP): uma nova tentativa resolve.
    if (!primeira.ok || !concorrencia(primeira.conteudo ?? '')) return primeira;
    await pausa(ESPERA_CONCORRENCIA_MS);
    return executar();
  }

  /**
   * Garante janela criada, logada e com a tela da Agenda montada. Idempotente: se já está
   * pronta, sai na hora.
   */
  async #garantirPronta(interativo: boolean): Promise<ResultadoFetch> {
    if (this.#janela && !this.#janela.isDestroyed()) {
      const wc = this.#janela.webContents;
      const pronto = (await wc
        .executeJavaScript(scriptServiceProxyPronto(), true)
        .catch(() => false)) as boolean;
      if (pronto) return { ok: true };
    }

    const segredo = cofre.revelar('sankhya-erp');
    if (!segredo.usuario) {
      return {
        ok: false,
        erro: 'sem Sankhya ID (e-mail) salvo — configure o login do Sankhya',
      };
    }

    const primeira = await this.#logar(segredo.usuario, interativo);
    if (!primeira.pedeOUsuario || !interativo) return primeira;

    // Ação do usuário: a janela de login abre na hora, e a chamada segue quando ele entra.
    logEvento('agenda-oculta-pede-o-usuario');
    const login = await this.#entrarComOUsuario();
    if (!login.ok) {
      this.#loginNaoTerminouEm = Date.now();
      return { ok: false, erro: login.erro ?? MENSAGEM_DO_LOGIN_NAO_TERMINADO };
    }
    return this.#logar(segredo.usuario, interativo);
  }

  /**
   * Loga a janela pelo Sankhya Pass e abre a tela da Agenda. Em segundo plano, com o login
   * pedindo o usuário (pedido em aberto ou sessão do Sankhya Pass vencida), nem abre a
   * janela. Na ação do usuário, tenta sempre (o pedido pode ser velho) e, se parar no login,
   * não avisa: a janela do usuário abre logo em seguida.
   */
  async #logar(email: string, interativo: boolean): Promise<Prontidao> {
    const pedido = interativo ? undefined : await pedidoDoSankhyaOm();
    if (pedido) {
      return { ok: false, erro: MENSAGEM_DO_SANKHYA_PASS[pedido.motivo], pedeOUsuario: true };
    }

    this.#criarJanela();
    await this.#copiarSessaoDoSankhyaPass();
    const wc = this.#janela!.webContents;

    try {
      await wc.loadURL(ERP_URL);
    } catch (erro) {
      return { ok: false, erro: `não consegui abrir o SankhyaOm: ${String(erro)}` };
    }

    const entrada = await entrarPeloSankhyaPass(wc, email, false, !interativo);
    if (entrada !== 'workspace') {
      logEvento('agenda-oculta-sem-workspace', { entrada });
      // Parada no Google ou no código, a janela só seguraria um login que ninguém termina.
      if (pedeOUsuario(entrada)) this.destruir();
      return {
        ok: false,
        erro: `login automático da Agenda: ${MENSAGEM_DO_SANKHYA_PASS[entrada]}`,
        pedeOUsuario: pedeOUsuario(entrada),
      };
    }

    return this.#abrirTelaAgenda(wc);
  }

  #criarJanela(): void {
    this.destruir();
    this.#janela = criarJanelaOculta(PARTICAO_AGENDA);
    logEvento('agenda-oculta-janela-criada');
  }

  /**
   * Leva a sessão do Sankhya Pass da guia SankhyaOm para a partição da Agenda: com ela o
   * Keycloak devolve a janela direto ao SankhyaOm, sem passar pelo Google, que só o
   * usuário preenche. Só os cookies do Keycloak: o `JSESSIONID` de cada partição continua
   * dela, e relogar uma não derruba a outra.
   */
  async #copiarSessaoDoSankhyaPass(): Promise<void> {
    const cookies = await session
      .fromPartition(PARTICAO)
      .cookies.get({ url: URL_REALM_SANKHYA_PASS });
    const destino = session.fromPartition(PARTICAO_AGENDA).cookies;
    for (const cookie of cookies) {
      const dominio = cookie.domain?.replace(/^\./, '');
      try {
        await destino.set({
          url: `https://${dominio}${cookie.path ?? '/'}`,
          name: cookie.name,
          value: cookie.value,
          path: cookie.path,
          secure: cookie.secure,
          httpOnly: cookie.httpOnly,
          expirationDate: cookie.expirationDate,
          sameSite: cookie.sameSite,
          ...(cookie.hostOnly ? {} : { domain: cookie.domain }),
        });
      } catch (erro) {
        // Sem o cookie, o Keycloak pede o e-mail e cai no Google: o erro sai por lá, com motivo.
        logEvento('agenda-oculta-cookie-nao-copiado', { nome: cookie.name, erro: String(erro) });
      }
    }
  }

  /**
   * Abre a tela da Agenda pelo workspace e espera o iframe dela expor o `ServiceProxy`.
   *
   * Depois do login a janela está no workspace (`system.jsp`). Setar o hash faz o
   * workspace montar a tela num iframe — o mesmo caminho de um clique de menu, que é o
   * que o servidor exige (carregar o `.xhtml5` direto responde 500). O hash é re-setado a
   * cada tentativa porque o Angular do workspace pode ainda não estar pronto no primeiro tick.
   */
  async #abrirTelaAgenda(wc: WebContents): Promise<ResultadoFetch> {
    const inicio = Date.now();
    while (Date.now() - inicio < TELA_PRONTA_TIMEOUT_MS) {
      if (wc.isDestroyed())
        return { ok: false, erro: 'a janela da Agenda foi fechada durante o carregamento' };

      // Só mexe no hash quando já está no workspace, senão o hash é perdido no redirect.
      if (wc.getURL().startsWith(URL_WORKSPACE_ERP)) {
        await wc.executeJavaScript(scriptAbrirTela(), true).catch(() => '');
      }

      const pronto = (await wc
        .executeJavaScript(scriptServiceProxyPronto(), true)
        .catch(() => false)) as boolean;
      if (pronto) {
        logEvento('agenda-oculta-tela-pronta');
        return { ok: true };
      }
      await pausa(INTERVALO_MS);
    }

    // Diagnóstico: o que a janela está exibindo quando o ServiceProxy não veio.
    const diag = await wc
      .executeJavaScript(
        `(() => ({
          url: location.href,
          titulo: document.title,
          temAngular: typeof window.angular !== 'undefined',
          iframes: [...document.querySelectorAll('iframe')].map((f) => f.src).slice(0, 5),
          corpo: ((document.body && document.body.innerText) || '').replace(/\\s+/g, ' ').slice(0, 300),
        }))()`,
        true,
      )
      .catch((e) => ({ erro: String(e) }));
    logEvento('agenda-oculta-tela-diag', diag as Record<string, unknown>);

    return { ok: false, erro: 'a tela da Agenda não terminou de carregar a tempo' };
  }
}

/** Resposta vazia ou HTML (tela de login) é sessão caída; o resto segue em texto. */
function textoJson(resultado: ResultadoFetch): ResultadoFetch {
  if (!resultado.ok) return resultado;
  const texto = resultado.conteudo ?? '';
  if (!texto) return { ok: false, erro: 'o Sankhya não devolveu nada — sessão pode ter expirado' };
  if (texto.trimStart().startsWith('<')) {
    return { ok: false, erro: 'o Sankhya respondeu HTML, não JSON — a sessão da Agenda caiu' };
  }
  return { ok: true, conteudo: texto };
}

function concorrencia(conteudo: string): boolean {
  try {
    const j = JSON.parse(conteudo) as { status?: unknown; clientEvents?: unknown };
    return String(j.status) === '4' && !j.clientEvents;
  } catch {
    return false;
  }
}

/** Respostas que denunciam sessão caída, para disparar o relogin. */
function sessaoCaiu(conteudo: string): boolean {
  return /Não autorizado|Acesso negado|sess(ã|a)o expirada/i.test(conteudo);
}

/**
 * Janela invisível dedicada ao Sankhya Experience, que loga sozinha pela web e mantém o
 * JWT disponível para o backend — a mesma ideia da janela oculta da Agenda.
 *
 * Por que existe: a aba OS chama a API do Experience (AWS) com `Authorization: Bearer
 * <JWT>`. Antes esse JWT era lido da aba Experience VISÍVEL e empurrado ao backend; se o
 * usuário não estivesse logado nela (sessão expirada, logout, primeiro boot), a aba OS
 * quebrava. Aqui a janela oculta cuida do login sem depender da aba visível.
 *
 * Todo login novo no Sankhya ID pede o código enviado por e-mail, que só o usuário digita.
 * Por isso a janela usa o token até ele vencer e não o renova sozinha: vencido, ou parado
 * na tela do código, o login pede o usuário (`estadoDoLogin`) e a janela para de tentar.
 *
 * A janela não chama a API: só produz o token. O backend (`src/sankhya/experience.ts`)
 * continua fazendo as chamadas server-side, com paginação e limite de concorrência.
 */
import { type BrowserWindow, type WebContents } from 'electron';
import * as cofre from './cofreCredenciais';
import { EXPERIENCE_URL, PARTICAO } from '../config';
import { logEvento } from '../log';
import { criarJanelaOculta, estadoDoLogin, preencherESubmeterLogin } from './loginOcultoSankhya';
import { capturarTokenDeWebContents, type SessaoExperience } from './sessions';
import { sessaoVencida } from './estadoDoLogin';
import { scriptEhTelaDeCodigo } from './telaDeCodigo';

/**
 * A mesma partição da guia Experience, e não uma própria como a da Agenda: o Experience
 * mantém uma sessão por usuário, e duas partições se derrubavam a cada ~7,5 min — a guia
 * caía no login, relogava e roubava o foco.
 */
const PARTICAO_EXPERIENCE = PARTICAO;
const INTERVALO_MS = 1_000;
/** Tempo para o login web assentar e o token aparecer no `localStorage`. */
export const ESPERA_DO_TOKEN_MS = 120_000;

export const SEM_SESSAO: SessaoExperience = {
  presente: false,
  usuario: '',
  token: '',
  expIso: '',
};

function pausa(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Token que ainda serve: presente e longe do vencimento. */
export function sessaoUtil(sessao: SessaoExperience): boolean {
  return sessao.presente && Boolean(sessao.token) && !sessaoVencida(sessao.expIso, new Date());
}

/** Como terminou a espera depois do login: o token, ou nada; `viuCodigo` se a tela do código apareceu. */
export interface FimDoLoginDoExperience {
  sessao: SessaoExperience | null;
  viuCodigo: boolean;
}

/**
 * Espera o token aparecer no `localStorage` depois do login. Na janela oculta, a tela do
 * código encerra a espera (`pararNoCodigo`); na janela do usuário, é ele quem digita. Com
 * `venceDepoisDe` (o "Renovar"), só vale um token que vença depois do antigo: a guia aberta
 * pode regravar o antigo, que ainda tem na memória.
 */
export async function esperarSessaoDoExperience(
  wc: WebContents,
  prazoMs: number,
  pararNoCodigo: boolean,
  venceDepoisDe = '',
): Promise<FimDoLoginDoExperience> {
  const inicio = Date.now();
  let viuCodigo = false;
  const novo = (sessao: SessaoExperience) =>
    !venceDepoisDe || Date.parse(sessao.expIso) > Date.parse(venceDepoisDe);
  while (!wc.isDestroyed() && Date.now() - inicio < prazoMs) {
    const sessao = await capturarTokenDeWebContents(wc).catch(() => SEM_SESSAO);
    if (sessaoUtil(sessao) && novo(sessao)) return { sessao, viuCodigo };
    if (!viuCodigo) {
      viuCodigo = (await wc
        .executeJavaScript(scriptEhTelaDeCodigo(), true)
        .catch(() => false)) as boolean;
      if (viuCodigo) logEvento('experience-tela-de-codigo', { pararNoCodigo });
      if (viuCodigo && pararNoCodigo) return { sessao: null, viuCodigo };
    }
    await pausa(INTERVALO_MS);
  }
  return { sessao: null, viuCodigo };
}

export class JanelaExperienceOculta {
  #janela: BrowserWindow | null = null;
  /** Serializa: um login por vez, nunca dois setups concorrentes. */
  #fila: Promise<unknown> = Promise.resolve();
  /** A sessão da guia Experience: quem entra por ela encerra o pedido sem passar por aqui. */
  readonly #sessaoDaGuia: () => Promise<SessaoExperience>;

  constructor(sessaoDaGuia: () => Promise<SessaoExperience>) {
    this.#sessaoDaGuia = sessaoDaGuia;
  }

  /** Garante login e devolve a sessão (token/usuário/expiração). `presente:false` se falhar. */
  obterSessao(): Promise<SessaoExperience> {
    const execucao = this.#fila.then(() => this.#garantirLogado());
    this.#fila = execucao.catch(() => undefined);
    return execucao;
  }

  destruir(): void {
    if (this.#janela && !this.#janela.isDestroyed()) this.#janela.destroy();
    this.#janela = null;
  }

  async #garantirLogado(): Promise<SessaoExperience> {
    const local = await this.#sessaoLocal();
    if (sessaoUtil(local)) {
      estadoDoLogin.concluirLogin('sankhya-experience');
      return local;
    }
    // A guia ou o usuário já está entrando, na mesma partição: outro login mandaria outro
    // código por e-mail, e o novo invalidaria o que o usuário vai digitar.
    if (estadoDoLogin.loginEmCurso('sankhya-experience')) return SEM_SESSAO;
    // Com o login pedindo o usuário, o laço só lê o que já está na partição.
    if (this.#naoTentar(local)) return SEM_SESSAO;

    const segredo = cofre.revelar('sankhya-experience');
    if (!segredo.usuario || !segredo.senha) return SEM_SESSAO;
    if (cofre.loginAutomaticoSuspenso()) return SEM_SESSAO;

    const sessao = await estadoDoLogin.tentarSozinho('sankhya-experience', () =>
      this.#logar(segredo.usuario, segredo.senha),
    );
    return sessao ?? SEM_SESSAO;
  }

  /** Loga a janela com e-mail e senha; para na tela do código, que é do usuário. */
  async #logar(usuario: string, senha: string): Promise<SessaoExperience> {
    this.#criarJanela();
    const wc = this.#janela!.webContents;
    try {
      await wc.loadURL(EXPERIENCE_URL);
    } catch (erro) {
      // O Experience redireciona para `login.sankhya.com.br`; o `loadURL` rejeita com
      // ERR_ABORTED quando o redirect substitui a navegação — mas a página de login carrega
      // normalmente, então seguimos. Só outros erros (rede, DNS) abortam de verdade.
      if (!String(erro).includes('ERR_ABORTED')) {
        logEvento('experience-oculta-falha-abrir', { erro: String(erro) });
        return SEM_SESSAO;
      }
    }

    // A partição é persistente: com a sessão viva, o Experience abre logado. Com um token
    // vencido nela, o vencimento já diz que o login vai pedir o código.
    const aoAbrir = await capturarTokenDeWebContents(wc).catch(() => SEM_SESSAO);
    if (sessaoUtil(aoAbrir)) return this.#concluir(aoAbrir);
    if (this.#naoTentar(aoAbrir)) {
      this.destruir();
      return SEM_SESSAO;
    }

    const envio = await preencherESubmeterLogin(wc, usuario, senha);
    if (envio === 'falhou') {
      logEvento('experience-oculta-sem-tela-de-login');
      return SEM_SESSAO;
    }
    const fim =
      envio === 'codigo'
        ? { sessao: null, viuCodigo: true }
        : await esperarSessaoDoExperience(wc, ESPERA_DO_TOKEN_MS, true);
    if (fim.viuCodigo) return this.#pararNoCodigo(aoAbrir.expIso);
    if (!fim.sessao) {
      logEvento('experience-oculta-token-timeout');
      cofre.registrarLoginAutomatico('sankhya-experience', false);
      return SEM_SESSAO;
    }
    cofre.registrarLoginAutomatico('sankhya-experience', true);
    return this.#concluir(fim.sessao);
  }

  /** A da janela, se ela estiver no Experience; senão, a da guia. */
  async #sessaoLocal(): Promise<SessaoExperience> {
    const janela =
      this.#janela && !this.#janela.isDestroyed()
        ? await capturarTokenDeWebContents(this.#janela.webContents).catch(() => SEM_SESSAO)
        : SEM_SESSAO;
    if (sessaoUtil(janela)) return janela;
    const guia = await this.#sessaoDaGuia().catch(() => SEM_SESSAO);
    return sessaoUtil(guia) || !janela.presente ? guia : janela;
  }

  /**
   * Não tenta com o pedido em aberto (ou o token já vencido, que vira pedido) nem com o
   * token a menos da folga do fim: ele ainda vale, e logar agora só pediria o código antes
   * da hora. Vencido de fato, vira pedido na volta seguinte.
   */
  #naoTentar(sessao: SessaoExperience): boolean {
    if (estadoDoLogin.pedidoAntesDeTentar('sankhya-experience', sessao.expIso)) return true;
    return sessao.presente && !sessaoVencida(sessao.expIso, new Date(), 0);
  }

  /**
   * A tela do código só aparece depois de a senha ser aceita: o login automático não conta
   * a tentativa, e o pedido fica até o usuário entrar.
   */
  #pararNoCodigo(venceEm: string): SessaoExperience {
    cofre.registrarLoginAutomatico('sankhya-experience', true);
    estadoDoLogin.pedirAoUsuario('sankhya-experience', 'codigo', venceEm);
    this.destruir();
    return SEM_SESSAO;
  }

  #concluir(sessao: SessaoExperience): SessaoExperience {
    logEvento('experience-oculta-token-pronto', { expIso: sessao.expIso });
    estadoDoLogin.concluirLogin('sankhya-experience');
    return sessao;
  }

  #criarJanela(): void {
    this.destruir();
    this.#janela = criarJanelaOculta(PARTICAO_EXPERIENCE);
    logEvento('experience-oculta-janela-criada');
  }
}

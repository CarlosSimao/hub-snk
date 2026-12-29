/**
 * Login nas abas erp/experience do próprio shell, com a credencial do cofre: no boot e
 * quando a guia cai na tela de login. O SankhyaOm entra pelo Sankhya Pass
 * (`entrarPeloSankhyaPass`); o Experience, pelo mesmo preenchimento das bases de cliente
 * (`autofill.ts`). O critério de sucesso não é "preencheu" e sim "a sessão pôde ser
 * capturada depois".
 *
 * Todo login novo pede um código que só o usuário tem (o app autenticador no SankhyaOm, o
 * e-mail no Experience). Por isso o login sozinho só serve enquanto a sessão está viva; sem
 * ela, o login para e pede o usuário, que entra pela janela de `entrarComOUsuario`.
 */
import { BrowserWindow } from 'electron';
import * as cofre from './cofreCredenciais';
import { ERP_URL, EXPERIENCE_URL, HOST_LOGIN_GOOGLE, ICONE, PARTICAO } from '../config';
import { logEvento } from '../log';
import { paginaNoHost } from './autofill';
import {
  capturar,
  descartarSessaoDoSankhyaOm,
  descartarTokenDoExperience,
  urlDeLogin,
  type ResultadoCaptura,
} from './navegador';
import {
  entrarPeloSankhyaPass,
  ESPERA_DO_LOGIN_COM_O_USUARIO_MS,
  estadoDoLogin,
  MENSAGEM_DO_SANKHYA_PASS,
  pedidoDoSankhyaOm,
  preencherESubmeterLogin,
  vencimentoDoSankhyaPass,
} from './loginOcultoSankhya';
import {
  ESPERA_DO_TOKEN_MS,
  esperarSessaoDoExperience,
  SEM_SESSAO,
  sessaoUtil,
} from './janelaExperienceOculta';
import { capturarTokenDeWebContents } from './sessions';
import type { MotivoDoPedido } from './estadoDoLogin';
import { avisarSankhyaIdAusente, pushSessaoExperience } from '../backend/backendClient';
import type { TabManager } from '../interface/tabs';

/** Tempo para o POST de login terminar e a página redirecionar antes de ler cookie/token. */
const PAUSA_APOS_SENHA_MS = 2_000;
const TENTATIVAS_DE_CAPTURA = 5;
const INTERVALO_MS = 1_000;
/** Evita reentrar a cada `did-finish-load` da própria navegação que este módulo dispara. */
const COOLDOWN_MS = 20_000;

export const MENSAGEM_DO_EXPERIENCE: Record<MotivoDoPedido, string> = {
  codigo: 'o Experience pede o código enviado por e-mail — clique em Entrar no aviso do HUB SNK',
  google: 'o Experience pede o login — clique em Entrar no aviso do HUB SNK',
  vencida: 'a sessão do Experience venceu — clique em Entrar no aviso do HUB SNK',
};

/** O login em curso de cada sistema: quem pede no meio dele recebe o mesmo resultado. */
const emAndamento = new Map<cofre.Sistema, Promise<ResultadoCaptura>>();
const ultimaTentativa = new Map<cofre.Sistema, number>();
/** A janela de login aberta para o usuário, de cada sistema, e o login que espera por ela. */
const janelasDoUsuario = new Map<cofre.Sistema, BrowserWindow>();
const MENSAGEM_DE_OUTRO_LOGIN =
  'outro login do sistema está em andamento — tente de novo em instantes';
const loginsComOUsuario = new Map<cofre.Sistema, Promise<ResultadoCaptura>>();

export function podeTentar(sistema: cofre.Sistema): boolean {
  if (emAndamento.has(sistema)) return false;
  // A janela oculta ou a do usuário já está entrando: um segundo login mandaria outro código.
  // O pedido em aberto não barra aqui: `logarNaGuia` o reconfere (alguém pode ter entrado
  // pela guia) sem chamar o servidor.
  if (estadoDoLogin.loginEmCurso(sistema)) return false;
  // A suspensão é da senha salva, que só o Experience ainda envia: o SankhyaOm entra pelo e-mail.
  if (sistema === 'sankhya-experience' && cofre.loginAutomaticoSuspenso()) return false;
  const anterior = ultimaTentativa.get(sistema);
  return !anterior || Date.now() - anterior > COOLDOWN_MS;
}

function pausa(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function falha(erro: string): ResultadoCaptura {
  return { ok: false, cookies: 0, erro };
}

/**
 * Preenche e submete o login na aba já aberta do sistema, e só então captura a sessão.
 * Nunca troca a guia visível: opera na `WebContentsView` em segundo plano, então o
 * usuário só percebe se estiver com aquela guia em foco no momento.
 *
 * Um pedido no meio de outro login do mesmo sistema espera esse login e devolve o
 * resultado dele, em vez de um erro. O intervalo entre tentativas é só dos disparos
 * automáticos da guia (`podeTentar`).
 */
export function autoLoginSankhya(
  tabs: TabManager | null,
  sistema: cofre.Sistema,
): Promise<ResultadoCaptura> {
  const emCurso = emAndamento.get(sistema);
  if (emCurso) return emCurso;
  const login = estadoDoLogin
    .tentarSozinho(sistema, () => logarNaGuia(tabs, sistema))
    .then((resultado) => resultado ?? falha(MENSAGEM_DE_OUTRO_LOGIN))
    .finally(() => emAndamento.delete(sistema));
  emAndamento.set(sistema, login);
  return login;
}

async function logarNaGuia(
  tabs: TabManager | null,
  sistema: cofre.Sistema,
): Promise<ResultadoCaptura> {
  if (sistema === 'sankhya-experience' && cofre.loginAutomaticoSuspenso()) {
    return falha(cofre.MENSAGEM_DE_LOGIN_SUSPENSO);
  }

  const segredo = cofre.revelar(sistema);
  if (!cofre.status(sistema).definido) return falha('sem Sankhya ID (e-mail e senha) salvo');

  const id = sistema === 'sankhya-erp' ? 'erp' : 'experience';
  const view = tabs?.aba(id);
  if (!view) return falha('a aba do sistema ainda não abriu');
  // Guia no Google é o usuário no meio do login: recarregar o `/mge/` o derrubaria.
  if (sistema === 'sankhya-erp' && paginaNoHost(view.webContents, (h) => h === HOST_LOGIN_GOOGLE)) {
    return falha(MENSAGEM_DO_SANKHYA_PASS.google);
  }

  let venceEm = '';
  if (sistema === 'sankhya-erp') {
    const pedido = await pedidoDoSankhyaOm();
    if (pedido) return falha(MENSAGEM_DO_SANKHYA_PASS[pedido.motivo]);
  } else {
    // Já logado, o Experience não mostra tela de login: esperar por ela seria em vão.
    const jaLogado = await capturar(tabs, sistema);
    if (jaLogado.ok && (!jaLogado.expira || Date.parse(jaLogado.expira) > Date.now())) {
      cofre.registrarLoginAutomatico(sistema, true);
      estadoDoLogin.concluirLogin(sistema);
      logEvento('autologin-sankhya-ja-logado', { sistema });
      return jaLogado;
    }
    venceEm = jaLogado.expira ?? '';
    const pedido = estadoDoLogin.pedidoAntesDeTentar(sistema, venceEm);
    if (pedido) return falha(MENSAGEM_DO_EXPERIENCE[pedido.motivo]);
  }

  ultimaTentativa.set(sistema, Date.now());
  logEvento('autologin-sankhya-iniciado', { sistema });
  view.webContents.loadURL(urlDeLogin(sistema));
  if (sistema === 'sankhya-erp') {
    const entrada = await entrarPeloSankhyaPass(view.webContents, segredo.usuario);
    if (entrada !== 'workspace') {
      logEvento('autologin-sankhya-sem-workspace', { sistema, entrada });
      return falha(MENSAGEM_DO_SANKHYA_PASS[entrada]);
    }
  } else {
    const envio = await preencherESubmeterLogin(view.webContents, segredo.usuario, segredo.senha);
    if (envio === 'codigo') return pararNoCodigoDoExperience(venceEm);
    if (envio === 'falhou') {
      // Outra guia ou janela oculta pode ter esgotado as tentativas durante a espera.
      if (cofre.loginAutomaticoSuspenso()) return falha(cofre.MENSAGEM_DE_LOGIN_SUSPENSO);
      logEvento('autologin-sankhya-sem-tela-reconhecida', { sistema });
      return falha(
        'não reconheci a tela de login para preencher sozinho — faça o login na guia e capture manualmente',
      );
    }
    // A mesma espera da janela oculta: com a rede lenta, a tela do código demora a vir, e
    // olhar cedo demais contaria a senha aceita como recusada.
    const fim = await esperarSessaoDoExperience(view.webContents, ESPERA_DO_TOKEN_MS, true);
    if (fim.viuCodigo) return pararNoCodigoDoExperience(venceEm);
    // No Experience, o token é a única prova de que a senha foi aceita.
    cofre.registrarLoginAutomatico(sistema, Boolean(fim.sessao));
  }

  await pausa(PAUSA_APOS_SENHA_MS);
  for (let tentativa = 0; tentativa < TENTATIVAS_DE_CAPTURA; tentativa++) {
    const resultado = await capturar(tabs, sistema);
    if (resultado.ok) {
      estadoDoLogin.concluirLogin(sistema);
      logEvento('autologin-sankhya-concluido', { sistema });
      return resultado;
    }
    await pausa(INTERVALO_MS);
  }
  return falha(
    'login automático entrou, mas a sessão não veio — confira o Sankhya ID e tente de novo',
  );
}

/** A tela do código vem depois da senha aceita: não conta tentativa, e o pedido avisa o usuário. */
function pararNoCodigoDoExperience(venceEm: string): ResultadoCaptura {
  cofre.registrarLoginAutomatico('sankhya-experience', true);
  estadoDoLogin.pedirAoUsuario('sankhya-experience', 'codigo', venceEm);
  return falha(MENSAGEM_DO_EXPERIENCE.codigo);
}

/**
 * A janela em que o usuário entra: só o login, na partição das guias, e fecha sozinha
 * quando ele termina. Uma por sistema: quem pede no meio dele (o sino, a Agenda, a tela do
 * Sankhya ID) espera o mesmo login, e a janela já aberta vem para a frente. Enquanto ela
 * está aberta, nenhum login automático do sistema começa (`estadoDoLogin`).
 *
 * `renovar` é o "Renovar" do aviso de vencimento: com a sessão ainda viva, a janela fecharia
 * na hora sem sessão nova. A sessão atual é descartada antes (as guias caem até o login
 * terminar), e só vale como renovado o vencimento posterior ao antigo.
 */
export function entrarComOUsuario(
  tabs: TabManager | null,
  sistema: cofre.Sistema,
  renovar = false,
): Promise<ResultadoCaptura> {
  // Sem o Sankhya ID, a janela só esperaria 5 minutos por um login que o HUB SNK não preenche.
  if (!cofre.status(sistema).definido) return Promise.resolve(pedirOSankhyaId(sistema));
  const emCurso = loginsComOUsuario.get(sistema);
  if (emCurso) {
    janelasDoUsuario.get(sistema)?.focus();
    return emCurso;
  }
  const login = estadoDoLogin
    .entrarComOUsuario(sistema, () =>
      sistema === 'sankhya-erp' ? entrarNoSankhyaOm(renovar) : entrarNoExperience(renovar),
    )
    .then((resultado) => {
      // A guia entra depois, fora do login do usuário: o dela não decide o resultado.
      if (resultado.ok) void atualizarAGuia(tabs, sistema);
      return resultado;
    })
    .finally(() => {
      loginsComOUsuario.delete(sistema);
      janelasDoUsuario.delete(sistema);
    });
  loginsComOUsuario.set(sistema, login);
  return login;
}

const MENSAGEM_SEM_SANKHYA_ID: Record<cofre.Sistema, string> = {
  'sankhya-erp': 'sem Sankhya ID salvo — informe o e-mail em Configurações › Sankhya',
  'sankhya-experience':
    'sem Sankhya ID salvo — informe o e-mail e a senha do Experience em Configurações › Sankhya',
};
/** Sistemas já avisados nesta abertura: o backend também não repete a notificação. */
const semSankhyaIdAvisado = new Set<cofre.Sistema>();

/** Não abre janela: pede, uma vez, que o Sankhya ID seja configurado. */
function pedirOSankhyaId(sistema: cofre.Sistema): ResultadoCaptura {
  if (!semSankhyaIdAvisado.has(sistema)) {
    semSankhyaIdAvisado.add(sistema);
    logEvento('entrar-com-o-usuario-sem-sankhya-id', { sistema });
    void avisarSankhyaIdAusente(sistema);
  }
  return falha(MENSAGEM_SEM_SANKHYA_ID[sistema]);
}

/**
 * A guia pode ter tentado há pouco e parado no login, onde o login automático não mexe
 * nela: volta à entrada do sistema, que agora abre pela sessão que a janela deixou.
 */
async function atualizarAGuia(tabs: TabManager | null, sistema: cofre.Sistema): Promise<void> {
  ultimaTentativa.delete(sistema);
  const id = sistema === 'sankhya-erp' ? 'erp' : 'experience';
  await tabs
    ?.aba(id)
    ?.webContents.loadURL(urlDeLogin(sistema))
    .catch(() => undefined);
  if (sistema === 'sankhya-erp') await autoLoginSankhya(tabs, sistema);
}

/** Vencimento novo depois do antigo: sem isso, o "Renovar" não renovou nada. */
function renovou(antigo: string, novo: string): boolean {
  return !antigo || Date.parse(novo) > Date.parse(antigo);
}

function abrirJanelaDoUsuario(sistema: cofre.Sistema, titulo: string): BrowserWindow {
  const janela = new BrowserWindow({
    width: 520,
    height: 720,
    title: titulo,
    icon: ICONE,
    autoHideMenuBar: true,
    webPreferences: {
      partition: PARTICAO,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  janelasDoUsuario.set(sistema, janela);
  return janela;
}

/**
 * SankhyaOm: o HUB SNK digita o e-mail no Sankhya Pass e escolhe a conta do Google; o que o
 * Google pedir além disso e o código do app autenticador o usuário faz ali mesmo. A janela
 * fecha quando o SankhyaOm abre.
 *
 * Para renovar, os cookies do Sankhya Pass e do SankhyaOm saem antes: com eles, o Keycloak
 * devolveria a janela ao workspace na mesma sessão, com o mesmo vencimento (reautenticar
 * nele não estende o prazo máximo).
 */
async function entrarNoSankhyaOm(renovar: boolean): Promise<ResultadoCaptura> {
  const { usuario } = cofre.revelar('sankhya-erp');
  const antigo = renovar ? await vencimentoDoSankhyaPass() : '';
  if (renovar) await descartarSessaoDoSankhyaOm();
  const janela = abrirJanelaDoUsuario('sankhya-erp', 'Entrar — SankhyaOm');
  logEvento('entrar-com-o-usuario-aberto', { sistema: 'sankhya-erp', renovar });
  janela.webContents.loadURL(ERP_URL).catch(() => undefined);
  const entrada = await entrarPeloSankhyaPass(janela.webContents, usuario, true);
  if (!janela.isDestroyed()) janela.destroy();
  logEvento('entrar-com-o-usuario-concluido', { sistema: 'sankhya-erp', entrada });
  if (entrada !== 'workspace') {
    return falha(
      entrada === 'sem-email'
        ? MENSAGEM_DO_SANKHYA_PASS['sem-email']
        : 'o login no SankhyaOm não terminou — clique em Entrar e tente de novo',
    );
  }
  const novo = await vencimentoDoSankhyaPass();
  if (renovar && !renovou(antigo, novo)) {
    return falha('a sessão do SankhyaOm não foi renovada — clique em Renovar e tente de novo');
  }
  return { ok: true, cookies: 0, expira: novo };
}

/**
 * Experience: o HUB SNK digita o e-mail e a senha do Sankhya ID e para na tela do código; o
 * usuário digita o código que chegou por e-mail. A janela fecha quando o token aparece, que
 * vai na hora para o backend: a ação que abriu a janela segue com ele.
 *
 * Para renovar, o token atual sai do `localStorage` antes, e só vale um token que vença
 * depois dele.
 */
async function entrarNoExperience(renovar: boolean): Promise<ResultadoCaptura> {
  const { usuario, senha } = cofre.revelar('sankhya-experience');
  const janela = abrirJanelaDoUsuario('sankhya-experience', 'Entrar — Experience');
  const wc = janela.webContents;
  logEvento('entrar-com-o-usuario-aberto', { sistema: 'sankhya-experience', renovar });
  await wc.loadURL(EXPERIENCE_URL).catch(() => undefined);
  const aoAbrir = await capturarTokenDeWebContents(wc).catch(() => SEM_SESSAO);
  if (renovar) {
    await descartarTokenDoExperience();
    await wc.loadURL(EXPERIENCE_URL).catch(() => undefined);
  }
  // Logado, o Experience não mostra login: preencher ali pegaria um campo qualquer da tela.
  if ((renovar || !sessaoUtil(aoAbrir)) && usuario && senha) {
    void preencherESubmeterLogin(wc, usuario, senha);
  }
  const venceDepoisDe = renovar ? aoAbrir.expIso : '';
  const fim = await esperarSessaoDoExperience(
    wc,
    ESPERA_DO_LOGIN_COM_O_USUARIO_MS,
    false,
    venceDepoisDe,
  );
  if (!janela.isDestroyed()) janela.destroy();
  logEvento('entrar-com-o-usuario-concluido', {
    sistema: 'sankhya-experience',
    entrou: Boolean(fim.sessao),
  });
  // A tela do código e o token só vêm com a senha aceita.
  if (fim.sessao || fim.viuCodigo) cofre.registrarLoginAutomatico('sankhya-experience', true);
  if (!fim.sessao) {
    return falha(
      renovar
        ? 'a sessão do Experience não foi renovada — clique em Renovar e tente de novo'
        : 'o login no Experience não terminou — clique em Entrar e tente de novo',
    );
  }

  estadoDoLogin.concluirLogin('sankhya-experience');
  const { usuario: email, token, expIso } = fim.sessao;
  await pushSessaoExperience({ usuario: email, token, expira: expIso });
  return { ok: true, cookies: 0, token: true, expira: expIso };
}

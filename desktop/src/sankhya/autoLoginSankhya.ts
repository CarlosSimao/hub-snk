/**
 * Login automático nas abas erp/experience do próprio shell, com a credencial do cofre:
 * no boot, quando a guia cai na tela de login e quando a tela pede ("Conectar", "Entrar
 * com Google"). O SankhyaOm entra pelo Sankhya Pass (`entrarPeloSankhyaPass`); o
 * Experience, pelo mesmo preenchimento das bases de cliente (`autofill.ts`). O critério de
 * sucesso não é "preencheu" e sim "a sessão pôde ser capturada depois".
 */
import { BrowserWindow } from 'electron';
import * as cofre from './cofreCredenciais';
import { ERP_URL, HOST_LOGIN_GOOGLE, ICONE, PARTICAO } from '../config';
import { logEvento } from '../log';
import { paginaNoHost } from './autofill';
import { capturar, urlDeLogin, type ResultadoCaptura } from './navegador';
import {
  entrarPeloSankhyaPass,
  MENSAGEM_DO_SANKHYA_PASS,
  preencherESubmeterLogin,
} from './loginOcultoSankhya';
import type { TabManager } from '../interface/tabs';

/** Tempo para o POST de login terminar e a página redirecionar antes de ler cookie/token. */
const PAUSA_APOS_SENHA_MS = 2_000;
const TENTATIVAS_DE_CAPTURA = 5;
const INTERVALO_MS = 1_000;
/** Evita reentrar a cada `did-finish-load` da própria navegação que este módulo dispara. */
const COOLDOWN_MS = 20_000;

/** O login em curso de cada sistema: quem pede no meio dele recebe o mesmo resultado. */
const emAndamento = new Map<cofre.Sistema, Promise<ResultadoCaptura>>();
const ultimaTentativa = new Map<cofre.Sistema, number>();

export function podeTentar(sistema: cofre.Sistema): boolean {
  if (emAndamento.has(sistema)) return false;
  // A suspensão é da senha salva, que só o Experience ainda envia: o SankhyaOm entra pelo e-mail.
  if (sistema === 'sankhya-experience' && cofre.loginAutomaticoSuspenso()) return false;
  const anterior = ultimaTentativa.get(sistema);
  return !anterior || Date.now() - anterior > COOLDOWN_MS;
}

function pausa(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Preenche e submete o login na aba já aberta do sistema, e só então captura a sessão.
 * Nunca troca a guia visível: opera na `WebContentsView` em segundo plano, então o
 * usuário só percebe se estiver com aquela guia em foco no momento.
 *
 * Um pedido no meio de outro login do mesmo sistema (o clique em "Conectar" enquanto a
 * guia já loga sozinha) espera esse login e devolve o resultado dele, em vez de um erro.
 * O intervalo entre tentativas é só dos disparos automáticos da guia (`podeTentar`): quem
 * clica quer o login agora.
 */
export function autoLoginSankhya(
  tabs: TabManager | null,
  sistema: cofre.Sistema,
): Promise<ResultadoCaptura> {
  const emCurso = emAndamento.get(sistema);
  if (emCurso) return emCurso;
  const login = logarNaGuia(tabs, sistema).finally(() => emAndamento.delete(sistema));
  emAndamento.set(sistema, login);
  return login;
}

async function logarNaGuia(
  tabs: TabManager | null,
  sistema: cofre.Sistema,
): Promise<ResultadoCaptura> {
  if (sistema === 'sankhya-experience' && cofre.loginAutomaticoSuspenso()) {
    return { ok: false, cookies: 0, erro: cofre.MENSAGEM_DE_LOGIN_SUSPENSO };
  }

  const segredo = cofre.revelar(sistema);
  if (!cofre.status(sistema).definido) {
    return { ok: false, cookies: 0, erro: 'sem Sankhya ID (e-mail e senha) salvo' };
  }

  const id = sistema === 'sankhya-erp' ? 'erp' : 'experience';
  const view = tabs?.aba(id);
  if (!view) {
    return { ok: false, cookies: 0, erro: 'a aba do sistema ainda não abriu' };
  }
  // Guia no Google é o usuário no meio do login: recarregar o `/mge/` o derrubaria.
  if (sistema === 'sankhya-erp' && paginaNoHost(view.webContents, (h) => h === HOST_LOGIN_GOOGLE)) {
    return { ok: false, cookies: 0, erro: MENSAGEM_DO_SANKHYA_PASS.google };
  }

  if (sistema === 'sankhya-experience') {
    // Já logado, o Experience não mostra tela de login: esperar por ela seria em vão.
    const jaLogado = await capturar(tabs, sistema);
    if (jaLogado.ok && (!jaLogado.expira || Date.parse(jaLogado.expira) > Date.now())) {
      cofre.registrarLoginAutomatico(sistema, true);
      logEvento('autologin-sankhya-ja-logado', { sistema });
      return jaLogado;
    }
  }

  ultimaTentativa.set(sistema, Date.now());
  logEvento('autologin-sankhya-iniciado', { sistema });
  view.webContents.loadURL(urlDeLogin(sistema));
  if (sistema === 'sankhya-erp') {
    const entrada = await entrarPeloSankhyaPass(view.webContents, segredo.usuario);
    if (entrada !== 'workspace') {
      logEvento('autologin-sankhya-sem-workspace', { sistema, entrada });
      return { ok: false, cookies: 0, erro: MENSAGEM_DO_SANKHYA_PASS[entrada] };
    }
  } else if (!(await preencherESubmeterLogin(view.webContents, segredo.usuario, segredo.senha))) {
    // Outra guia ou janela oculta pode ter esgotado as tentativas durante a espera.
    if (cofre.loginAutomaticoSuspenso()) {
      return { ok: false, cookies: 0, erro: cofre.MENSAGEM_DE_LOGIN_SUSPENSO };
    }
    logEvento('autologin-sankhya-sem-tela-reconhecida', { sistema });
    return {
      ok: false,
      cookies: 0,
      erro: 'não reconheci a tela de login para preencher sozinho — faça o login na guia e capture manualmente',
    };
  }

  await pausa(PAUSA_APOS_SENHA_MS);
  for (let tentativa = 0; tentativa < TENTATIVAS_DE_CAPTURA; tentativa++) {
    const resultado = await capturar(tabs, sistema);
    if (resultado.ok) {
      if (sistema === 'sankhya-experience') cofre.registrarLoginAutomatico(sistema, true);
      logEvento('autologin-sankhya-concluido', { sistema });
      return resultado;
    }
    await pausa(INTERVALO_MS);
  }
  // No Experience, o token é a única prova de que a senha foi aceita; o SankhyaOm não usa senha.
  if (sistema === 'sankhya-experience') cofre.registrarLoginAutomatico(sistema, false);
  return {
    ok: false,
    cookies: 0,
    erro: 'login automático entrou, mas a sessão não veio — confira o Sankhya ID e tente de novo',
  };
}

/**
 * "Entrar com Google" do Sankhya ID: uma janela só com o login, na partição das guias. O
 * HUB SNK digita o e-mail e escolhe a conta; o que o Google pedir além disso o usuário faz
 * ali mesmo. A janela fecha sozinha quando o SankhyaOm abre, e a guia SankhyaOm entra em
 * seguida pela sessão que ficou, já capturada para a Agenda.
 */
export async function entrarComGoogle(tabs: TabManager | null): Promise<ResultadoCaptura> {
  const { usuario } = cofre.revelar('sankhya-erp');
  const janela = new BrowserWindow({
    width: 520,
    height: 720,
    title: 'Entrar com Google — SankhyaOm',
    icon: ICONE,
    autoHideMenuBar: true,
    webPreferences: {
      partition: PARTICAO,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  logEvento('entrar-com-google-aberto');
  janela.webContents.loadURL(ERP_URL).catch(() => undefined);
  const entrada = await entrarPeloSankhyaPass(janela.webContents, usuario, true);
  if (!janela.isDestroyed()) janela.destroy();
  logEvento('entrar-com-google-concluido', { entrada });
  if (entrada !== 'workspace') {
    const erro =
      entrada === 'sem-email'
        ? MENSAGEM_DO_SANKHYA_PASS['sem-email']
        : 'o login com o Google não terminou — clique em "Entrar com Google" e tente de novo';
    return { ok: false, cookies: 0, erro };
  }
  // A guia pode ter tentado há pouco e parado no Google, onde o login automático não mexe
  // nela: sai de lá pelo `/mge/`, que agora entra pela sessão que a janela deixou.
  ultimaTentativa.delete('sankhya-erp');
  await tabs
    ?.aba('erp')
    ?.webContents.loadURL(ERP_URL)
    .catch(() => undefined);
  return autoLoginSankhya(tabs, 'sankhya-erp');
}

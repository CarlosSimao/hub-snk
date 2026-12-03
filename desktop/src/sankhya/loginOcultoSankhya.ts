/**
 * Peças comuns às janelas ocultas que logam no Sankhya sozinhas (Agenda de Recursos e
 * Experience): criar a janela invisível e preencher/submeter o login web com a credencial
 * do cofre. Cada janela cuida do seu próprio critério de "pronto" depois disso (a Agenda
 * espera a tela abrir; o Experience espera o token aparecer).
 *
 * Login WEB de propósito: provado que o login por API cria sessão com ACL restrito. A
 * senha só existe em claro entre estas funções e a página de destino — nunca é logada.
 */
import { BrowserWindow, session, type WebContents } from 'electron';
import { paginaNoHost, scriptAutofillTick, scriptSubmeterLogin } from './autofill';
import * as cofre from './cofreCredenciais';
import {
  HOSTS_DE_LOGIN_SANKHYA,
  HOST_LOGIN_GOOGLE,
  HOST_SANKHYA_PASS,
  PARTICAO,
  URL_WORKSPACE_ERP,
} from '../config';
import { logEvento } from '../log';
import { avisarSankhyaPedeGoogle } from '../backend/backendClient';
import { decodificarJwt } from './sessions';

const JANELA_PREENCHIMENTO_MS = 90_000;
const INTERVALO_MS = 1_000;
/** Tempo para o Sankhya Pass receber o e-mail e devolver ao workspace (ou ao Google). */
const ESPERA_SANKHYA_PASS_MS = 60_000;
/** Tempo para o usuário entrar com o Google na janela aberta para isso. */
const ESPERA_ENTRAR_COM_GOOGLE_MS = 5 * 60_000;
/** Depois do clique na conta, o Google pode pedir senha ou 2FA: passado isto, é com o usuário. */
const ESPERA_APOS_ESCOLHER_CONTA_MS = 15_000;
/**
 * O tema do Sankhya Pass pode limpar o campo se o e-mail chegar antes de ele terminar de
 * montar: ainda na mesma tela depois disto, o e-mail é enviado de novo.
 */
const REENVIO_DO_EMAIL_MS = 4_000;
const ENVIOS_DO_EMAIL = 5;
/** Tempo para o React do Sankhya Pass assentar o e-mail digitado antes do clique. */
const PAUSA_PARA_O_REACT_MS = 300;
/** Validade dada ao cookie de sessão do Sankhya Pass. O prazo que vale é o do servidor. */
const VALIDADE_DA_SESSAO_DO_SANKHYA_PASS_S = 30 * 24 * 60 * 60;

function hostDoSankhya(host: string): boolean {
  return HOSTS_DE_LOGIN_SANKHYA.some((dominio) => host === dominio || host.endsWith(`.${dominio}`));
}

/** Janela invisível com partição própria, sem estrangular timers (o Angular do Sankhya conta requisições). */
export function criarJanelaOculta(particao: string): BrowserWindow {
  return new BrowserWindow({
    show: false,
    skipTaskbar: true,
    webPreferences: {
      partition: particao,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
}

/** Roda o autofill em ticks até a senha ser preenchida (login em duas etapas: usuário, depois senha). */
function esperarSenhaPreenchida(wc: WebContents, usuario: string, senha: string): Promise<boolean> {
  return new Promise((resolve) => {
    const inicio = Date.now();
    let preencheuUsuario = false;
    const intervalo = setInterval(() => {
      void (async () => {
        if (wc.isDestroyed() || Date.now() - inicio > JANELA_PREENCHIMENTO_MS) {
          clearInterval(intervalo);
          resolve(false);
          return;
        }
        // Fora do Sankhya (redirect, página intermediária), espera o próximo tick sem preencher.
        if (!paginaNoHost(wc, hostDoSankhya)) return;
        // A vez é tomada antes do tick porque é ele quem digita a senha: tomada depois, outra
        // guia ou janela logando ao mesmo tempo já teria enviado a dela.
        const concluirTentativa = cofre.reservarTentativaDeLogin();
        if (!concluirTentativa) {
          clearInterval(intervalo);
          logEvento('login-automatico-sem-vez');
          resolve(false);
          return;
        }
        let enviouSenha = false;
        try {
          const resultado = (await wc.executeJavaScript(
            scriptAutofillTick(usuario, senha, preencheuUsuario),
            true,
          )) as { ok: boolean; etapa?: string };
          enviouSenha = resultado.ok && resultado.etapa === 'senha';
          if (enviouSenha) {
            clearInterval(intervalo);
            resolve(true);
          } else if (resultado.ok && resultado.etapa === 'usuario') {
            preencheuUsuario = true;
          }
        } catch {
          clearInterval(intervalo);
          resolve(false);
        } finally {
          concluirTentativa(enviouSenha);
        }
      })();
    }, INTERVALO_MS);
    wc.once('destroyed', () => {
      clearInterval(intervalo);
      resolve(false);
    });
  });
}

/**
 * Preenche usuário/senha na tela de login e submete. `true` quando conseguiu submeter; o
 * critério de sucesso do login em si (redirect, token, tela) é de quem chama.
 */
export async function preencherESubmeterLogin(
  wc: WebContents,
  usuario: string,
  senha: string,
): Promise<boolean> {
  const preencheu = await esperarSenhaPreenchida(wc, usuario, senha);
  if (!preencheu) return false;
  await wc.executeJavaScript(scriptSubmeterLogin(), true).catch(() => false);
  return true;
}

export type ResultadoDoSankhyaPass = 'workspace' | 'sem-email' | 'google' | 'sem-workspace';

export const MENSAGEM_DO_SANKHYA_PASS: Record<
  Exclude<ResultadoDoSankhyaPass, 'workspace'>,
  string
> = {
  'sem-email':
    'o SankhyaOm agora entra pelo e-mail do Google — salve o seu e-mail como usuário no Sankhya ID',
  google: 'o Google pediu o login — clique em "Entrar com Google" no Sankhya ID',
  'sem-workspace': 'o SankhyaOm não abriu depois do e-mail — entre na guia SankhyaOm e confira',
};

/** Início do pedido de login do Google ainda sem resposta; vazio quando não há pedido. */
let googlePedidoDesde = '';

/** Um aviso no sino por pedido: as guias e a Agenda que caem no Google juntas não o repetem. */
function avisarQueOGooglePedeLogin(): void {
  if (googlePedidoDesde) return;
  googlePedidoDesde = new Date().toISOString();
  void avisarSankhyaPedeGoogle(googlePedidoDesde);
}

/**
 * Login do SankhyaOm pelo Sankhya Pass, com a página já carregando o `/mge/`. Digita só o
 * e-mail, e só no host do Sankhya Pass; com a sessão do Keycloak viva nem ele é pedido.
 * No Google, só escolhe a conta do mesmo e-mail na tela de escolha de conta (o Sankhya
 * Pass sempre a pede). Senha, 2FA ou qualquer outra tela do Google ficam com o usuário:
 * `interativo` é a janela em que ele está entrando, e espera por ele; fora dela, o login
 * para e o sino pede que ele entre. Nenhuma senha sai do cofre, então nada aqui conta
 * tentativa de login.
 */
export async function entrarPeloSankhyaPass(
  wc: WebContents,
  email: string,
  interativo = false,
): Promise<ResultadoDoSankhyaPass> {
  if (!email.includes('@')) return 'sem-email';
  const inicio = Date.now();
  const prazo = interativo ? ESPERA_ENTRAR_COM_GOOGLE_MS : ESPERA_SANKHYA_PASS_MS;
  let enviosDoEmail = 0;
  let ultimoEnvioEm = 0;
  let tentouEscolherConta = false;
  let escolheuContaEm = 0;
  while (!wc.isDestroyed() && Date.now() - inicio < prazo) {
    if (wc.getURL().startsWith(URL_WORKSPACE_ERP)) {
      googlePedidoDesde = '';
      return 'workspace';
    }
    if (paginaNoHost(wc, (host) => host === HOST_LOGIN_GOOGLE)) {
      if (!tentouEscolherConta && new URL(wc.getURL()).pathname.includes('accountchooser')) {
        tentouEscolherConta = true;
        const escolheu = (await wc
          .executeJavaScript(
            `(() => {
              const conta = document.querySelector(
                '[data-identifier=' + ${JSON.stringify(JSON.stringify(email.toLowerCase()))} + ']',
              );
              if (!conta) return false;
              conta.click();
              return true;
            })()`,
            true,
          )
          .catch(() => false)) as boolean;
        logEvento('sankhya-pass-conta-google', { escolheu, interativo });
        if (escolheu) escolheuContaEm = Date.now();
      }
      const esperandoOClique =
        escolheuContaEm && Date.now() - escolheuContaEm < ESPERA_APOS_ESCOLHER_CONTA_MS;
      if (!interativo && !esperandoOClique) {
        avisarQueOGooglePedeLogin();
        return 'google';
      }
    } else if (
      enviosDoEmail < ENVIOS_DO_EMAIL &&
      Date.now() - ultimoEnvioEm > REENVIO_DO_EMAIL_MS &&
      paginaNoHost(wc, (host) => host === HOST_SANKHYA_PASS)
    ) {
      // O tema do Sankhya Pass é React, e o campo é controlado: `value` atribuído direto
      // some no próximo render. Pelo setter nativo e com o evento `input`, o React aceita o
      // valor; a pausa deixa o estado assentar antes do clique. O último e-mail que a tela
      // repete no campo é conferido e corrigido em vez de pulado.
      const enviou = (await wc
        .executeJavaScript(
          `(async () => {
            if (document.readyState !== 'complete') return false;
            const campo = document.querySelector('#kc-form-login input[name="username"]');
            const botao = document.querySelector('#kc-login');
            if (!campo || !botao) return false;
            if (campo.value !== ${JSON.stringify(email)}) {
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(
                campo,
                ${JSON.stringify(email)},
              );
              campo.dispatchEvent(new Event('input', { bubbles: true }));
              await new Promise((resolve) => setTimeout(resolve, ${PAUSA_PARA_O_REACT_MS}));
            }
            botao.click();
            return true;
          })()`,
          true,
        )
        .catch(() => false)) as boolean;
      if (enviou) {
        enviosDoEmail += 1;
        ultimoEnvioEm = Date.now();
        logEvento('sankhya-pass-email-enviado', { envio: enviosDoEmail, interativo });
      }
    }
    await new Promise((resolve) => setTimeout(resolve, INTERVALO_MS));
  }
  logEvento('sankhya-pass-sem-workspace', { enviosDoEmail, interativo });
  return 'sem-workspace';
}

/**
 * O Sankhya Pass guarda a sessão num cookie de sessão, que o Electron não grava ao fechar:
 * cada reinício do HUB SNK ou do PC pedia o Google de novo. Como o Chrome com "continuar
 * de onde parou", cada cookie de sessão do Sankhya Pass na partição das guias é regravado
 * com validade, e sobrevive ao fechamento. O servidor continua decidindo quando a sessão
 * acaba; o `exp` do `KEYCLOAK_IDENTITY` vai para o log para se saber esse prazo.
 */
export function manterSessaoDoSankhyaPass(): void {
  const cookies = session.fromPartition(PARTICAO).cookies;
  cookies.on('changed', (_evento, cookie, _causa, removido) => {
    if (removido || cookie.expirationDate) return;
    if (cookie.domain?.replace(/^\./, '') !== HOST_SANKHYA_PASS) return;
    const { expIso } =
      cookie.name === 'KEYCLOAK_IDENTITY' ? decodificarJwt(cookie.value) : { expIso: '' };
    logEvento('sankhya-pass-sessao-mantida', { nome: cookie.name, expIso });
    cookies
      .set({
        url: `https://${HOST_SANKHYA_PASS}${cookie.path ?? '/'}`,
        name: cookie.name,
        value: cookie.value,
        path: cookie.path,
        secure: cookie.secure,
        httpOnly: cookie.httpOnly,
        sameSite: cookie.sameSite,
        ...(cookie.hostOnly ? {} : { domain: cookie.domain }),
        expirationDate: Date.now() / 1000 + VALIDADE_DA_SESSAO_DO_SANKHYA_PASS_S,
      })
      .catch((erro: unknown) =>
        logEvento('sankhya-pass-sessao-nao-mantida', { nome: cookie.name, erro: String(erro) }),
      );
  });
}

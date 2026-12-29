/**
 * Peças comuns às janelas ocultas que logam no Sankhya sozinhas (Agenda de Recursos e
 * Experience): criar a janela invisível e preencher/submeter o login web com a credencial
 * do cofre. Cada janela cuida do seu próprio critério de "pronto" depois disso (a Agenda
 * espera a tela abrir; o Experience espera o token aparecer).
 *
 * Login WEB de propósito: provado que o login por API cria sessão com ACL restrito. A
 * senha só existe em claro entre estas funções e a página de destino — nunca é logada.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, session, type WebContents } from 'electron';
import { paginaNoHost, scriptAutofillTick, scriptSubmeterLogin } from './autofill';
import * as cofre from './cofreCredenciais';
import {
  HOSTS_DE_LOGIN_SANKHYA,
  HOST_LOGIN_GOOGLE,
  HOST_SANKHYA_PASS,
  PARTICAO,
  URL_REALM_SANKHYA_PASS,
  URL_WORKSPACE_ERP,
} from '../config';
import { logEvento } from '../log';
import { avisarSankhyaPrecisaDoUsuario } from '../backend/backendClient';
import { decodificarJwt } from './sessions';
import {
  EstadoDoLogin,
  type GuardaDosPedidos,
  type MotivoDoPedido,
  type PedidoAoUsuario,
} from './estadoDoLogin';

const JANELA_PREENCHIMENTO_MS = 90_000;
const INTERVALO_MS = 1_000;
/** Tempo para o Sankhya Pass devolver ao workspace quando a sessão dele está viva. */
const ESPERA_SANKHYA_PASS_MS = 60_000;
/** Tempo para o usuário entrar (Google e código do app autenticador) na janela aberta para isso. */
export const ESPERA_DO_LOGIN_COM_O_USUARIO_MS = 5 * 60_000;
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

const ARQUIVO_DOS_PEDIDOS = join(app.getPath('userData'), 'pedidos-de-login.json');

/** Só o que tem a forma de um pedido: um arquivo mexido à mão não trava o login. */
function ehPedido(valor: unknown): valor is PedidoAoUsuario {
  const pedido = valor as Partial<PedidoAoUsuario> | null;
  return (
    (pedido?.sistema === 'sankhya-erp' || pedido?.sistema === 'sankhya-experience') &&
    ['codigo', 'google', 'vencida'].includes(pedido.motivo ?? '') &&
    typeof pedido.desde === 'string' &&
    typeof pedido.venceEm === 'string'
  );
}

/**
 * Os pedidos em disco: sem eles, reabrir o HUB SNK (ou a atualização automática) tentava o
 * login de novo, mandava outro código e repetia o aviso. Falhar ao ler ou gravar só perde
 * essa memória: o login continua funcionando.
 */
const guardaDosPedidos: GuardaDosPedidos = {
  ler: () => {
    if (!existsSync(ARQUIVO_DOS_PEDIDOS)) return [];
    try {
      const lidos: unknown = JSON.parse(readFileSync(ARQUIVO_DOS_PEDIDOS, 'utf8'));
      return Array.isArray(lidos) ? lidos.filter(ehPedido) : [];
    } catch (erro) {
      logEvento('pedidos-de-login-ilegiveis', { erro: String(erro) });
      return [];
    }
  },
  gravar: (pedidos) => {
    try {
      writeFileSync(ARQUIVO_DOS_PEDIDOS, JSON.stringify(pedidos, null, 2), 'utf8');
    } catch (erro) {
      logEvento('pedidos-de-login-nao-gravados', { erro: String(erro) });
    }
  },
};

/**
 * O pedido ao usuário de cada sistema, um só no shell: as guias, as janelas ocultas e a
 * janela de login conferem e atualizam o mesmo. Cada pedido novo vira um aviso no sino e no
 * Windows.
 */
export const estadoDoLogin = new EstadoDoLogin({
  avisar: (pedido) => {
    logEvento('login-pede-o-usuario', { sistema: pedido.sistema, motivo: pedido.motivo });
    void avisarSankhyaPrecisaDoUsuario(pedido);
  },
  guarda: guardaDosPedidos,
});

/** Como terminou o preenchimento: senha enviada, parado na tela do código, ou nada feito. */
export type EnvioDoLogin = 'enviada' | 'codigo' | 'falhou';

/** Roda o autofill em ticks até a senha ser preenchida (login em duas etapas: usuário, depois senha). */
function esperarSenhaPreenchida(
  wc: WebContents,
  usuario: string,
  senha: string,
): Promise<'senha' | 'codigo' | false> {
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
          )) as { ok: boolean; etapa?: string; motivo?: string };
          enviouSenha = resultado.ok && resultado.etapa === 'senha';
          if (enviouSenha) {
            clearInterval(intervalo);
            resolve('senha');
          } else if (resultado.motivo === 'tela-de-codigo') {
            clearInterval(intervalo);
            resolve('codigo');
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
 * Preenche usuário/senha na tela de login e submete. `enviada` quando conseguiu submeter (o
 * critério de sucesso do login em si — redirect, token, tela — é de quem chama); `codigo`
 * quando a página já está na tela do código, onde nada é preenchido.
 */
export async function preencherESubmeterLogin(
  wc: WebContents,
  usuario: string,
  senha: string,
): Promise<EnvioDoLogin> {
  const preenchimento = await esperarSenhaPreenchida(wc, usuario, senha);
  if (preenchimento === 'codigo') return 'codigo';
  if (!preenchimento) return 'falhou';
  await wc.executeJavaScript(scriptSubmeterLogin(), true).catch(() => false);
  return 'enviada';
}

export type ResultadoDoSankhyaPass = 'workspace' | 'sem-email' | MotivoDoPedido | 'sem-workspace';

export const MENSAGEM_DO_SANKHYA_PASS: Record<
  Exclude<ResultadoDoSankhyaPass, 'workspace'>,
  string
> = {
  'sem-email':
    'o SankhyaOm agora entra pelo e-mail do Google — salve o seu e-mail como usuário no Sankhya ID',
  google: 'o SankhyaOm pede o login do Google — clique em Entrar no aviso do HUB SNK',
  codigo: 'o SankhyaOm pede o código do app autenticador — clique em Entrar no aviso do HUB SNK',
  vencida: 'a sessão do SankhyaOm venceu — clique em Entrar no aviso do HUB SNK',
  'sem-workspace': 'o SankhyaOm não abriu depois do e-mail — entre na guia SankhyaOm e confira',
};

/** Resultados em que só o usuário faz o SankhyaOm entrar. */
export function pedeOUsuario(entrada: ResultadoDoSankhyaPass): entrada is MotivoDoPedido {
  return entrada === 'codigo' || entrada === 'google' || entrada === 'vencida';
}

/**
 * Até quando vale a sessão do Sankhya Pass na partição das guias: a validade do
 * `KEYCLOAK_SESSION` (medida: 24 h depois do login, o máximo da sessão no servidor) ou, sem
 * ele, o `exp` do `KEYCLOAK_IDENTITY`. Vazio sem nenhum dos dois: o cookie vencido o
 * navegador já apagou, e "não se sabe" deixa a tentativa descobrir.
 */
export async function vencimentoDoSankhyaPass(): Promise<string> {
  const cookies = await session
    .fromPartition(PARTICAO)
    .cookies.get({ url: URL_REALM_SANKHYA_PASS })
    .catch(() => []);
  const sessao = cookies.find(
    (cookie) => cookie.name.startsWith('KEYCLOAK_SESSION') && cookie.expirationDate,
  );
  if (sessao?.expirationDate) return new Date(sessao.expirationDate * 1000).toISOString();
  const identidade = cookies.find((cookie) => cookie.name.startsWith('KEYCLOAK_IDENTITY'));
  return identidade ? decodificarJwt(identidade.value).expIso : '';
}

/** O pedido que vale antes de o SankhyaOm tentar entrar sozinho — ver `EstadoDoLogin`. */
export async function pedidoDoSankhyaOm(): Promise<PedidoAoUsuario | undefined> {
  return estadoDoLogin.pedidoAntesDeTentar('sankhya-erp', await vencimentoDoSankhyaPass());
}

/** Guarda o pedido e avisa, a menos que quem tenta já vá abrir a janela do usuário. */
async function pararNoUsuario(motivo: MotivoDoPedido, avisar: boolean): Promise<MotivoDoPedido> {
  if (avisar) estadoDoLogin.pedirAoUsuario('sankhya-erp', motivo, await vencimentoDoSankhyaPass());
  return motivo;
}

/** O que o Sankhya Pass mostra: o código do app autenticador, o e-mail do login, ou outra coisa. */
async function telaDoSankhyaPass(wc: WebContents): Promise<'codigo' | 'email' | 'outra'> {
  return (await wc
    .executeJavaScript(
      `(() => {
        if (document.querySelector('#kc-otp-login-form, input#otp[name="otp"]')) return 'codigo';
        const email = document.querySelector('#kc-form-login input[name="username"]');
        return document.readyState === 'complete' && email ? 'email' : 'outra';
      })()`,
      true,
    )
    .catch(() => 'outra')) as 'codigo' | 'email' | 'outra';
}

/**
 * O tema do Sankhya Pass é React, e o campo é controlado: `value` atribuído direto some no
 * próximo render. Pelo setter nativo e com o evento `input`, o React aceita o valor; a
 * pausa deixa o estado assentar antes do clique. O último e-mail que a tela repete no campo
 * é conferido e corrigido em vez de pulado.
 */
async function enviarEmail(wc: WebContents, email: string): Promise<boolean> {
  return (await wc
    .executeJavaScript(
      `(async () => {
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
}

/** Na escolha de conta do Google, clica na do mesmo e-mail. */
async function escolherContaDoGoogle(wc: WebContents, email: string): Promise<boolean> {
  return (await wc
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
}

/**
 * Login do SankhyaOm pelo Sankhya Pass, com a página já carregando o `/mge/`. Com a sessão
 * do Keycloak viva, a página volta sozinha ao workspace.
 *
 * Sem ela, todo login novo passa pelo Google e pelo código do app autenticador, que só o
 * usuário faz. Fora da janela dele (`interativo`), o login para na primeira tela que pede
 * alguém (o e-mail do Sankhya Pass, o Google, o código), guarda o pedido e avisa: digitar o
 * e-mail ali só faria o servidor pedir o código de novo. Na janela dele, o HUB SNK digita só
 * o e-mail e escolhe a conta do Google; o resto é com o usuário. Nenhuma senha sai do
 * cofre, então nada aqui conta tentativa de login. `avisarOUsuario` falso é a ação do
 * usuário, que abre a janela dele em seguida: o pedido e o aviso sobrariam no sino.
 */
export async function entrarPeloSankhyaPass(
  wc: WebContents,
  email: string,
  interativo = false,
  avisarOUsuario = true,
): Promise<ResultadoDoSankhyaPass> {
  if (!email.includes('@')) return 'sem-email';
  const inicio = Date.now();
  const prazo = interativo ? ESPERA_DO_LOGIN_COM_O_USUARIO_MS : ESPERA_SANKHYA_PASS_MS;
  let enviosDoEmail = 0;
  let ultimoEnvioEm = 0;
  let tentouEscolherConta = false;
  while (!wc.isDestroyed() && Date.now() - inicio < prazo) {
    if (wc.getURL().startsWith(URL_WORKSPACE_ERP)) {
      estadoDoLogin.concluirLogin('sankhya-erp');
      return 'workspace';
    }
    if (paginaNoHost(wc, (host) => host === HOST_LOGIN_GOOGLE)) {
      if (!interativo) return pararNoUsuario('google', avisarOUsuario);
      if (!tentouEscolherConta && new URL(wc.getURL()).pathname.includes('accountchooser')) {
        tentouEscolherConta = true;
        const escolheu = await escolherContaDoGoogle(wc, email);
        logEvento('sankhya-pass-conta-google', { escolheu });
      }
    } else if (paginaNoHost(wc, (host) => host === HOST_SANKHYA_PASS)) {
      const tela = await telaDoSankhyaPass(wc);
      if (!interativo && tela !== 'outra') {
        return pararNoUsuario(tela === 'codigo' ? 'codigo' : 'vencida', avisarOUsuario);
      }
      const podeReenviar =
        enviosDoEmail < ENVIOS_DO_EMAIL && Date.now() - ultimoEnvioEm > REENVIO_DO_EMAIL_MS;
      if (tela === 'email' && podeReenviar && (await enviarEmail(wc, email))) {
        enviosDoEmail += 1;
        ultimoEnvioEm = Date.now();
        logEvento('sankhya-pass-email-enviado', { envio: enviosDoEmail });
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

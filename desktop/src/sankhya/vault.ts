/**
 * Credencial de banco das bases de cliente, lida do Vault da Sankhya (HashiCorp Vault).
 * O formulário do banco chama isto pela ponte (`/vault/*`) para preencher os campos; nada
 * é gravado aqui.
 *
 * O login é o da própria interface do Vault, com o Google, numa janela visível: o
 * `redirect_uri` do OIDC só aceita o callback da interface, então chamar o `auth_url` com
 * um retorno próprio não funcionaria. Quando a interface grava o token no `localStorage`,
 * ele é lido e conferido no Vault; a janela fecha e o storage da partição é apagado.
 *
 * O token vive só na variável deste módulo, enquanto o HUB SNK está aberto: nunca em
 * disco, log ou URL. Nenhum valor de segredo é logado.
 */
import { BrowserWindow, net, session } from 'electron';
import { HOST_LOGIN_GOOGLE, ICONE, PARTICAO_VAULT, VAULT_URL } from '../config';
import { logEvento, origemSemQuery } from '../log';

/**
 * O mesmo prazo do "Entrar com Google" do Sankhya ID: o Google pode pedir senha e 2FA. Os
 * prazos do backend para estas rotas (`src/sankhya/vault.ts`) são somados a partir destes.
 */
const ESPERA_DO_LOGIN_MS = 5 * 60_000;
const INTERVALO_MS = 1_000;
const TIMEOUT_DA_API_MS = 15_000;

/** Repetido em `src/sankhya/vault.ts`: o shell e o backend não compartilham código. */
export const AMBIENTES_DO_VAULT = ['prd', 'tst'] as const;
export type AmbienteDoVault = (typeof AMBIENTES_DO_VAULT)[number];

/** Pasta de cliente dentro de um secrets engine KV v2 (`<mount>/<pasta>/prd`). Repetida em `src/sankhya/vault.ts`. */
export interface PastaDoVault {
  mount: string;
  pasta: string;
}

/** Falha com a mensagem que o formulário mostra e o status que a ponte devolve. */
export class VaultError extends Error {
  readonly status: number;

  constructor(mensagem: string, status: number) {
    super(mensagem);
    this.status = status;
  }
}

const MENSAGEM_DE_SESSAO_EXPIRADA =
  'a sessão do Vault expirou — clique em "Buscar no Vault" para entrar de novo';

let token = '';
let loginEmCurso: Promise<string> | null = null;

function pausa(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Cada trecho codificado à parte: o mount pode ter `/`, e `..` nunca chega ao Vault. */
function caminhoDoVault(...partes: string[]): string {
  const segmentos = partes.flatMap((parte) => parte.split('/')).filter(Boolean);
  if (segmentos.some((segmento) => segmento === '.' || segmento === '..')) {
    throw new VaultError('caminho do Vault inválido', 400);
  }
  return segmentos.map(encodeURIComponent).join('/');
}

/** `net.fetch` passa pelo proxy e pelos certificados do sistema, como as guias. */
async function chamarApi(caminho: string, tokenUsado: string): Promise<Response> {
  try {
    return await net.fetch(`${VAULT_URL}/v1/${caminho}`, {
      headers: { 'x-vault-token': tokenUsado },
      signal: AbortSignal.timeout(TIMEOUT_DA_API_MS),
    });
  } catch (erro) {
    throw new VaultError(`não consegui falar com o Vault: ${(erro as Error).message}`, 502);
  }
}

async function tokenAceito(candidato: string): Promise<boolean> {
  return (await chamarApi('auth/token/lookup-self', candidato)).ok;
}

/**
 * Lê o token que a interface do Vault grava ao entrar (chaves `vault-<método>☃<cluster>`,
 * com o token no campo `token`). As duas áreas, porque a interface escolhe uma delas.
 */
const SCRIPT_DO_TOKEN = `(() => {
  for (const area of [window.localStorage, window.sessionStorage]) {
    for (let i = 0; i < area.length; i++) {
      const chave = area.key(i);
      if (!chave || !chave.startsWith('vault-')) continue;
      try {
        const valor = JSON.parse(area.getItem(chave) || 'null');
        if (valor && typeof valor.token === 'string' && valor.token) return valor.token;
      } catch (e) {}
    }
  }
  return '';
})()`;

async function lerTokenDaInterface(janela: BrowserWindow): Promise<string> {
  const wc = janela.webContents;
  if (!wc.getURL().startsWith(`${VAULT_URL}/`)) return '';
  return ((await wc.executeJavaScript(SCRIPT_DO_TOKEN, true).catch(() => '')) as string) ?? '';
}

/** O login da Sankhya é pelo Google: a tela abre com OIDC no lugar do Token padrão. */
const URL_DO_LOGIN = `${VAULT_URL}/ui/vault/auth?with=oidc`;
const ESPERA_DO_SELETOR_DE_METODO_MS = 5_000;
const INTERVALO_DO_SELETOR_DE_METODO_MS = 250;

/**
 * Reforço do `?with=oidc`, para o caso de a interface ignorar o parâmetro: escolhe OIDC no
 * seletor de método (o que tiver a opção `oidc`), uma vez só e sem clicar em "Sign in".
 * Se a pessoa já estiver em OIDC ou trocar depois, nada é mexido.
 */
const SCRIPT_DO_METODO_OIDC = `(() => {
  const inicio = Date.now();
  const intervalo = setInterval(() => {
    const seletor = Array.from(document.querySelectorAll('select')).find((select) =>
      select.querySelector('option[value="oidc"]'),
    );
    if (!seletor && Date.now() - inicio < ${ESPERA_DO_SELETOR_DE_METODO_MS}) return;
    clearInterval(intervalo);
    if (!seletor || seletor.value === 'oidc') return;
    seletor.value = 'oidc';
    seletor.dispatchEvent(new Event('change', { bubbles: true }));
  }, ${INTERVALO_DO_SELETOR_DE_METODO_MS});
})()`;

function escolherOidcNaTelaDeLogin(janela: BrowserWindow): void {
  const wc = janela.webContents;
  if (!wc.getURL().startsWith(`${VAULT_URL}/ui/vault/auth`)) return;
  wc.executeJavaScript(SCRIPT_DO_METODO_OIDC, true).catch(() => undefined);
}

/** O que a janela de login e o pop-up dela podem abrir: o próprio Vault e o login do Google. */
const ORIGENS_DO_LOGIN = new Set([new URL(VAULT_URL).origin, `https://${HOST_LOGIN_GOOGLE}`]);

function origemDoLogin(url: string): boolean {
  try {
    return ORIGENS_DO_LOGIN.has(new URL(url).origin);
  } catch {
    return false;
  }
}

/**
 * O Google abre num pop-up que conversa com a janela de login por `window.opener`: ele
 * precisa ser janela filha na mesma partição. O pop-up não abre outros.
 */
function permitirPopupDoLogin(
  url: string,
  janela: BrowserWindow,
): Electron.WindowOpenHandlerResponse {
  const permitido = origemDoLogin(url);
  logEvento('vault-login-popup', { alvo: origemSemQuery(url), permitido });
  if (!permitido) return { action: 'deny' };
  return {
    action: 'allow',
    overrideBrowserWindowOptions: {
      parent: janela,
      width: 520,
      height: 720,
      icon: ICONE,
      autoHideMenuBar: true,
      webPreferences: {
        partition: PARTICAO_VAULT,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    },
  };
}

async function esperarToken(janela: BrowserWindow): Promise<string> {
  const inicio = Date.now();
  // Token já recusado não volta ao Vault a cada segundo enquanto a interface o mantém.
  let ultimoRecusado = '';
  while (!janela.isDestroyed() && Date.now() - inicio < ESPERA_DO_LOGIN_MS) {
    const candidato = await lerTokenDaInterface(janela);
    if (candidato && candidato !== ultimoRecusado) {
      if (await tokenAceito(candidato)) return candidato;
      ultimoRecusado = candidato;
    }
    await pausa(INTERVALO_MS);
  }
  const cancelado = janela.isDestroyed();
  logEvento('vault-login-sem-token', { cancelado });
  throw new VaultError(
    cancelado
      ? 'o login no Vault foi cancelado'
      : 'o login no Vault não terminou a tempo — clique em "Buscar no Vault" e tente de novo',
    409,
  );
}

/** Janela visível com a interface de login do Vault; o Google e o 2FA ficam com o usuário. */
async function entrarNoVault(): Promise<string> {
  const janela = new BrowserWindow({
    width: 520,
    height: 720,
    title: 'Entrar no Vault',
    icon: ICONE,
    autoHideMenuBar: true,
    webPreferences: {
      partition: PARTICAO_VAULT,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  const popups: BrowserWindow[] = [];
  janela.webContents.setWindowOpenHandler(({ url }) => permitirPopupDoLogin(url, janela));
  janela.webContents.on('did-create-window', (popup) => {
    popups.push(popup);
    popup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });
  janela.webContents.on('will-navigate', (evento, url) => {
    if (origemDoLogin(url)) return;
    evento.preventDefault();
    logEvento('vault-login-navegacao-bloqueada', { alvo: origemSemQuery(url) });
  });
  janela.webContents.once('did-finish-load', () => escolherOidcNaTelaDeLogin(janela));
  logEvento('vault-login-aberto');
  janela.loadURL(URL_DO_LOGIN).catch(() => undefined);
  try {
    const capturado = await esperarToken(janela);
    logEvento('vault-login-concluido');
    return capturado;
  } finally {
    for (const aberta of [...popups, janela]) {
      if (!aberta.isDestroyed()) aberta.destroy();
    }
    await apagarStorageDoLogin();
  }
}

/**
 * Com a janela já fechada, a cópia do token que a interface deixou some em qualquer
 * desfecho: ele passa a existir só na memória daqui. Os cookies do Google ficam, para o
 * próximo login, nesta mesma execução, não pedir tudo de novo.
 */
async function apagarStorageDoLogin(): Promise<void> {
  try {
    await session.fromPartition(PARTICAO_VAULT).clearStorageData({
      storages: ['localstorage', 'indexdb', 'cachestorage', 'serviceworkers'],
    });
  } catch (erro) {
    logEvento('vault-limpeza-falhou', { erro: String(erro) });
  }
}

/** Token aceito pelo Vault; sem ele, ou com ele vencido, abre o login. Um login por vez. */
async function garantirLogin(): Promise<string> {
  if (token && (await tokenAceito(token))) return token;
  token = '';
  loginEmCurso ??= entrarNoVault().finally(() => (loginEmCurso = null));
  token = await loginEmCurso;
  return token;
}

/** Chaves de um LIST; mount sem permissão de listar ou vazio não tem pasta nenhuma. */
async function listarChaves(tokenUsado: string, mount: string): Promise<string[]> {
  const resposta = await chamarApi(`${caminhoDoVault(mount, 'metadata')}/?list=true`, tokenUsado);
  if (!resposta.ok) {
    logEvento('vault-listagem-recusada', { status: resposta.status });
    return [];
  }
  const corpo = (await resposta.json()) as { data?: { keys?: unknown } };
  const chaves = corpo.data?.keys;
  return Array.isArray(chaves) ? chaves.filter((chave) => typeof chave === 'string') : [];
}

interface MontagemDoVault {
  type?: string;
  options?: { version?: string } | null;
}

/**
 * As pastas de cliente de todos os KV v2 do usuário. A interface do Vault descobre os
 * mounts pelo mesmo `sys/internal/ui/mounts`, liberado para qualquer token.
 */
export async function listarPastas(): Promise<PastaDoVault[]> {
  const tokenUsado = await garantirLogin();
  const resposta = await chamarApi('sys/internal/ui/mounts', tokenUsado);
  if (!resposta.ok) {
    throw new VaultError(`o Vault não listou os secrets engines (HTTP ${resposta.status})`, 502);
  }
  const corpo = (await resposta.json()) as { data?: { secret?: Record<string, MontagemDoVault> } };
  const mounts = Object.entries(corpo.data?.secret ?? {})
    .filter(([, montagem]) => montagem.type === 'kv' && montagem.options?.version === '2')
    .map(([caminho]) => caminho.replace(/\/$/, ''));
  const porMount = await Promise.all(
    mounts.map(async (mount) =>
      (await listarChaves(tokenUsado, mount))
        .filter((chave) => chave.endsWith('/'))
        .map((chave) => ({ mount, pasta: chave.slice(0, -1) })),
    ),
  );
  return porMount.flat();
}

/** 403 com o token vencido é sessão expirada; com ele aceito, é falta de permissão. */
async function recusaDoVault(pasta: string, ambiente: AmbienteDoVault): Promise<VaultError> {
  if (await tokenAceito(token)) {
    return new VaultError(`o Vault não deu permissão para ler ${pasta}/${ambiente}`, 403);
  }
  token = '';
  return new VaultError(MENSAGEM_DE_SESSAO_EXPIRADA, 409);
}

/** Os campos do segredo, como estão no Vault. Quem os traduz para o banco é o backend. */
export async function lerSegredo(
  mount: string,
  pasta: string,
  ambiente: AmbienteDoVault,
): Promise<Record<string, unknown>> {
  if (!token) throw new VaultError(MENSAGEM_DE_SESSAO_EXPIRADA, 409);
  const resposta = await chamarApi(caminhoDoVault(mount, 'data', pasta, ambiente), token);
  if (resposta.status === 401 || resposta.status === 403)
    throw await recusaDoVault(pasta, ambiente);
  const naoExiste = new VaultError(`não existe ${pasta}/${ambiente} no Vault`, 404);
  if (resposta.status === 404) throw naoExiste;
  if (!resposta.ok) {
    throw new VaultError(
      `o Vault respondeu HTTP ${resposta.status} ao ler ${pasta}/${ambiente}`,
      502,
    );
  }
  const corpo = (await resposta.json()) as { data?: { data?: Record<string, unknown> | null } };
  // Versão apagada vem com `data` nulo: para quem preenche o formulário, é o mesmo que não existir.
  if (!corpo.data?.data) throw naoExiste;
  return corpo.data.data;
}

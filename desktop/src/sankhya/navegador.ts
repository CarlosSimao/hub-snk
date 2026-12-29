/**
 * Abertura das guias do Sankhya e captura da sessão delas para o cofre do shell.
 *
 * O shell é o navegador: as guias ERP e Experience estão abertas aqui, e ler a sessão é
 * `session.cookies` — sem CDP e sem um Chrome paralelo.
 */
import { session } from 'electron';
import { DOMINIOS_ERP, ERP_URL, EXPERIENCE_URL, HOST_SANKHYA_PASS, PARTICAO } from '../config';
import { capturarTokenExperience } from './sessions';
import { PARTICAO_AGENDA } from './janelaAgendaOculta';
import { gravarSessao, type Sistema } from './cofreCredenciais';
import { logEvento } from '../log';
import type { TabManager } from '../interface/tabs';

const URL_LOGIN: Record<Sistema, string> = {
  'sankhya-erp': ERP_URL,
  'sankhya-experience': EXPERIENCE_URL,
};

/**
 * Onde mora o que REALMENTE autentica cada sistema.
 *
 * Medido: a API do Experience responde 403 com o cookie e 200 com
 * `Authorization: Bearer <localStorage.token>`. O cookie de sessao nao serve para ela, e
 * considerar a captura bem-sucedida sem o JWT daria uma sessao que nao funciona.
 */
const USA_TOKEN: Record<Sistema, boolean> = {
  'sankhya-erp': false,
  'sankhya-experience': true,
};

export function urlDeLogin(sistema: Sistema): string {
  return URL_LOGIN[sistema];
}

export interface ResultadoCaptura {
  ok: boolean;
  cookies: number;
  token?: boolean;
  expira?: string;
  erro?: string;
}

/**
 * Le a sessao da aba e guarda no cofre do shell.
 *
 * Duas regras, e as duas evitam "capturei" mentiroso:
 *
 *  - para o Experience, a ausencia do TOKEN e' o unico teste honesto de "esta logado" —
 *    cookie anonimo existe antes do login e daria falso positivo;
 *  - para o ERP, sem cookie nenhum do dominio nao ha o que capturar.
 */
export async function capturar(
  tabs: TabManager | null,
  sistema: Sistema,
): Promise<ResultadoCaptura> {
  const particao = session.fromPartition(PARTICAO);

  const cookies = (
    await Promise.all(DOMINIOS_ERP.map((dominio) => particao.cookies.get({ domain: dominio })))
  ).flat();

  let token = '';
  let expira = '';
  if (USA_TOKEN[sistema]) {
    const sessao = await capturarTokenExperience(tabs?.aba('experience'));
    token = sessao.token;
    expira = sessao.expIso;

    if (!token) {
      return {
        ok: false,
        cookies: cookies.length,
        erro: 'a aba não está logada nesse sistema — faça o login nela e capture de novo',
      };
    }
  } else if (!cookies.length) {
    return {
      ok: false,
      cookies: 0,
      erro: 'nenhum cookie desse domínio — faça o login na aba do Sankhya antes de capturar',
    };
  }

  const cabecalho = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  gravarSessao(sistema, {
    ...(cookies.length ? { sessao: cabecalho } : {}),
    ...(token ? { token } : {}),
    ...(expira ? { expira } : {}),
  });

  logEvento('navegador-sessao-capturada', {
    sistema,
    cookies: cookies.length,
    token: Boolean(token),
  });
  return { ok: true, cookies: cookies.length, token: Boolean(token), expira };
}

/**
 * Logoff do SankhyaOm e do Experience, ao remover o Sankhya ID: apaga cookies e
 * `localStorage` dos dois sistemas e do Sankhya Pass nas partições das guias e da Agenda,
 * e leva as guias de volta à entrada. A janela oculta do Experience perde o token junto, e o
 * laço da sessão avisa o backend. A conta Google fica: é do usuário, não do HUB SNK.
 */
export async function sairDoSankhya(tabs: TabManager | null): Promise<void> {
  const raizes = [...DOMINIOS_ERP, HOST_SANKHYA_PASS];
  const origens = [new URL(ERP_URL).origin, new URL(EXPERIENCE_URL).origin];
  let apagados = 0;
  for (const particao of [PARTICAO, PARTICAO_AGENDA]) {
    const sessao = session.fromPartition(particao);
    apagados += await apagarCookies(particao, raizes);
    for (const origin of origens) {
      await sessao.clearStorageData({ origin, storages: ['localstorage', 'indexdb'] });
    }
  }
  for (const sistema of Object.keys(URL_LOGIN) as Sistema[]) {
    const view = tabs?.aba(sistema === 'sankhya-erp' ? 'erp' : 'experience');
    void view?.webContents.loadURL(urlDeLogin(sistema)).catch(() => undefined);
  }
  logEvento('sankhya-logoff', { apagados });
}

/** Apaga da partição os cookies dos domínios `raizes` e dos subdomínios deles; devolve quantos. */
async function apagarCookies(particao: string, raizes: string[]): Promise<number> {
  const cookies = session.fromPartition(particao).cookies;
  const doDominio = (dominio: string) =>
    raizes.some((raiz) => dominio === raiz || dominio.endsWith(`.${raiz}`));
  const alvos = (await cookies.get({})).filter((c) =>
    doDominio((c.domain ?? '').replace(/^\./, '')),
  );
  for (const cookie of alvos) {
    const host = (cookie.domain ?? '').replace(/^\./, '');
    await cookies.remove(`https://${host}${cookie.path ?? '/'}`, cookie.name);
  }
  return alvos.length;
}

/**
 * Para o "Renovar" do SankhyaOm: sem a sessão do Sankhya Pass (nas guias e na Agenda) e sem
 * a do SankhyaOm na partição das guias, o próximo login cria uma sessão nova no Keycloak,
 * com prazo novo. A janela da Agenda segue com a dela até cair e então pega a nova.
 */
export async function descartarSessaoDoSankhyaOm(): Promise<void> {
  const apagados =
    (await apagarCookies(PARTICAO, [HOST_SANKHYA_PASS, new URL(ERP_URL).hostname])) +
    (await apagarCookies(PARTICAO_AGENDA, [HOST_SANKHYA_PASS]));
  logEvento('sankhya-om-sessao-descartada', { apagados });
}

/** Para o "Renovar" do Experience: sem o token no `localStorage`, o Experience pede o login. */
export async function descartarTokenDoExperience(): Promise<void> {
  await session
    .fromPartition(PARTICAO)
    .clearStorageData({ origin: new URL(EXPERIENCE_URL).origin, storages: ['localstorage'] });
  logEvento('experience-token-descartado');
}

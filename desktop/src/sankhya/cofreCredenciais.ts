/**
 * Cofre do Sankhya ID (o e-mail, que vale para o SankhyaOm e para o Experience, e a senha,
 * que só o Experience usa: o SankhyaOm entra pelo Google) e das sessões capturadas de cada
 * um dos dois, cifrado com o `safeStorage` do Electron (DPAPI no Windows).
 *
 * O valor decriptado nasce e morre dentro do processo do shell, e só sai pela ponte em
 * `127.0.0.1`, protegida por token.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { app, safeStorage } from 'electron';
import { logEvento } from '../log';
import {
  identificacaoDoCofreAntigo,
  revisarContadorGravando,
  REVISAO_DO_CONTADOR_DE_LOGIN,
  type IdentificacaoGravada,
} from './migracaoDoCofre';

export const SISTEMAS = ['sankhya-erp', 'sankhya-experience'] as const;
export type Sistema = (typeof SISTEMAS)[number];

export function ehSistemaValido(valor: string): valor is Sistema {
  return (SISTEMAS as readonly string[]).includes(valor);
}

/** O que a UI pode ver: quem é o usuário e se há o que usar. Nunca o segredo. */
export interface StatusCredencial {
  usuario: string;
  definido: boolean;
  /** Recado da migração do cofre antigo; vazio na imensa maioria dos casos. */
  aviso: string;
  sessaoCapturada: boolean;
  sessaoExpiraEm: string;
}

/** O Sankhya ID sozinho, sem a sessão de nenhum sistema. */
export type StatusDoSankhyaId = Pick<StatusCredencial, 'usuario' | 'definido' | 'aviso'>;

/** O que o backend recebe para autenticar. Nunca chega ao navegador. */
export interface SegredoCredencial extends StatusCredencial {
  senha: string;
  /** Cookies serializados como cabeçalho `Cookie` — o ERP legado autentica por eles. */
  sessao: string;
  /** JWT do `localStorage` — é o que a API do Experience aceita. */
  token: string;
  expira: string;
}

/** Em disco: campos sensíveis cifrados, base64. Campo vazio fica vazio, não cifrado. */
interface SessaoGravada {
  sessao: string;
  token: string;
  expira: string;
}

/**
 * O login único fica em `id`; cada sistema guarda só a sessão dele. As entradas de antes
 * do Sankhya ID ainda trazem `usuario` e `senha`, que `ler()` migra e descarta.
 */
type CofreGravado = {
  id?: IdentificacaoGravada;
  tentativasDeLogin?: TentativasDeLogin;
  revisaoDoContador?: number;
} & Partial<Record<Sistema, SessaoGravada & { usuario?: string; senha?: string }>>;

/** Senhas que o login automático enviou desde o último login confirmado. */
interface TentativasDeLogin {
  quantidade: number;
  /** Quando a primeira delas saiu: identifica a suspensão no aviso do HUB. */
  desde: string;
}

const ARQUIVO = join(app.getPath('userData'), 'credenciais.json');

/*
 * Com a senha trocada fora do HUB SNK, as janelas ocultas e o login automático das guias
 * repetiriam a senha antiga — a cada consulta da Agenda, a cada renovação do token do
 * Experience — até o Sankhya bloquear a conta. Depois deste tanto de senhas enviadas sem
 * login confirmado, o login automático para até a senha ser regravada.
 *
 * Gravado no cofre, e não em memória: visto em produção, a atualização automática e o
 * usuário reabrindo o HUB zeravam a contagem a cada abertura, e a conta foi bloqueada.
 */
const LIMITE_DE_TENTATIVAS_DE_LOGIN = 2;

/** Vezes tomadas por quem está a ponto de enviar a senha e ainda não enviou. */
let tentativasReservadas = 0;
let ouvinteDaSuspensao: ((desde: string) => void) | null = null;
let suspensaoAvisada = '';

export const MENSAGEM_DE_LOGIN_SUSPENSO =
  `login automático suspenso: ${LIMITE_DE_TENTATIVAS_DE_LOGIN} tentativas seguidas sem ` +
  'sucesso com a senha do Experience — confira a senha no Sankhya ID e clique em Conectar';
// O roteiro da wiki (`ferramentas/captura-wiki/roteiros/sankhya-id.mjs`) repete este texto.

function tentativasGravadas(): TentativasDeLogin {
  return ler().tentativasDeLogin ?? { quantidade: 0, desde: '' };
}

/**
 * Um contador só, porque a senha é uma só: recusa em qualquer dos dois sistemas já é a
 * senha errada, e insistir no outro bloquearia a conta do mesmo jeito.
 */
export function loginAutomaticoSuspenso(): boolean {
  return tentativasGravadas().quantidade >= LIMITE_DE_TENTATIVAS_DE_LOGIN;
}

/**
 * Toma a vez de enviar a senha, ou `null` quando o limite já foi atingido. Conta também as
 * vezes tomadas e ainda não concluídas: ao abrir o HUB, as guias e as janelas ocultas
 * logam ao mesmo tempo, e conferir só antes de começar deixava todas passarem.
 *
 * Quem recebe a vez chama a função devolvida dizendo se a senha foi enviada; a tentativa é
 * gravada na hora, antes do veredito, para um HUB fechado no meio do login não a devolver.
 */
export function reservarTentativaDeLogin(): ((senhaEnviada: boolean) => void) | null {
  const emUso = tentativasGravadas().quantidade + tentativasReservadas;
  if (emUso >= LIMITE_DE_TENTATIVAS_DE_LOGIN) return null;

  tentativasReservadas += 1;
  return (senhaEnviada) => {
    tentativasReservadas -= 1;
    if (senhaEnviada) contarTentativa();
  };
}

function contarTentativa(): void {
  const cofre = ler();
  const anteriores = cofre.tentativasDeLogin;
  cofre.tentativasDeLogin = {
    quantidade: (anteriores?.quantidade ?? 0) + 1,
    desde: anteriores?.desde || new Date().toISOString(),
  };
  gravarArquivo(cofre);
}

/** Só regrava o cofre quando havia tentativa contada: login confirmado acontece toda hora. */
function zerarTentativas(): void {
  const cofre = ler();
  if (!cofre.tentativasDeLogin) return;
  delete cofre.tentativasDeLogin;
  gravarArquivo(cofre);
}

/** Chamado por quem enviou a senha, com o veredito do próprio critério de sucesso. */
export function registrarLoginAutomatico(sistema: Sistema, aceito: boolean): void {
  if (aceito) {
    zerarTentativas();
    return;
  }
  const tentativas = tentativasGravadas();
  const suspenso = loginAutomaticoSuspenso();
  logEvento('login-automatico-recusado', { sistema, tentativas: tentativas.quantidade, suspenso });
  if (suspenso) avisarSuspensao(tentativas.desde);
}

/**
 * Quem avisa o usuário de que o login automático parou. Se já estiver parado ao
 * registrar, avisa na hora: tentativa interrompida pelo fechamento do HUB não chega a um
 * veredito, e a suspensão só aparece na abertura seguinte.
 */
export function aoSuspenderLoginAutomatico(ouvinte: (desde: string) => void): void {
  ouvinteDaSuspensao = ouvinte;
  if (loginAutomaticoSuspenso()) avisarSuspensao(tentativasGravadas().desde);
}

/** Uma vez por suspensão: as janelas que falham juntas não repetem o aviso. */
function avisarSuspensao(desde: string): void {
  if (!ouvinteDaSuspensao || desde === suspensaoAvisada) return;
  suspensaoAvisada = desde;
  ouvinteDaSuspensao(desde);
}

function cifrar(valor: string): string {
  if (!valor) return '';
  return safeStorage.encryptString(valor).toString('base64');
}

function decifrar(valor: string): string {
  if (!valor) return '';
  return safeStorage.decryptString(Buffer.from(valor, 'base64'));
}

/**
 * Cofre de antes do Sankhya ID: o login do SankhyaOm (ou, sem ele, o do Experience) vira o
 * Sankhya ID, e as entradas ficam só com a sessão capturada. Grava na hora, para a
 * migração acontecer uma vez só.
 */
function migrarCofreAntigo(cofre: CofreGravado): CofreGravado {
  if (cofre.id) return cofre;
  const id = identificacaoDoCofreAntigo(cofre['sankhya-erp'], cofre['sankhya-experience']);
  if (!id) return cofre;

  const migrado: CofreGravado = { id };
  for (const sistema of SISTEMAS) {
    const antiga = cofre[sistema];
    if (!antiga) continue;
    migrado[sistema] = { sessao: antiga.sessao, token: antiga.token, expira: antiga.expira };
  }
  gravarArquivo(migrado);
  logEvento('cofre-migrado-para-sankhya-id', { comAviso: Boolean(id.aviso) });
  return migrado;
}

/** Grava só quando a revisão muda o cofre: `ler()` roda a cada consulta de credencial. */
function revisarContador(cofre: CofreGravado): CofreGravado {
  return revisarContadorGravando(
    cofre,
    (revisto) => {
      gravarArquivo(revisto);
      logEvento('cofre-contador-revisto', {
        tentativas: cofre.tentativasDeLogin?.quantidade ?? 0,
      });
    },
    (erro) => logEvento('cofre-contador-nao-gravado', { erro: String(erro) }),
  );
}

/** A revisão do contador fica fora do `try`: falhar ao gravá-la não é cofre ilegível. */
function ler(): CofreGravado {
  if (!existsSync(ARQUIVO)) return {};
  return revisarContador(lerSemRevisar());
}

function lerSemRevisar(): CofreGravado {
  try {
    return migrarCofreAntigo(JSON.parse(readFileSync(ARQUIVO, 'utf8')) as CofreGravado);
  } catch {
    // Travar o shell por causa do cofre seria pior que perder a credencial — o usuário a
    // regrava pela tela. Mas o arquivo sai do caminho em vez de ficar para ser sobrescrito
    // pela próxima gravação automática de sessão: quem precisar ainda o tem.
    const guardado = `${ARQUIVO}.ilegivel-${Date.now()}`;
    try {
      renameSync(ARQUIVO, guardado);
      logEvento('cofre-ilegivel', { guardadoEm: guardado });
    } catch (erro) {
      logEvento('cofre-ilegivel-nao-guardado', { erro: String(erro) });
    }
    return {};
  }
}

/**
 * Grava ao lado e renomeia por cima: uma queda no meio da escrita deixa o cofre
 * anterior intacto, em vez de um arquivo pela metade que apagaria as duas credenciais.
 *
 * Toda gravação sai com a revisão do contador: o que esta versão conta não é zerado de novo
 * pela revisão na leitura seguinte.
 */
function gravarArquivo(cofre: CofreGravado): void {
  mkdirSync(dirname(ARQUIVO), { recursive: true });
  const temporario = `${ARQUIVO}.tmp`;
  const revisto = { ...cofre, revisaoDoContador: REVISAO_DO_CONTADOR_DE_LOGIN };
  writeFileSync(temporario, JSON.stringify(revisto, null, 2), 'utf8');
  renameSync(temporario, ARQUIVO);
}

function statusDoId(id: IdentificacaoGravada | undefined): StatusDoSankhyaId {
  return {
    usuario: id?.usuario ?? '',
    definido: Boolean(id?.usuario),
    aviso: id?.aviso ?? '',
  };
}

function statusDe(cofre: CofreGravado, sistema: Sistema): StatusCredencial {
  const entrada = cofre[sistema];
  return {
    ...statusDoId(cofre.id),
    // O SankhyaOm entra só com o e-mail; o Experience precisa também da senha.
    definido: Boolean(cofre.id?.usuario && (sistema === 'sankhya-erp' || cofre.id.senha)),
    // Para o Experience o que vale é o token; para o ERP legado, o cookie.
    sessaoCapturada: Boolean(entrada?.token || entrada?.sessao),
    sessaoExpiraEm: entrada?.expira ?? '',
  };
}

export function status(sistema: Sistema): StatusCredencial {
  return statusDe(ler(), sistema);
}

export function statusDoSankhyaId(): StatusDoSankhyaId {
  return statusDoId(ler().id);
}

export function gravar(usuario: string, senha: string): StatusDoSankhyaId {
  const cofre = ler();
  cofre.id = {
    // Espaço em volta é quase sempre acidente de copiar e colar, e uma senha com espaço
    // invisível no fim falha a autenticação sem dar pista nenhuma.
    usuario: usuario.trim(),
    senha: cifrar(senha),
    aviso: '',
  };
  // A sessão já capturada de cada sistema sobrevive a uma troca de senha: invalidá-la aqui
  // desconectaria o hub sem motivo.
  // Senha regravada é o usuário dizendo que corrigiu: o login automático volta a tentar.
  delete cofre.tentativasDeLogin;
  gravarArquivo(cofre);
  return statusDoId(cofre.id);
}

/** Guarda a sessão capturada (cookies do ERP ou JWT do Experience), sem tocar na senha. */
export function gravarSessao(
  sistema: Sistema,
  dados: { sessao?: string; token?: string; expira?: string },
): StatusCredencial {
  const cofre = ler();
  const anterior = cofre[sistema];
  cofre[sistema] = {
    sessao: dados.sessao !== undefined ? cifrar(dados.sessao) : (anterior?.sessao ?? ''),
    token: dados.token !== undefined ? cifrar(dados.token) : (anterior?.token ?? ''),
    expira: dados.expira ?? anterior?.expira ?? '',
  };
  gravarArquivo(cofre);
  return statusDe(cofre, sistema);
}

/** Tira o Sankhya ID, as duas sessões e as tentativas contadas: sem senha, nada se renovaria. */
export function remover(): StatusDoSankhyaId {
  gravarArquivo({});
  return statusDoId(undefined);
}

/**
 * Tudo em claro. Só o backend consome, no momento do login automatizado.
 *
 * Um blob de outro usuário do Windows (perfil recriado, cofre copiado de outra máquina)
 * não volta atrás: o DPAPI é por usuário. Nesse caso é melhor devolver o status sem
 * segredo do que estourar — a tela mostra "definido" e o login falha com mensagem, em
 * vez de o shell derrubar a rota inteira.
 */
export function revelar(sistema: Sistema): SegredoCredencial {
  const cofre = ler();
  const entrada = cofre[sistema];
  const base = statusDe(cofre, sistema);
  const vazio = { senha: '', sessao: '', token: '', expira: entrada?.expira ?? '' };

  try {
    return {
      ...base,
      senha: decifrar(cofre.id?.senha ?? ''),
      sessao: decifrar(entrada?.sessao ?? ''),
      token: decifrar(entrada?.token ?? ''),
      expira: entrada?.expira ?? '',
    };
  } catch {
    logEvento('cofre-decriptacao-falhou', { sistema });
    return { ...base, ...vazio };
  }
}

/** Só a senha do Sankhya ID, para a tela mostrá-la. Vazia se não decifrar, como `revelar`. */
export function revelarSenha(): string {
  try {
    return decifrar(ler().id?.senha ?? '');
  } catch {
    logEvento('cofre-decriptacao-falhou', { sistema: 'sankhya-id' });
    return '';
  }
}

/**
 * Há criptografia REAL do sistema para gravar segredo aqui?
 *
 * No Windows a resposta do Electron basta: `isEncryptionAvailable()` só é verdadeira com
 * DPAPI de pé. No Linux ela também é verdadeira quando o Electron caiu no backend
 * `basic_text`, que cifra com uma chave FIXA e pública ("peanuts") — o arquivo fica, na
 * prática, em texto claro para quem tiver acesso ao disco. Isso é indistinguível de
 * proteção real pela API, e guardar senha de ERP assim seria pior do que recusar: quem
 * recusa avisa; quem grava não.
 *
 * O backend real vem de libsecret (gnome-keyring) ou kwallet, declarados como dependência
 * do pacote `.deb`. Sem eles, a tela mostra a recusa e diz o que instalar.
 */
export function disponivel(): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false;
  if (process.platform !== 'linux') return true;

  const backend = safeStorage.getSelectedStorageBackend();
  const real = backend !== 'basic_text' && backend !== 'unknown';
  if (!real) logEvento('cofre-sem-protecao-real', { backend });
  return real;
}

/** O que a tela mostra quando `disponivel()` é falso — muda por sistema operacional. */
export function motivoIndisponivel(): string {
  if (process.platform !== 'linux') {
    return 'criptografia do sistema indisponível neste perfil do Windows';
  }
  return (
    'sem chaveiro do sistema (libsecret/gnome-keyring ou kwallet), o Electron cifraria ' +
    'com chave fixa e pública — instale o gnome-keyring e abra o hub de novo'
  );
}

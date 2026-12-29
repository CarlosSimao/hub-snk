/**
 * Conversão do cofre de antes do Sankhya ID, que guardava um usuário e uma senha para o
 * SankhyaOm e outros para o Experience, no login único.
 *
 * Fica fora do `cofreCredenciais.ts` porque aquele módulo depende do Electron: esta
 * função é pura, e é o que os testes exercitam.
 */

/** O login único do Sankhya, como vai para o disco: a senha já cifrada. */
export interface IdentificacaoGravada {
  usuario: string;
  senha: string;
  /** Vazio, ou o que o usuário precisa saber depois de uma migração com perda. */
  aviso: string;
}

/** Uma entrada do cofre antigo; só os campos de login interessam aqui. */
export interface EntradaAntiga {
  usuario?: string;
  senha?: string;
}

export const AVISO_DE_USUARIOS_DIFERENTES =
  'O SankhyaOm e o Experience tinham usuários diferentes salvos. Ficou o do SankhyaOm; ' +
  'se o Experience não entrar sozinho, salve o Sankhya ID de novo.';

function mesmoUsuario(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Vale o login do SankhyaOm; sem ele, o do Experience. Sem senha em nenhum dos dois não há
 * o que migrar (`null`). Usuários diferentes migram com aviso: o Experience perde o dele.
 */
export function identificacaoDoCofreAntigo(
  erp: EntradaAntiga | undefined,
  experience: EntradaAntiga | undefined,
): IdentificacaoGravada | null {
  const escolhida = erp?.senha ? erp : experience?.senha ? experience : null;
  if (!escolhida) return null;

  const divergentes =
    Boolean(erp?.senha && experience?.senha) &&
    !mesmoUsuario(erp?.usuario ?? '', experience?.usuario ?? '');
  return {
    usuario: escolhida.usuario ?? '',
    senha: escolhida.senha ?? '',
    aviso: divergentes ? AVISO_DE_USUARIOS_DIFERENTES : '',
  };
}

/**
 * Revisão do contador de senhas enviadas. Na 2, a tela do código por e-mail do Experience
 * deixou de contar como senha recusada: ela só aparece depois de a senha ser aceita.
 */
export const REVISAO_DO_CONTADOR_DE_LOGIN = 2;

/** O pedaço do cofre gravado que a revisão do contador lê e escreve. */
export interface ContadorGravado {
  tentativasDeLogin?: unknown;
  revisaoDoContador?: number;
}

/**
 * Antes da revisão 2, cada login que parava no código por e-mail contava uma tentativa, e
 * duas suspendiam o login automático sem a senha estar errada. Um cofre de antes perde, uma
 * vez só, o que foi contado; um já revisto volta como está (mesma referência), e quem chama
 * só regrava quando muda.
 */
export function contadorRevisto<T extends ContadorGravado>(cofre: T): T {
  if (cofre.revisaoDoContador === REVISAO_DO_CONTADOR_DE_LOGIN) return cofre;
  const revisto = { ...cofre, revisaoDoContador: REVISAO_DO_CONTADOR_DE_LOGIN };
  delete revisto.tentativasDeLogin;
  return revisto;
}

/**
 * Revê o contador e grava o cofre revisto, só quando ele muda. A gravação que falha (o
 * antivírus segurando o arquivo) não pode passar por cofre ilegível: o cofre bom seria
 * posto de lado e o Sankhya ID, perdido. Ela só é registrada, e a revisão vale em memória
 * até a próxima gravação, que já sai revista.
 */
export function revisarContadorGravando<T extends ContadorGravado>(
  cofre: T,
  gravar: (revisto: T) => void,
  aoFalharAGravacao: (erro: unknown) => void,
): T {
  const revisto = contadorRevisto(cofre);
  if (revisto === cofre) return cofre;
  try {
    gravar(revisto);
  } catch (erro) {
    aoFalharAGravacao(erro);
  }
  return revisto;
}

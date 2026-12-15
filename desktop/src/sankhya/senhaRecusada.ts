/**
 * Memória das senhas de base já enviadas, para a senha recusada não ser enviada de novo:
 * cada reabertura da guia repetia a tentativa, e o Sankhya bloqueia o usuário.
 *
 * Só em memória, e sem a senha: fica a assinatura dela com uma chave sorteada a cada
 * abertura do aplicativo. Trocar o usuário ou a senha no cadastro muda a assinatura, e a
 * recusa deixa de valer.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { trechoTelaMostra } from './telaDeCodigo';

/** `sem-confirmacao`: foi enviada, e a tela não disse se entrou (rede, servidor fora). */
export type SituacaoDaSenha = 'sem-confirmacao' | 'recusada';

const CHAVE_DA_ASSINATURA = randomBytes(32);
const senhasEnviadas = new Map<string, { assinatura: string; situacao: SituacaoDaSenha }>();

function assinar(usuario: string, senha: string): string {
  return createHmac('sha256', CHAVE_DA_ASSINATURA)
    .update(JSON.stringify([usuario, senha]))
    .digest('hex');
}

export function registrarSenha(
  baseId: string,
  usuario: string,
  senha: string,
  situacao: SituacaoDaSenha,
): void {
  senhasEnviadas.set(baseId, { assinatura: assinar(usuario, senha), situacao });
}

export function esquecerSenha(baseId: string): void {
  senhasEnviadas.delete(baseId);
}

/** `undefined` quando esta senha nunca foi enviada, ou entrou. */
export function situacaoDaSenha(
  baseId: string,
  usuario: string,
  senha: string,
): SituacaoDaSenha | undefined {
  const enviada = senhasEnviadas.get(baseId);
  return enviada?.assinatura === assinar(usuario, senha) ? enviada.situacao : undefined;
}

/**
 * Só a mensagem que fala do usuário ou da senha errados. Sessão expirada, usuário bloqueado,
 * senha vencida e servidor fora não são recusa desta senha.
 *
 * Textos lidos no servidor do SankhyaOm 4.36: "Usuário/Senha inválido." e, no LDAP,
 * "[LDAP] Usuário / Senha inválida.".
 */
const TEXTO_DE_SENHA_RECUSADA =
  /(usu[aá]rio|senha|login|credencia(l|is))[^.!]{0,40}(inv[aá]lid|incorret)|(inv[aá]lid|incorret)[oa]s?:?\s[^.!]{0,20}(usu[aá]rio|senha)/i;

export function ehTextoDeSenhaRecusada(texto: string): boolean {
  return TEXTO_DE_SENHA_RECUSADA.test(texto);
}

/** O que a página mostra depois do envio. */
export interface LeituraDoLogin {
  carregada: boolean;
  campoDeSenha: boolean;
  codigo: boolean;
  recusa: boolean;
}

export function scriptLerLogin(): string {
  return `(() => {
    ${trechoTelaMostra('ehTelaDeCodigo')}
    ${trechoTelaMostra('mostraRecusa', TEXTO_DE_SENHA_RECUSADA, true)}
    const temCampoDeSenha = (raiz) =>
      [...raiz.querySelectorAll('input[type="password"]')].some((el) => el.getClientRects().length) ||
      [...raiz.querySelectorAll('*')].some((el) => el.shadowRoot && temCampoDeSenha(el.shadowRoot));
    return {
      carregada: document.readyState === 'complete',
      campoDeSenha: temCampoDeSenha(document),
      codigo: ehTelaDeCodigo(),
      recusa: mostraRecusa(),
    };
  })()`;
}

/**
 * Fora da tela de login, uma mensagem de senha inválida é de outra coisa (o cadastro de
 * usuários, por exemplo), e sair dela é a prova de que a senha entrou. A tela do código só
 * vem com a senha aceita. `null`: ainda não dá para saber.
 */
export function veredito(
  leitura: LeituraDoLogin,
  noMesmoEndereco: boolean,
): 'aceita' | 'recusada' | null {
  if (leitura.codigo) return 'aceita';
  if (leitura.campoDeSenha || noMesmoEndereco) return leitura.recusa ? 'recusada' : null;
  return leitura.carregada ? 'aceita' : null;
}

import type { FastifyReply } from 'fastify';
import {
  PonteDoDesktopError,
  PonteDoDesktopIndisponivelError,
  PonteDoDesktopSemRespostaError,
} from '../../sankhya/ponteDoDesktop.ts';

/**
 * Traduz as falhas da ponte com o shell desktop para a resposta da API.
 *
 * Shell fora do ar é situação NORMAL (quem roda só `npm run dev` não tem shell),
 * não defeito do HUB SNK: vira 503 com a mensagem original, que é o que a tela
 * mostra, e `shellIndisponivel` deixa a tela trocar o erro genérico por um aviso.
 * Prazo esgotado é o shell no ar e ocupado: 504 sem o aviso de fora do ar.
 */
export function responderErroDoShell(resposta: FastifyReply, erro: unknown): FastifyReply {
  if (erro instanceof PonteDoDesktopSemRespostaError) {
    return resposta.status(504).send({ mensagem: erro.message });
  }
  if (erro instanceof PonteDoDesktopIndisponivelError) {
    return resposta.status(503).send({ mensagem: erro.message, shellIndisponivel: true });
  }
  if (erro instanceof PonteDoDesktopError) {
    return resposta.status(erro.status).send({ mensagem: erro.message });
  }
  throw erro;
}

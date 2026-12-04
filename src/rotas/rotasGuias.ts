import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PonteDoDesktop } from '../sankhya/ponteDoDesktop.ts';
import { responderErroDoShell } from './comum/respostasDoShell.ts';

/** `localhost`, `127.x` ou `[::1]`: só o que roda nesta máquina vira guia por pedido de fora. */
export function ehEnderecoLocal(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      (protocol === 'http:' || protocol === 'https:') &&
      (hostname === 'localhost' || hostname === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(hostname))
    );
  } catch {
    return false;
  }
}

const esquemaDoCorpo = z.object({
  url: z
    .string({ error: 'Informe a url.' })
    .refine(ehEnderecoLocal, 'Só endereço desta máquina (localhost ou 127.x) abre em guia.'),
  titulo: z
    .string({ error: 'O título é texto.' })
    .trim()
    .max(80, 'Título com até 80 caracteres.')
    .optional(),
});

/**
 * Guia do aplicativo aberta por um programa da máquina — uma ferramenta local (como a
 * Esteira de Deploy) que sobe o próprio servidor e pede para ser mostrada aqui.
 *
 * Só endereço local: abrir um site qualquer a pedido de fora daria a qualquer processo
 * com o token uma guia do HUB SNK para enganar o usuário. A guia é a mesma de um link
 * `localhost` clicado no painel: isolada, sem login preenchido, e reabrir o mesmo
 * endereço foca a que já está aberta. `titulo` dá nome à guia (o do atalho que abriu o
 * programa, por exemplo); sem ele, `Local · <host>`.
 */
export function registrarRotasDeGuias(
  servidor: FastifyInstance,
  ponteDoDesktop: PonteDoDesktop | undefined,
): void {
  servidor.post('/api/guias/abrir', async (requisicao, resposta) => {
    const corpo = esquemaDoCorpo.safeParse(requisicao.body ?? {});
    if (!corpo.success) {
      return resposta
        .status(400)
        .send({ mensagem: corpo.error.issues[0]?.message ?? 'Dados inválidos.' });
    }
    if (!ponteDoDesktop) {
      return resposta
        .status(503)
        .send({ mensagem: 'A guia só abre no aplicativo desktop.', shellIndisponivel: true });
    }
    try {
      await ponteDoDesktop.requisitar('/guias/abrir', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: corpo.data.url, titulo: corpo.data.titulo }),
      });
      return resposta.status(204).send();
    } catch (erro) {
      return responderErroDoShell(resposta, erro);
    }
  });
}

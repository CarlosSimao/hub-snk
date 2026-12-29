import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  AMBIENTES_DO_VAULT,
  CredencialDoVaultIncompletaError,
  sugerirPasta,
  type Vault,
} from '../sankhya/vault.ts';
import { responderErroDoShell } from './comum/respostasDoShell.ts';

/** Credencial de banco do Vault da Sankhya, via shell desktop: só lê, quem grava é o formulário. */

const esquemaDaListagem = z.object({ cliente: z.string().optional().default('') });

const esquemaDaLeitura = z.object({
  mount: z.string().min(1),
  pasta: z.string().min(1),
  ambiente: z.enum(AMBIENTES_DO_VAULT),
});

export function registrarRotasDoVault(servidor: FastifyInstance, vault: Vault): void {
  /* POST porque pode abrir a janela de login do Vault no shell e esperar o usuário nela. */
  servidor.post('/api/vault/pastas', async (requisicao, resposta) => {
    const corpo = esquemaDaListagem.safeParse(requisicao.body ?? {});
    if (!corpo.success) {
      return resposta.status(400).send({ mensagem: 'Envie { cliente }.' });
    }
    try {
      const pastas = await vault.listarPastas();
      return { pastas, sugerida: sugerirPasta(corpo.data.cliente, pastas) };
    } catch (erro) {
      return responderErroDoShell(resposta, erro);
    }
  });

  servidor.post('/api/vault/banco', async (requisicao, resposta) => {
    const corpo = esquemaDaLeitura.safeParse(requisicao.body);
    if (!corpo.success) {
      return resposta.status(400).send({ mensagem: 'Escolha a pasta e o ambiente do Vault.' });
    }
    const { ambiente, ...pasta } = corpo.data;
    try {
      return await vault.lerBanco(pasta, ambiente);
    } catch (erro) {
      if (erro instanceof CredencialDoVaultIncompletaError) {
        return resposta.status(422).send({ mensagem: erro.message });
      }
      return responderErroDoShell(resposta, erro);
    }
  });
}

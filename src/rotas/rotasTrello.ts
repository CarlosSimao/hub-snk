/**
 * Publicação do kanban no Trello: a conta (Configurações > Kanban) e o liga/desliga de
 * cada kanban, no cabeçalho do quadro.
 */
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { DemandaNaoEncontradaError } from '../kanban/kanbanDosProjetos.ts';
import { ErroDoTrello } from '../kanban/trello/clienteDoTrello.ts';
import { TrelloNaoConectadoError, type ContaDoTrello } from '../kanban/trello/contaDoTrello.ts';
import {
  PublicacaoNoTrelloInvalidaError,
  type PublicacaoNoTrello,
} from '../kanban/trello/publicacaoNoTrello.ts';
import { responderErroDoShell } from './comum/respostasDoShell.ts';

const TAMANHO_MAXIMO_DO_TOKEN = 200;

export interface DependenciasDoTrello {
  conta: ContaDoTrello;
  publicacao: PublicacaoNoTrello;
  abrirNoNavegador: (endereco: string) => Promise<void>;
}

const esquemaDeParametrosDeDemanda = z.object({
  idDemanda: z.coerce
    .number({ error: 'Identificador de kanban inválido.' })
    .int('Identificador de kanban inválido.')
    .positive('Identificador de kanban inválido.'),
});

const esquemaDoToken = z.object({
  token: z
    .string({ error: 'Cole o token do Trello.' })
    .trim()
    .min(1, 'Cole o token do Trello.')
    .max(TAMANHO_MAXIMO_DO_TOKEN, 'O token do Trello é longo demais.')
    .regex(/^[A-Za-z0-9]+$/, 'O token do Trello tem só letras e números: copie de novo.'),
});

const esquemaDoLigado = z.object({
  ligado: z.boolean({ error: 'Informe { ligado: true ou false }.' }),
});

function responderErro(resposta: FastifyReply, erro: unknown): FastifyReply {
  if (erro instanceof z.ZodError) {
    return resposta.status(400).send({ mensagem: erro.issues[0]?.message ?? 'Dados inválidos.' });
  }
  if (erro instanceof DemandaNaoEncontradaError) {
    return resposta.status(404).send({ mensagem: 'Kanban não encontrado.' });
  }
  if (erro instanceof TrelloNaoConectadoError || erro instanceof PublicacaoNoTrelloInvalidaError) {
    return resposta.status(409).send({ mensagem: erro.message });
  }
  if (erro instanceof ErroDoTrello) {
    return resposta.status(502).send({ mensagem: erro.message });
  }
  // Sem o aplicativo desktop não há cofre onde guardar o token.
  return responderErroDoShell(resposta, erro);
}

export function registrarRotasDoTrello(
  servidor: FastifyInstance,
  { conta, publicacao, abrirNoNavegador }: DependenciasDoTrello,
): void {
  servidor.get('/api/trello', async (_requisicao, resposta) => {
    try {
      return await conta.situacao();
    } catch (erro) {
      return responderErro(resposta, erro);
    }
  });

  /* Abre a autorização no navegador padrão; o Trello mostra o token para o usuário colar. */
  servidor.post('/api/trello/autorizar', async (_requisicao, resposta) => {
    try {
      const url = conta.urlDeAutorizacao();
      await abrirNoNavegador(url);
      return { url };
    } catch (erro) {
      return responderErro(resposta, erro);
    }
  });

  servidor.put('/api/trello', async (requisicao, resposta) => {
    try {
      const { token } = esquemaDoToken.parse(requisicao.body);
      return await conta.conectar(token);
    } catch (erro) {
      return responderErro(resposta, erro);
    }
  });

  servidor.delete('/api/trello', async (_requisicao, resposta) => {
    try {
      return await conta.desconectar();
    } catch (erro) {
      return responderErro(resposta, erro);
    }
  });

  servidor.get('/api/kanban/demandas/:idDemanda/trello', async (requisicao, resposta) => {
    try {
      const { idDemanda } = esquemaDeParametrosDeDemanda.parse(requisicao.params);
      return publicacao.situacao(idDemanda);
    } catch (erro) {
      return responderErro(resposta, erro);
    }
  });

  /* Ligar já publica: a resposta traz o board criado ou o erro do Trello na situação. */
  servidor.put('/api/kanban/demandas/:idDemanda/trello', async (requisicao, resposta) => {
    try {
      const { idDemanda } = esquemaDeParametrosDeDemanda.parse(requisicao.params);
      const { ligado } = esquemaDoLigado.parse(requisicao.body);
      if (!ligado) {
        return publicacao.desligar(idDemanda);
      }
      if (!(await conta.situacao()).conectado) {
        throw new TrelloNaoConectadoError();
      }
      return await publicacao.ligar(idDemanda);
    } catch (erro) {
      return responderErro(resposta, erro);
    }
  });

  servidor.post('/api/kanban/demandas/:idDemanda/trello/publicar', async (requisicao, resposta) => {
    try {
      const { idDemanda } = esquemaDeParametrosDeDemanda.parse(requisicao.params);
      return await publicacao.publicarAgora(idDemanda);
    } catch (erro) {
      return responderErro(resposta, erro);
    }
  });
}

import { Readable } from 'node:stream';
import type { ReadableStream as ReadableStreamWeb } from 'node:stream/web';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { RepositorioClientes } from '../repositorio/repositorioClientes.ts';
import type { RepositorioConfiguracao } from '../repositorio/repositorioConfiguracao.ts';
import type { RepositorioEventosSemCobranca } from '../repositorio/repositorioEventosSemCobranca.ts';
import { AgendaRecursos } from '../sankhya/agenda.ts';
import { PayloadInvalidoError } from '../sankhya/agendaParser.ts';
import {
  descartarCacheDeFaps,
  importarAgendaDoPeriodo,
  fapsDoParceiroNoErp,
  lerCodusuConfigurado,
  RespostaDoSankhyaInvalidaError,
  situacaoDoDiaDoParceiro,
} from '../sankhya/consultasDaAgenda.ts';
import type { Credenciais } from '../sankhya/credenciais.ts';
import { SessaoExpiradaError, type Experience, type OsLancada } from '../sankhya/experience.ts';
import { TIPOS_DE_OS, validarHorariosDaOs } from '../sankhya/lancamentoDeOs.ts';
import { PayloadDeNegociacoesInvalidoError } from '../sankhya/negociacoes.ts';
import type { ResultadoDoContato } from '../sankhya/contatoDoSolicitante.ts';
import { MOTIVOS_OCORRENCIA, validarNovaOcorrencia } from '../sankhya/ocorrencias.ts';
import {
  idsCitadosNaAgenda,
  SolicitacaoNaoEncontradaError,
  SolicitacoesDeServico,
  type SolicitanteDaDs,
} from '../sankhya/solicitacaoServicos.ts';
import { MODOS_DE_COBRANCA, type EventoAgenda, type GestorDoSolicitante } from '../tipos.ts';
import { responderErroDoShell } from './comum/respostasDoShell.ts';

const esquemaDeAnexo = z.discriminatedUnion('origem', [
  z.object({ origem: z.literal('formulario'), nome: z.string().min(1) }),
  z.object({
    origem: z.literal('sistema'),
    nome: z.string().min(1),
    nuAttach: z.string().regex(/^\d+$/),
    chave: z.string().min(1),
  }),
]);

/** Os IDs de DS citados no texto livre de cada evento, para a tela não repetir a regra. */
function comSolicitacoes<T extends EventoAgenda>(eventos: T[]): (T & { solicitacoes: number[] })[] {
  return eventos.map((evento) => ({
    ...evento,
    solicitacoes: idsCitadosNaAgenda(`${evento.descrabrev}\n${evento.descrlonga}`),
  }));
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const esquemaDeConsulta = z.object({
  de: z.string().regex(ISO, 'Informe "de" no formato YYYY-MM-DD.'),
  ate: z.string().regex(ISO, 'Informe "ate" no formato YYYY-MM-DD.'),
});

/* `nuevento` ou `codparc-inicio`: o teto só barra lixo mandado direto na API. */
const TAMANHO_MAXIMO_DA_IDENTIFICACAO_DO_EVENTO = 60;
/* `cobrar` apaga a decisão: o evento volta a ser cobrado normalmente. */
const MODO_COBRAR_NORMALMENTE = 'cobrar';
const esquemaDeDecisaoDeCobranca = z
  .object({
    identificacao: z
      .string({ error: 'Informe a identificação do evento.' })
      .trim()
      .min(1, 'Informe a identificação do evento.')
      .max(TAMANHO_MAXIMO_DA_IDENTIFICACAO_DO_EVENTO, 'Identificação de evento inválida.'),
    modo: z.enum([MODO_COBRAR_NORMALMENTE, ...MODOS_DE_COBRANCA], {
      error: 'Modo de cobrança inválido.',
    }),
    gestorConfirmadoId: z.string().trim().min(1).optional(),
  })
  .refine((decisao) => decisao.modo !== 'com-gestor' || decisao.gestorConfirmadoId, {
    error: 'Confirme o gestor que vai em cópia.',
    path: ['gestorConfirmadoId'],
  });

/** O que as rotas da cobrança usam: as decisões gravadas e o gestor do solicitante. */
export interface DependenciasDaCobranca {
  decisoes: RepositorioEventosSemCobranca;
  gestorDoSolicitante(codigoDaDs: number): Promise<GestorDoSolicitante>;
}

/** Fora do padrão HTTP, mas o usual (nginx) para "o cliente desistiu antes da resposta". */
const STATUS_CLIENTE_DESISTIU = 499;

const HORA = /^\d{2}:\d{2}$/;
const esquemaDeLancamentoDeOs = z.object({
  codparc: z.number().int().positive(),
  dia: z.string().regex(ISO, 'Informe o dia no formato YYYY-MM-DD.'),
  horaInicio: z.string().regex(HORA, 'Informe a hora inicial no formato HH:MM.'),
  horaFim: z.string().regex(HORA, 'Informe a hora final no formato HH:MM.'),
  intervalo: z.string().regex(HORA, 'Informe o intervalo no formato HH:MM.'),
  tarefasRealizadas: z.string().trim().min(1, 'Descreva as tarefas realizadas.'),
  tipo: z.enum(TIPOS_DE_OS),
  enviarParaAceite: z.boolean(),
});

/** O aviso para a tela; vazio quando o aceite foi enviado. Nunca lança: a OS já existe. */
async function enviarParaAceite(experience: Experience, os: OsLancada): Promise<string> {
  if (!os.aceitePermitido) {
    return 'O Experience pede o aprovador antes do aceite: envie pela aba Aceite de OS de lá.';
  }
  try {
    await experience.enviarParaAceite(os);
    return '';
  } catch (erro) {
    return `A OS foi lançada, mas o aceite não foi enviado: ${(erro as Error).message}`;
  }
}

/** Erros das consultas ao Sankhya que viram resposta HTTP; o resto segue para o Fastify. */
function responderErroDaConsulta(resposta: FastifyReply, erro: unknown): FastifyReply {
  if (erro instanceof RespostaDoSankhyaInvalidaError) {
    return resposta.status(502).send({ mensagem: erro.message });
  }
  if (erro instanceof PayloadInvalidoError || erro instanceof PayloadDeNegociacoesInvalidoError) {
    return resposta.status(400).send({ mensagem: erro.message });
  }
  if (erro instanceof SessaoExpiradaError) {
    return resposta.status(409).send({
      mensagem: erro.message,
      sessaoExpirada: true,
      configuracaoPendente: 'sessao-experience',
    });
  }
  return responderErroDoShell(resposta, erro);
}

/**
 * Rotas da Agenda de Recursos do Sankhya ERP: snapshot em SQLite, alimentado
 * pela consulta automática na janela oculta autenticada do shell desktop.
 */
export function registrarRotasDeAgenda(
  servidor: FastifyInstance,
  agenda: AgendaRecursos,
  repositorio: RepositorioClientes,
  configuracao: RepositorioConfiguracao,
  credenciais: Credenciais,
  experience: Experience,
  cadastrarSolicitante: (solicitante: SolicitanteDaDs | null) => Promise<ResultadoDoContato>,
  cobranca: DependenciasDaCobranca,
): void {
  servidor.get('/api/agenda/estado', async () => agenda.estado());

  /** O que o usuário decidiu para a cobrança de cada evento do alerta da agenda. */
  servidor.get('/api/agenda/cobranca', async () => ({
    decisoes: Object.fromEntries(await cobranca.decisoes.listar()),
  }));

  servidor.put('/api/agenda/cobranca', async (requisicao, resposta) => {
    const validacao = esquemaDeDecisaoDeCobranca.safeParse(requisicao.body);
    if (!validacao.success) {
      return resposta.status(400).send({ mensagem: validacao.error.issues[0]?.message });
    }
    const { identificacao, modo, gestorConfirmadoId } = validacao.data;
    const decisao =
      modo === MODO_COBRAR_NORMALMENTE
        ? null
        : { modo, gestorConfirmadoId: modo === 'com-gestor' ? (gestorConfirmadoId ?? null) : null };
    await cobranca.decisoes.definir(identificacao, decisao);
    return resposta.status(204).send();
  });

  /** Eventos do snapshot num período, sem recorte por cliente — a visão geral da aba Agenda. */
  servidor.get<{ Querystring: { de?: string; ate?: string } }>(
    '/api/agenda/eventos',
    async (requisicao, resposta) => {
      const { de, ate } = requisicao.query;
      if (!de || !ate || !ISO.test(de) || !ISO.test(ate)) {
        return resposta
          .status(400)
          .send({ mensagem: 'Informe ?de= e ?ate= no formato YYYY-MM-DD.' });
      }
      return { eventos: comSolicitacoes(agenda.eventos(`${de} 00:00:00`, `${ate} 23:59:59`)) };
    },
  );

  const solicitacoes = new SolicitacoesDeServico(credenciais);

  /** Solicitação de Serviços (DS) citada num evento — ver `src/sankhya/solicitacaoServicos.ts`. */
  servidor.get<{ Params: { codigo: string }; Querystring: { atualizar?: string } }>(
    '/api/agenda/solicitacoes/:codigo',
    async (requisicao, resposta) => {
      const codigo = Number(requisicao.params.codigo);
      if (!Number.isInteger(codigo) || codigo <= 0) {
        return resposta.status(400).send({ mensagem: 'Código da DS inválido.' });
      }
      try {
        return await solicitacoes.consultar(codigo, requisicao.query.atualizar === '1');
      } catch (erro) {
        if (erro instanceof SolicitacaoNaoEncontradaError) {
          return resposta.status(404).send({ mensagem: erro.message });
        }
        return responderErroDaConsulta(resposta, erro);
      }
    },
  );

  /**
   * O solicitante da DS principal do evento vira contato do HUB — ver
   * `src/sankhya/contatoDoSolicitante.ts`. Usa a DS já consultada (cache), sem ir ao Sankhya.
   */
  servidor.post<{ Params: { codigo: string } }>(
    '/api/agenda/solicitacoes/:codigo/contato-do-solicitante',
    async (requisicao, resposta) => {
      const codigo = Number(requisicao.params.codigo);
      if (!Number.isInteger(codigo) || codigo <= 0) {
        return resposta.status(400).send({ mensagem: 'Código da DS inválido.' });
      }
      try {
        const ds = await solicitacoes.consultar(codigo);
        return await cadastrarSolicitante(ds.solicitante);
      } catch (erro) {
        if (erro instanceof SolicitacaoNaoEncontradaError) {
          return resposta.status(404).send({ mensagem: erro.message });
        }
        return responderErroDaConsulta(resposta, erro);
      }
    },
  );

  /** O solicitante da DS e o gestor dele, para confirmar a cópia da cobrança ao gestor. */
  servidor.get<{ Params: { codigo: string } }>(
    '/api/agenda/solicitacoes/:codigo/gestor',
    async (requisicao, resposta) => {
      const codigo = Number(requisicao.params.codigo);
      if (!Number.isInteger(codigo) || codigo <= 0) {
        return resposta.status(400).send({ mensagem: 'Código da DS inválido.' });
      }
      try {
        return await cobranca.gestorDoSolicitante(codigo);
      } catch (erro) {
        if (erro instanceof SolicitacaoNaoEncontradaError) {
          return resposta.status(404).send({ mensagem: erro.message });
        }
        return responderErroDaConsulta(resposta, erro);
      }
    },
  );

  /** O arquivo do anexo: a janela de prévia abre este endereço direto. */
  servidor.get<{ Params: { codigo: string }; Querystring: Record<string, string | undefined> }>(
    '/api/agenda/solicitacoes/:codigo/anexo',
    async (requisicao, resposta) => {
      const codigo = Number(requisicao.params.codigo);
      const pedido = esquemaDeAnexo.safeParse(requisicao.query);
      if (!Number.isInteger(codigo) || codigo <= 0 || !pedido.success) {
        return resposta.status(400).send({ mensagem: 'Anexo inválido.' });
      }
      const { nome, ...resto } = pedido.data;
      try {
        const arquivo = await solicitacoes.baixarAnexo({ codigo, nomeArquivo: nome, ...resto });
        if (arquivo.tamanho !== null) resposta.header('content-length', arquivo.tamanho);
        // `filename*` em UTF-8 (o nome tem acento e espaço): é o título e o nome do
        // download no leitor de PDF da janela de prévia.
        return resposta
          .header('content-type', arquivo.tipo)
          .header('content-disposition', `inline; filename*=UTF-8''${encodeURIComponent(nome)}`)
          .send(Readable.fromWeb(arquivo.conteudo as ReadableStreamWeb<Uint8Array>));
      } catch (erro) {
        return responderErroDaConsulta(resposta, erro);
      }
    },
  );

  /**
   * Consulta automática: a janela oculta do shell busca a Agenda de Recursos de dentro do
   * Sankhya já autenticado (sem colar nada na mão) e o resultado é importado no snapshot,
   * mês a mês. Sempre recortada pelo `CODUSU` configurado — só a agenda do próprio usuário
   * entra, mesmo que o Sankhya devolva outros executantes.
   */
  servidor.post('/api/agenda/consultar', async (requisicao, resposta) => {
    const dados = esquemaDeConsulta.safeParse(requisicao.body);
    if (!dados.success) {
      const primeiraMensagem = dados.error.issues[0]?.message ?? 'Dados inválidos.';
      return resposta.status(400).send({ mensagem: primeiraMensagem });
    }

    const codusuAlvo = lerCodusuConfigurado(await configuracao.ler());
    if (codusuAlvo === null) {
      return resposta.status(400).send({
        mensagem:
          'Informe o "Meu código de usuário SankhyaOm" em Sankhya ID para consultar a agenda.',
        cadastroIncompleto: true,
        configuracaoPendente: 'codusu',
      });
    }

    // A janela oculta reloga sozinha quando a sessão cai, então aqui não há mais o
    // relogin por texto de erro que existia no fluxo da aba visível.
    try {
      // Sem o login salvo, a janela oculta não entra no ERP e o erro chegaria genérico.
      if (!(await credenciais.status('sankhya-erp')).definido) {
        return resposta.status(400).send({
          mensagem: 'Conecte o SankhyaOm em Configurações › Sankhya para consultar a agenda.',
          configuracaoPendente: 'login-erp',
        });
      }
      return await importarAgendaDoPeriodo({
        agenda,
        credenciais,
        periodo: dados.data,
        codusuAlvo,
      });
    } catch (erro) {
      return responderErroDaConsulta(resposta, erro);
    }
  });

  /**
   * Ocorrência de agenda (férias, folga, atestado...) lançada direto no ERP, pela janela
   * oculta do shell — ver `src/sankhya/ocorrencias.ts`. Nenhuma rota aceita usuário: vale
   * o da sessão, e ela tem que ser do `CODUSU` configurado quando há um.
   */
  servidor.get('/api/agenda/ocorrencias/motivos', async () => ({ motivos: MOTIVOS_OCORRENCIA }));

  servidor.get('/api/agenda/ocorrencias/usuario', async (_requisicao, resposta) => {
    try {
      const usuario = await credenciais.usuarioDaOcorrencia();
      return { ...usuario, codusuConfigurado: lerCodusuConfigurado(await configuracao.ler()) };
    } catch (erro) {
      return responderErroDoShell(resposta, erro);
    }
  });

  servidor.post('/api/agenda/ocorrencias', async (requisicao, resposta) => {
    const validada = validarNovaOcorrencia(requisicao.body as Record<string, unknown> | undefined);
    if (!validada.ok) return resposta.status(400).send({ mensagem: validada.erro });
    try {
      const codusuEsperado = lerCodusuConfigurado(await configuracao.ler());
      const { mensagem } = await credenciais.criarOcorrencia(validada.ocorrencia, codusuEsperado);
      requisicao.log.info({ motivo: validada.ocorrencia.motivo }, 'ocorrência criada no ERP');
      return { mensagem: mensagem || 'Ocorrência criada.' };
    } catch (erro) {
      return responderErroDoShell(resposta, erro);
    }
  });

  /**
   * Estado de um dia específico no Sankhya Experience pra este parceiro: sem
   * tarefa, tarefa aberta, ou já com OS lançada (com o número). Descobre os
   * FAPs dele (negociações do ERP com `tipo: "2"`) e testa nesse dia em cada
   * um — é sempre pro usuário logado, sem seleção de pessoa.
   *
   * A tela fecha a requisição quando o usuário troca de dia; a consulta do Experience é
   * cancelada junto, para não ocupar a fila de quem está na tela.
   */
  servidor.get<{ Querystring: { codparc?: string; dia?: string } }>(
    '/api/agenda/situacao-do-dia',
    async (requisicao, resposta) => {
      const codparc = Number(requisicao.query.codparc);
      if (!Number.isInteger(codparc) || codparc <= 0) {
        return resposta.status(400).send({ mensagem: 'Informe ?codparc=<número>.' });
      }
      const dia = requisicao.query.dia ?? '';
      if (!ISO.test(dia)) {
        return resposta.status(400).send({ mensagem: 'Informe ?dia= no formato YYYY-MM-DD.' });
      }

      const cancelamento = new AbortController();
      resposta.raw.on('close', () => {
        if (!resposta.raw.writableFinished) cancelamento.abort();
      });

      try {
        return await situacaoDoDiaDoParceiro({
          credenciais,
          experience,
          codparc,
          dia,
          sinal: cancelamento.signal,
          registrador: requisicao.log,
        });
      } catch (erro) {
        if (cancelamento.signal.aborted) {
          return resposta.status(STATUS_CLIENTE_DESISTIU).send({ mensagem: 'Consulta cancelada.' });
        }
        return responderErroDaConsulta(resposta, erro);
      }
    },
  );

  /**
   * Esquece os cadastros guardados (FAPs do parceiro, implantações, `person_id`) — os
   * botões de atualizar da agenda chamam antes de recarregar, para trazer tudo novo.
   */
  servidor.post('/api/agenda/situacao/descartar-cache', async (_requisicao, resposta) => {
    descartarCacheDeFaps();
    experience.descartarCache();
    return resposta.status(204).send();
  });

  /*
   * Uma gravação por vez: o duplo clique, ou a mesma OS lançada de duas telas, viraria
   * duas OS no Experience.
   */
  let lancandoOs = false;

  /**
   * Lança a OS do dia sobre a tarefa aberta do parceiro no Experience e, se pedido, envia
   * para o aceite do cliente. Falha no aceite não desfaz a OS: volta como aviso, para a
   * tela não oferecer lançar de novo.
   */
  servidor.post('/api/agenda/lancar-os', async (requisicao, resposta) => {
    const dados = esquemaDeLancamentoDeOs.safeParse(requisicao.body);
    if (!dados.success) {
      return resposta
        .status(400)
        .send({ mensagem: dados.error.issues[0]?.message ?? 'Dados inválidos.' });
    }
    const { codparc, dia, horaInicio, horaFim, intervalo, tarefasRealizadas, tipo } = dados.data;
    const horarios = { horaInicio, horaFim, intervalo };
    const horarioInvalido = validarHorariosDaOs(horarios);
    if (horarioInvalido) {
      return resposta.status(400).send({ mensagem: horarioInvalido });
    }
    if (lancandoOs) {
      return resposta.status(409).send({ mensagem: 'Já há uma OS sendo lançada. Aguarde.' });
    }

    lancandoOs = true;
    try {
      const fapIds = await fapsDoParceiroNoErp(credenciais, codparc);
      const os = await experience.lancarOs({ fapIds, dia, horarios, tarefasRealizadas, tipo });
      requisicao.log.info({ numeroOs: os.numeroOs, dia }, 'OS lançada no Experience');
      const avisoDoAceite = dados.data.enviarParaAceite
        ? await enviarParaAceite(experience, os)
        : '';
      return { numeroOs: os.numeroOs, avisoDoAceite };
    } catch (erro) {
      return responderErroDaConsulta(resposta, erro);
    } finally {
      lancandoOs = false;
    }
  });

  /**
   * Eventos do snapshot num período, recortados pelos parceiros deste cliente —
   * casados pelo NOME (o do cadastro e os "Nomes Completos"), o mesmo critério da
   * aba OS. É o que alimenta a aba Agenda dentro do cadastro do cliente; não há
   * vínculo por CODPARC a amarrar à mão.
   */
  servidor.get<{ Params: { id: string }; Querystring: { de?: string; ate?: string } }>(
    '/api/clientes/:id/agenda-eventos',
    async (requisicao, resposta) => {
      const cliente = await repositorio.buscarPorId(requisicao.params.id);
      if (!cliente) {
        return resposta.status(404).send({ mensagem: 'Cliente não encontrado.' });
      }

      const { de, ate } = requisicao.query;
      if (!de || !ate || !ISO.test(de) || !ISO.test(ate)) {
        return resposta
          .status(400)
          .send({ mensagem: 'Informe ?de= e ?ate= no formato YYYY-MM-DD.' });
      }

      const codparcs = agenda.codparcsPorNomes([cliente.nome, ...cliente.nomesCompletos]);
      if (codparcs.length === 0) {
        return { eventos: [], semParceiroCasado: true };
      }

      return {
        eventos: comSolicitacoes(agenda.eventos(`${de} 00:00:00`, `${ate} 23:59:59`, codparcs)),
      };
    },
  );
}

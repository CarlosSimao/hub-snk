import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { RepositorioConfiguracao } from '../repositorio/repositorioConfiguracao.ts';
import {
  BaseLocalNaoEncontradaError,
  BancoLocalNaoEncontradoError,
  type RepositorioLocal,
} from '../repositorio/repositorioLocal.ts';
import {
  iniciarWildfly,
  pararWildfly,
  consultarPaginaInicial,
  reiniciarWildfly,
  WildflyComandoFalhouError,
  WildflyIndisponivelError,
  WildflySemPermissaoDeExecucaoError,
  wildflyEstaRodando,
} from '../sistema/bases/wildfly.ts';
import {
  bancoEstaAcessivel,
  containerEstaRodando,
  DockerAusenteError,
  DockerComandoFalhouError,
  DockerDesktopIndisponivelError,
  dockerEstaInstalado,
  garantirDaemonAtivo,
  iniciarContainer,
  lerLogDoContainer,
  objetoDockerExiste,
  pararContainer,
  reiniciarContainer,
  removerContainerEVolumes,
  seguirLogDoContainer,
} from '../sistema/bases/docker.ts';
import {
  CriacoesEmContainer,
  escolherPortaLivre,
  executarPlano,
  gerarSenhaDoSys,
  montarPlanoDeCriacao,
  PORTAS_PADRAO,
  type EventoDaCriacao,
  type PedidoDeCriacao,
} from '../sistema/bases/criacaoEmContainer.ts';
import type { DadosDeNotificacao } from '../notificacoes/centralDeNotificacoes.ts';
import {
  limparHistorico,
  obterHistorico,
  registrarAmostra,
} from '../sistema/bases/historicoDeSituacaoDoBanco.ts';
import {
  limparHistoricoDaBase,
  obterHistoricoDaBase,
  registrarAmostraDaBase,
} from '../sistema/bases/historicoDeSituacaoDaBase.ts';
import {
  caminhoDoLogDaBase,
  lerDesdePosicao,
  lerFinalDoLog,
  lerNovoTrechoDoLog,
} from '../sistema/bases/logDaBase.ts';
import {
  estadoDoArquivoMcp,
  gravarConfiguracaoMcp,
  lerConfiguracaoMcp,
} from '../sistema/arquivoMcp.ts';
import { PastaNaoEncontradaError } from '../sistema/pasta.ts';
import { esquemaDeConfiguracaoMcp } from './comum/esquemaDeConfiguracaoMcp.ts';
import { requisicaoVeioDoShell } from './seguranca/autenticacaoDoShell.ts';
import { createReadStream, existsSync } from 'node:fs';
import { SGBDS, type BancoLocal, type BaseLocal } from '../tipos.ts';

const TAMANHO_MAXIMO_DO_NOME = 120;
const TAMANHO_MAXIMO_DO_CAMINHO = 400;
const TAMANHO_MAXIMO_DO_CONTAINER = 200;
const TAMANHO_MAXIMO_DO_HOST = 200;
const TAMANHO_MAXIMO_DO_SERVICO = 200;
const TAMANHO_MAXIMO_DO_USUARIO = 120;
const TAMANHO_MAXIMO_DA_SENHA = 200;
const PORTA_MINIMA = 1;
const PORTA_MAXIMA = 65535;
const MILISSEGUNDOS_POR_SEGUNDO = 1000;
const INTERVALO_DE_POLL_DO_LOG_MS = 1000;
const CARACTERES_DE_ACENTO = /[\u0300-\u036f]/g;
const CARACTERES_FORA_DO_NOME_DE_ARQUIVO = /[^a-zA-Z0-9._-]+/g;
const HIFENS_REPETIDOS = /-{2,}/g;
const HIFENS_NAS_PONTAS = /^-|-$/g;
/** Vira prefixo de container, volume e rede: minúsculas para valer nos três. */
const NOME_DE_CONTAINER = /^[a-z0-9][a-z0-9_.-]*$/;
const TAMANHO_MAXIMO_DO_NOME_DE_CONTAINER = 40;
const ENDERECO_DO_DOCKER_DESKTOP = 'https://www.docker.com/products/docker-desktop/';
const ENDERECO_DA_ISSUE_DO_MAC = 'https://github.com/CarlosSimao/hub-snk/issues';

/** Edição de base em container: só o nome muda, a porta é a publicada no `docker run`. */
const esquemaDeDadosDeBaseLocal = z.object({
  nome: z
    .string({ error: 'Informe o nome da base.' })
    .trim()
    .min(1, 'Informe o nome da base.')
    .max(TAMANHO_MAXIMO_DO_NOME, `O nome deve ter no máximo ${TAMANHO_MAXIMO_DO_NOME} caracteres.`),
  // Login opcional do SankhyaOm, para a guia da base entrar sozinha.
  usuario: z
    .string()
    .trim()
    .max(
      TAMANHO_MAXIMO_DO_USUARIO,
      `O usuário deve ter no máximo ${TAMANHO_MAXIMO_DO_USUARIO} caracteres.`,
    )
    .optional(),
  senha: z
    .string()
    .max(
      TAMANHO_MAXIMO_DA_SENHA,
      `A senha deve ter no máximo ${TAMANHO_MAXIMO_DA_SENHA} caracteres.`,
    )
    .optional(),
  porta: z.coerce
    .number({ error: 'A porta deve ser um número.' })
    .int('A porta deve ser um número inteiro.')
    .min(PORTA_MINIMA, `A porta deve estar entre ${PORTA_MINIMA} e ${PORTA_MAXIMA}.`)
    .max(PORTA_MAXIMA, `A porta deve estar entre ${PORTA_MINIMA} e ${PORTA_MAXIMA}.`),
});

const esquemaDeDadosDeBaseLocalNaMaquina = esquemaDeDadosDeBaseLocal.extend({
  caminhoWildfly: z
    .string({ error: 'Informe o caminho do WildFly.' })
    .trim()
    .min(1, 'Informe o caminho do WildFly.')
    .max(
      TAMANHO_MAXIMO_DO_CAMINHO,
      `O caminho deve ter no máximo ${TAMANHO_MAXIMO_DO_CAMINHO} caracteres.`,
    ),
});

const esquemaDeDadosDeBancoLocal = z.object({
  sgbd: z.enum(SGBDS, { error: 'Banco de dados inválido.' }).default('oracle'),
  container: z
    .string({ error: 'Informe o container.' })
    .trim()
    .min(1, 'Informe o container.')
    .max(
      TAMANHO_MAXIMO_DO_CONTAINER,
      `O container deve ter no máximo ${TAMANHO_MAXIMO_DO_CONTAINER} caracteres.`,
    ),
  host: z
    .string({ error: 'Informe o host do banco.' })
    .trim()
    .min(1, 'Informe o host do banco.')
    .max(TAMANHO_MAXIMO_DO_HOST, `O host deve ter no máximo ${TAMANHO_MAXIMO_DO_HOST} caracteres.`),
  porta: z.coerce
    .number({ error: 'A porta deve ser um número.' })
    .int('A porta deve ser um número inteiro.')
    .min(PORTA_MINIMA, `A porta deve estar entre ${PORTA_MINIMA} e ${PORTA_MAXIMA}.`)
    .max(PORTA_MAXIMA, `A porta deve estar entre ${PORTA_MINIMA} e ${PORTA_MAXIMA}.`),
  nomeDoServico: z
    .string({ error: 'Informe o service name.' })
    .trim()
    .min(1, 'Informe o service name.')
    .max(
      TAMANHO_MAXIMO_DO_SERVICO,
      `O service name deve ter no máximo ${TAMANHO_MAXIMO_DO_SERVICO} caracteres.`,
    ),
  usuario: z
    .string({ error: 'Informe o usuário do banco.' })
    .trim()
    .min(1, 'Informe o usuário do banco.')
    .max(
      TAMANHO_MAXIMO_DO_USUARIO,
      `O usuário deve ter no máximo ${TAMANHO_MAXIMO_DO_USUARIO} caracteres.`,
    ),
  senha: z
    .string({ error: 'Informe a senha do banco.' })
    .min(1, 'Informe a senha do banco.')
    .max(
      TAMANHO_MAXIMO_DA_SENHA,
      `A senha deve ter no máximo ${TAMANHO_MAXIMO_DA_SENHA} caracteres.`,
    ),
});

const esquemaDeParametros = z.object({
  id: z.string().uuid('Identificador inválido.'),
});

const esquemaDePorta = z.coerce
  .number({ error: 'A porta deve ser um número.' })
  .int('A porta deve ser um número inteiro.')
  .min(PORTA_MINIMA, `A porta deve estar entre ${PORTA_MINIMA} e ${PORTA_MAXIMA}.`)
  .max(PORTA_MAXIMA, `A porta deve estar entre ${PORTA_MINIMA} e ${PORTA_MAXIMA}.`);

/** Porta ausente: o servidor escolhe a primeira livre a partir da padrão. */
const esquemaDeCriacaoEmContainer = z
  .object({
    nome: z
      .string({ error: 'Informe o nome.' })
      .trim()
      .toLowerCase()
      .min(1, 'Informe o nome.')
      .max(
        TAMANHO_MAXIMO_DO_NOME_DE_CONTAINER,
        `O nome deve ter no máximo ${TAMANHO_MAXIMO_DO_NOME_DE_CONTAINER} caracteres.`,
      )
      .regex(NOME_DE_CONTAINER, 'Use só letras, números, ponto, hífen e sublinhado no nome.'),
    banco: z
      .object({
        sgbd: z.enum(SGBDS, { error: 'Banco de dados inválido.' }),
        porta: esquemaDePorta.optional(),
      })
      .optional(),
    wildfly: z
      .object({
        porta: esquemaDePorta.optional(),
        bancoLocalId: z.string().uuid('Banco inválido.').optional(),
      })
      .optional(),
  })
  .refine((dados) => dados.banco || dados.wildfly, {
    message: 'Escolha o WildFly, o banco ou os dois.',
  });

const esquemaDeExclusaoDeLocal = z.object({
  removerContainer: z
    .enum(['true', 'false'])
    .optional()
    .transform((valor) => valor === 'true'),
});

/**
 * `desde` é a posição em bytes até onde o cliente já leu — usada quando ele
 * retoma o acompanhamento depois de uma pausa, para continuar dali em vez de
 * repetir o snapshot do final do arquivo.
 */
const esquemaDeConsultaDoStream = z.object({
  desde: z.coerce
    .number({ error: 'A posição deve ser um número.' })
    .int('A posição deve ser um número inteiro.')
    .min(0, 'A posição não pode ser negativa.')
    .optional(),
});

function responderErroDeValidacao(resposta: FastifyReply, erro: z.ZodError): FastifyReply {
  const primeiraMensagem = erro.issues[0]?.message ?? 'Dados inválidos.';
  return resposta.status(400).send({ mensagem: primeiraMensagem });
}

function responderErroDeDominio(resposta: FastifyReply, erro: unknown): FastifyReply {
  if (erro instanceof BaseLocalNaoEncontradaError) {
    return resposta.status(404).send({ mensagem: 'Base local não encontrada.' });
  }

  if (erro instanceof BancoLocalNaoEncontradoError) {
    return resposta.status(404).send({ mensagem: 'Banco local não encontrado.' });
  }

  throw erro;
}

function responderErroDoWildfly(resposta: FastifyReply, erro: unknown): FastifyReply {
  if (
    erro instanceof WildflyIndisponivelError ||
    erro instanceof WildflyComandoFalhouError ||
    erro instanceof WildflySemPermissaoDeExecucaoError
  ) {
    return resposta.status(503).send({ mensagem: erro.message });
  }

  return responderErroDeDominio(resposta, erro);
}

function responderErroDoDocker(resposta: FastifyReply, erro: unknown): FastifyReply {
  if (erro instanceof DockerAusenteError) {
    return resposta
      .status(503)
      .send({ mensagem: erro.message, dockerAusente: ENDERECO_DO_DOCKER_DESKTOP });
  }

  if (erro instanceof DockerComandoFalhouError || erro instanceof DockerDesktopIndisponivelError) {
    return resposta.status(503).send({ mensagem: erro.message });
  }

  return responderErroDeDominio(resposta, erro);
}

/** Base em container passa pelo Docker; a instalada na máquina, pelos scripts do WildFly. */
function responderErroDaBase(resposta: FastifyReply, erro: unknown): FastifyReply {
  if (
    erro instanceof DockerAusenteError ||
    erro instanceof DockerComandoFalhouError ||
    erro instanceof DockerDesktopIndisponivelError
  ) {
    return responderErroDoDocker(resposta, erro);
  }

  return responderErroDoWildfly(resposta, erro);
}

/** Erro de pedido que a tela mostra como veio: nome repetido, porta ocupada. */
class PedidoDeCriacaoInvalidoError extends Error {}

function iniciarBase(base: BaseLocal): Promise<void> {
  return base.container ? iniciarContainer(base.container) : iniciarWildfly(base.caminhoWildfly!);
}

function pararBase(base: BaseLocal): Promise<void> {
  return base.container ? pararContainer(base.container) : pararWildfly(base.caminhoWildfly!);
}

function reiniciarBase(base: BaseLocal): Promise<void> {
  return base.container
    ? reiniciarContainer(base.container)
    : reiniciarWildfly(base.caminhoWildfly!, base.porta);
}

function servicoDaBaseRodando(base: BaseLocal, tempoLimiteMs: number): Promise<boolean> {
  return base.container
    ? containerEstaRodando(base.container, tempoLimiteMs)
    : wildflyEstaRodando(tempoLimiteMs);
}

/** Caminho ausente é base em container: a configuração do MCP mora na pasta do WildFly. */
function caminhoDaBaseOuResponder(base: BaseLocal, resposta: FastifyReply): string | null {
  if (base.caminhoWildfly) return base.caminhoWildfly;
  resposta.status(400).send({ mensagem: 'Base em container não tem pasta do WildFly na máquina.' });
  return null;
}

/**
 * O nome da base vai no `content-disposition`, então só sobrevivem caracteres
 * seguros para nome de arquivo — acento, espaço e aspas quebrariam o cabeçalho.
 */
function nomeDoArquivoDeLog(nomeDaBase: string): string {
  const nomeNormalizado = nomeDaBase
    .normalize('NFD')
    .replace(CARACTERES_DE_ACENTO, '')
    .replace(CARACTERES_FORA_DO_NOME_DE_ARQUIVO, '-')
    .replace(HIFENS_REPETIDOS, '-')
    .replace(HIFENS_NAS_PONTAS, '')
    .toLowerCase();

  return nomeNormalizado ? `server-${nomeNormalizado}.log` : 'server.log';
}

/**
 * Log de base em container: o `docker logs -f` vira os mesmos eventos do
 * `server.log`. A posição é o horário (epoch em segundos) do último trecho, que
 * o `--since` aceita para retomar depois de uma pausa.
 */
function seguirLogDeContainerPorSse(
  container: string,
  desde: number | undefined,
  enviar: (evento: string, dados: string) => void,
  conexao: NodeJS.EventEmitter,
): void {
  const parar = seguirLogDoContainer(
    container,
    desde,
    (trecho) => {
      enviar('trecho', trecho);
      enviar('posicao', String(Math.floor(Date.now() / MILISSEGUNDOS_POR_SEGUNDO)));
    },
    (mensagem) => enviar('erro', mensagem),
  );
  conexao.on('close', parar);
}

/** Portas das bases e bancos cadastrados: container parado não segura a porta, mas vai querer de volta. */
async function portasCadastradas(repositorio: RepositorioLocal): Promise<Set<number>> {
  const [bases, bancos] = await Promise.all([
    repositorio.listarBases(),
    repositorio.listarBancos(),
  ]);
  return new Set([...bases.map((base) => base.porta), ...bancos.map((banco) => banco.porta)]);
}

async function resolverPorta(
  pedida: number | undefined,
  padrao: number,
  ocupadas: Set<number>,
): Promise<number> {
  const porta = await escolherPortaLivre(pedida ?? padrao, ocupadas);
  if (pedida !== undefined && porta !== pedida) {
    throw new PedidoDeCriacaoInvalidoError(`A porta ${pedida} já está em uso. Livre: ${porta}.`);
  }
  ocupadas.add(porta);
  return porta;
}

type DadosDeCriacao = z.infer<typeof esquemaDeCriacaoEmContainer>;

/**
 * `reservadas` são as portas das criações em andamento: o cadastro só sai depois
 * do `docker run`, e duas criações seguidas escolheriam a mesma porta. A reserva
 * entra no conjunto compartilhado na hora em que a porta é escolhida.
 */
async function montarPedidoDeCriacao(
  dados: DadosDeCriacao,
  repositorio: RepositorioLocal,
  reservadas: Set<number>,
): Promise<PedidoDeCriacao> {
  const ocupadas = new Set([...(await portasCadastradas(repositorio)), ...reservadas]);
  const reservar = async (pedida: number | undefined, padrao: number) => {
    const porta = await resolverPorta(pedida, padrao, ocupadas);
    reservadas.add(porta);
    return porta;
  };
  const pedido: PedidoDeCriacao = { nome: dados.nome };

  if (dados.banco) {
    const porta = await reservar(dados.banco.porta, PORTAS_PADRAO[dados.banco.sgbd]);
    pedido.banco = { sgbd: dados.banco.sgbd, porta };
  }
  if (dados.wildfly) {
    pedido.wildfly = {
      porta: await reservar(dados.wildfly.porta, PORTAS_PADRAO.wildfly),
    };
  }
  return pedido;
}

/** Recusa antes de baixar qualquer imagem: container ou volume com o mesmo nome já existe. */
async function garantirNomesLivres(pedido: PedidoDeCriacao): Promise<void> {
  const plano = montarPlanoDeCriacao(pedido);
  for (const planejado of [plano.banco, plano.wildfly]) {
    if (!planejado) continue;
    if (await objetoDockerExiste('container', planejado.container)) {
      throw new PedidoDeCriacaoInvalidoError(`Já existe um container "${planejado.container}".`);
    }
    for (const volume of planejado.volumes) {
      if (await objetoDockerExiste('volume', volume)) {
        throw new PedidoDeCriacaoInvalidoError(`Já existe um volume "${volume}".`);
      }
    }
  }
}

function notificarFimDaCriacao(
  evento: EventoDaCriacao,
  idDaCriacao: string,
  nome: string,
  emitirNotificacao: (dados: DadosDeNotificacao) => Promise<unknown>,
): void {
  const concluida = evento.tipo === 'concluida';
  void emitirNotificacao({
    origem: 'sistema',
    chave: `criacao-em-container:${idDaCriacao}`,
    titulo: concluida ? `"${nome}" pronto` : `Falha ao criar "${nome}"`,
    mensagem: concluida ? 'Os containers subiram e já estão na aba Local.' : String(evento.dados),
    enviarEmail: false,
  }).catch(() => undefined);
}

async function obterBaseOuFalhar(repositorio: RepositorioLocal, id: string): Promise<BaseLocal> {
  const bases = await repositorio.listarBases();
  const base = bases.find((baseLocal) => baseLocal.id === id);
  if (!base) {
    throw new BaseLocalNaoEncontradaError(id);
  }

  return base;
}

async function obterBancoOuFalhar(repositorio: RepositorioLocal, id: string): Promise<BancoLocal> {
  const bancos = await repositorio.listarBancos();
  const banco = bancos.find((bancoLocal) => bancoLocal.id === id);
  if (!banco) {
    throw new BancoLocalNaoEncontradoError(id);
  }

  return banco;
}

/**
 * A situação do `.sankhya-mcp.env` é estado do disco, não do cadastro — por
 * isso é lida a cada listagem, e não gravada junto com a base.
 */
async function comEstadoDoMcp(base: BaseLocal) {
  return {
    ...base,
    mcp: base.caminhoWildfly ? await estadoDoArquivoMcp(base.caminhoWildfly) : null,
  };
}

export function registrarRotasDeLocal(
  servidor: FastifyInstance,
  repositorio: RepositorioLocal,
  repositorioDeConfiguracao: RepositorioConfiguracao,
  emitirNotificacao: (dados: DadosDeNotificacao) => Promise<unknown>,
  arquivoTokenDoDesktop: string,
): void {
  const criacoes = new CriacoesEmContainer();
  const portasReservadas = new Set<number>();

  /** Tempo limite das checagens de situação, sempre lido na hora: muda sem reiniciar o servidor. */
  async function tempoLimiteDaChecagemMs(): Promise<number> {
    const { tempoLimiteSegundos } = await repositorioDeConfiguracao.ler();
    return tempoLimiteSegundos * MILISSEGUNDOS_POR_SEGUNDO;
  }

  servidor.get('/api/local/bases', async () => {
    const bases = await repositorio.listarBases();
    return Promise.all(bases.map(comEstadoDoMcp));
  });

  servidor.post('/api/local/bases', async (requisicao, resposta) => {
    const dados = esquemaDeDadosDeBaseLocalNaMaquina.safeParse(requisicao.body);
    if (!dados.success) {
      return responderErroDeValidacao(resposta, dados.error);
    }

    const base = await repositorio.criarBase(dados.data);
    return resposta.status(201).send(base);
  });

  servidor.put('/api/local/bases/:id', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    try {
      const atual = await obterBaseOuFalhar(repositorio, parametros.data.id);
      const esquema = atual.container
        ? esquemaDeDadosDeBaseLocal
        : esquemaDeDadosDeBaseLocalNaMaquina;
      const dados = esquema.safeParse(requisicao.body);
      if (!dados.success) {
        return responderErroDeValidacao(resposta, dados.error);
      }

      return await repositorio.atualizarBase(parametros.data.id, dados.data);
    } catch (erro) {
      return responderErroDeDominio(resposta, erro);
    }
  });

  servidor.delete('/api/local/bases/:id', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    const consulta = esquemaDeExclusaoDeLocal.safeParse(requisicao.query);
    if (!consulta.success) {
      return responderErroDeValidacao(resposta, consulta.error);
    }

    try {
      const base = await obterBaseOuFalhar(repositorio, parametros.data.id);
      // Só o que o HUB SNK criou (tem volumes cadastrados): container de fora pode ser de outro uso.
      if (consulta.data.removerContainer && base.container && base.volumes?.length) {
        await removerContainerEVolumes(base.container, base.volumes);
      }
      await repositorio.removerBase(parametros.data.id);
      limparHistoricoDaBase(parametros.data.id);
      return resposta.status(204).send();
    } catch (erro) {
      return responderErroDoDocker(resposta, erro);
    }
  });

  /**
   * Senha do login da base para o preenchedor do shell, como a das bases de cliente:
   * `POST` porque revela um segredo, e só o shell pode pedir.
   */
  servidor.post('/api/local/bases/:id/senha', async (requisicao, resposta) => {
    if (!requisicaoVeioDoShell(requisicao, resposta, arquivoTokenDoDesktop)) {
      return resposta;
    }

    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    try {
      const base = await obterBaseOuFalhar(repositorio, parametros.data.id);
      return { usuario: base.usuario ?? '', senha: base.senha ?? '' };
    } catch (erro) {
      return responderErroDeDominio(resposta, erro);
    }
  });

  servidor.post('/api/local/bases/:id/iniciar', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    try {
      const base = await obterBaseOuFalhar(repositorio, parametros.data.id);
      await iniciarBase(base);
      return resposta.status(204).send();
    } catch (erro) {
      return responderErroDaBase(resposta, erro);
    }
  });

  servidor.post('/api/local/bases/:id/reiniciar', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    try {
      const base = await obterBaseOuFalhar(repositorio, parametros.data.id);
      await reiniciarBase(base);
      return resposta.status(204).send();
    } catch (erro) {
      return responderErroDaBase(resposta, erro);
    }
  });

  servidor.post('/api/local/bases/:id/parar', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    try {
      const base = await obterBaseOuFalhar(repositorio, parametros.data.id);
      await pararBase(base);
      return resposta.status(204).send();
    } catch (erro) {
      return responderErroDaBase(resposta, erro);
    }
  });

  servidor.get('/api/local/bases/:id/situacao', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    try {
      const base = await obterBaseOuFalhar(repositorio, parametros.data.id);
      const tempoLimiteMs = await tempoLimiteDaChecagemMs();
      const servicoRodando = await servicoDaBaseRodando(base, tempoLimiteMs);
      const { paginaInicialOk, versaoDaPlataforma } = servicoRodando
        ? await consultarPaginaInicial(base.porta, tempoLimiteMs)
        : { paginaInicialOk: false, versaoDaPlataforma: null };

      registrarAmostraDaBase(base.id, {
        em: new Date().toISOString(),
        servicoRodando,
        paginaInicialOk,
      });

      return {
        servicoRodando,
        paginaInicialOk,
        versaoDaPlataforma,
        historico: obterHistoricoDaBase(base.id),
      };
    } catch (erro) {
      return responderErroDeDominio(resposta, erro);
    }
  });

  servidor.get('/api/local/bases/:id/log/stream', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    const consulta = esquemaDeConsultaDoStream.safeParse(requisicao.query);
    if (!consulta.success) {
      return responderErroDeValidacao(resposta, consulta.error);
    }

    let base: BaseLocal;
    try {
      base = await obterBaseOuFalhar(repositorio, parametros.data.id);
    } catch (erro) {
      return responderErroDeDominio(resposta, erro);
    }

    resposta.raw.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });

    const enviar = (evento: string, dados: string): void => {
      resposta.raw.write(`event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`);
    };

    if (base.container) {
      seguirLogDeContainerPorSse(base.container, consulta.data.desde, enviar, requisicao.raw);
      resposta.hijack();
      return;
    }

    const caminhoDoLog = caminhoDoLogDaBase(base.caminhoWildfly!);

    if (!existsSync(caminhoDoLog)) {
      enviar('aviso', `Log ainda não existe em ${caminhoDoLog}. Acompanhando...`);
    }

    const { desde } = consulta.data;
    const inicial =
      desde === undefined
        ? await lerFinalDoLog(caminhoDoLog)
        : await lerDesdePosicao(caminhoDoLog, desde);
    let posicaoAtual = inicial.posicao;
    if (inicial.conteudo) {
      enviar('trecho', inicial.conteudo);
    }
    enviar('posicao', String(posicaoAtual));

    const temporizador = setInterval(() => {
      lerNovoTrechoDoLog(caminhoDoLog, posicaoAtual)
        .then((novoTrecho) => {
          posicaoAtual = novoTrecho.posicao;
          if (novoTrecho.conteudo) {
            enviar('trecho', novoTrecho.conteudo);
            enviar('posicao', String(posicaoAtual));
          }
        })
        .catch((erro: unknown) => {
          enviar('erro', erro instanceof Error ? erro.message : String(erro));
        });
    }, INTERVALO_DE_POLL_DO_LOG_MS);

    requisicao.raw.on('close', () => clearInterval(temporizador));
    resposta.hijack();
  });

  servidor.get('/api/local/bases/:id/log/download', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    let base: BaseLocal;
    try {
      base = await obterBaseOuFalhar(repositorio, parametros.data.id);
    } catch (erro) {
      return responderErroDeDominio(resposta, erro);
    }

    if (base.container) {
      try {
        const conteudo = await lerLogDoContainer(base.container);
        return resposta
          .header('content-type', 'text/plain; charset=utf-8')
          .header('content-disposition', `attachment; filename="${nomeDoArquivoDeLog(base.nome)}"`)
          .send(conteudo);
      } catch (erro) {
        return responderErroDoDocker(resposta, erro);
      }
    }

    const caminhoDoLog = caminhoDoLogDaBase(base.caminhoWildfly!);
    if (!existsSync(caminhoDoLog)) {
      return resposta.status(404).send({ mensagem: `Log não encontrado em ${caminhoDoLog}.` });
    }

    return resposta
      .header('content-type', 'text/plain; charset=utf-8')
      .header('content-disposition', `attachment; filename="${nomeDoArquivoDeLog(base.nome)}"`)
      .send(createReadStream(caminhoDoLog));
  });

  /*
   * A configuração do MCP mora no `.sankhya-mcp.env` dentro da pasta do
   * WildFly da base, não no cadastro — por isso não passa pelo repositório.
   */
  servidor.get('/api/local/bases/:id/mcp', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    let base: BaseLocal;
    try {
      base = await obterBaseOuFalhar(repositorio, parametros.data.id);
    } catch (erro) {
      return responderErroDeDominio(resposta, erro);
    }

    const caminhoWildfly = caminhoDaBaseOuResponder(base, resposta);
    if (!caminhoWildfly) return resposta;

    try {
      return await lerConfiguracaoMcp(caminhoWildfly);
    } catch (erro) {
      if (erro instanceof PastaNaoEncontradaError) {
        return resposta.status(404).send({ mensagem: `Pasta não encontrada: ${caminhoWildfly}` });
      }
      throw erro;
    }
  });

  servidor.put('/api/local/bases/:id/mcp', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    const dados = esquemaDeConfiguracaoMcp.safeParse(requisicao.body);
    if (!dados.success) {
      return responderErroDeValidacao(resposta, dados.error);
    }

    let base: BaseLocal;
    try {
      base = await obterBaseOuFalhar(repositorio, parametros.data.id);
    } catch (erro) {
      return responderErroDeDominio(resposta, erro);
    }

    const caminhoWildfly = caminhoDaBaseOuResponder(base, resposta);
    if (!caminhoWildfly) return resposta;

    try {
      await gravarConfiguracaoMcp(caminhoWildfly, {
        ...dados.data,
        SANKHYA_DB_PORT: String(dados.data.SANKHYA_DB_PORT),
      });
      return resposta.status(204).send();
    } catch (erro) {
      if (erro instanceof PastaNaoEncontradaError) {
        return resposta.status(404).send({ mensagem: `Pasta não encontrada: ${caminhoWildfly}` });
      }
      throw erro;
    }
  });

  servidor.get('/api/local/bancos', async () => repositorio.listarBancos());

  servidor.post('/api/local/bancos', async (requisicao, resposta) => {
    const dados = esquemaDeDadosDeBancoLocal.safeParse(requisicao.body);
    if (!dados.success) {
      return responderErroDeValidacao(resposta, dados.error);
    }

    const banco = await repositorio.criarBanco(dados.data);
    return resposta.status(201).send(banco);
  });

  servidor.put('/api/local/bancos/:id', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    const dados = esquemaDeDadosDeBancoLocal.safeParse(requisicao.body);
    if (!dados.success) {
      return responderErroDeValidacao(resposta, dados.error);
    }

    try {
      return await repositorio.atualizarBanco(parametros.data.id, dados.data);
    } catch (erro) {
      return responderErroDeDominio(resposta, erro);
    }
  });

  servidor.delete('/api/local/bancos/:id', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    const consulta = esquemaDeExclusaoDeLocal.safeParse(requisicao.query);
    if (!consulta.success) {
      return responderErroDeValidacao(resposta, consulta.error);
    }

    try {
      const banco = await obterBancoOuFalhar(repositorio, parametros.data.id);
      if (consulta.data.removerContainer && banco.volumes?.length) {
        await removerContainerEVolumes(banco.container, banco.volumes);
      }
      await repositorio.removerBanco(parametros.data.id);
      limparHistorico(parametros.data.id);
      return resposta.status(204).send();
    } catch (erro) {
      return responderErroDoDocker(resposta, erro);
    }
  });

  servidor.post('/api/local/bancos/:id/iniciar', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    try {
      const banco = await obterBancoOuFalhar(repositorio, parametros.data.id);
      await iniciarContainer(banco.container);
      return resposta.status(204).send();
    } catch (erro) {
      return responderErroDoDocker(resposta, erro);
    }
  });

  servidor.post('/api/local/bancos/:id/reiniciar', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    try {
      const banco = await obterBancoOuFalhar(repositorio, parametros.data.id);
      await reiniciarContainer(banco.container);
      return resposta.status(204).send();
    } catch (erro) {
      return responderErroDoDocker(resposta, erro);
    }
  });

  servidor.post('/api/local/bancos/:id/parar', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    try {
      const banco = await obterBancoOuFalhar(repositorio, parametros.data.id);
      await pararContainer(banco.container);
      return resposta.status(204).send();
    } catch (erro) {
      return responderErroDoDocker(resposta, erro);
    }
  });

  servidor.get('/api/local/bancos/:id/situacao', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    try {
      const banco = await obterBancoOuFalhar(repositorio, parametros.data.id);
      const tempoLimiteMs = await tempoLimiteDaChecagemMs();
      const containerRodando = await containerEstaRodando(banco.container, tempoLimiteMs);
      const bancoAcessivel = containerRodando
        ? await bancoEstaAcessivel(banco, tempoLimiteMs)
        : false;

      registrarAmostra(banco.id, {
        em: new Date().toISOString(),
        containerRodando,
        bancoAcessivel,
      });

      return { containerRodando, bancoAcessivel, historico: obterHistorico(banco.id) };
    } catch (erro) {
      return responderErroDeDominio(resposta, erro);
    }
  });

  /*
   * Criação em container: responde 202 assim que valida e começa; o progresso
   * vai pelo SSE da criação, e o fim vira notificação do sistema — a tela pode
   * fechar o modal sem interromper nada.
   */
  servidor.post('/api/local/containers', async (requisicao, resposta) => {
    if (process.platform === 'darwin') {
      return resposta.status(400).send({
        mensagem: `Criar em container ainda não funciona no Mac: as imagens são só amd64. Acompanhe em ${ENDERECO_DA_ISSUE_DO_MAC}.`,
      });
    }

    const dados = esquemaDeCriacaoEmContainer.safeParse(requisicao.body);
    if (!dados.success) {
      return responderErroDeValidacao(resposta, dados.error);
    }

    try {
      if (!(await dockerEstaInstalado())) throw new DockerAusenteError();
      await garantirDaemonAtivo();

      const bancoExistente = dados.data.wildfly?.bancoLocalId
        ? await obterBancoOuFalhar(repositorio, dados.data.wildfly.bancoLocalId)
        : null;
      const pedido = await montarPedidoDeCriacao(dados.data, repositorio, portasReservadas);
      const liberarPortas = () => {
        for (const porta of [pedido.banco?.porta, pedido.wildfly?.porta]) {
          if (porta !== undefined) portasReservadas.delete(porta);
        }
      };
      try {
        await garantirNomesLivres(pedido);
      } catch (erro) {
        liberarPortas();
        throw erro;
      }

      const plano = montarPlanoDeCriacao(pedido);
      const senhaDoSys = gerarSenhaDoSys();
      const id: string = criacoes.iniciar(
        (escrever) =>
          executarPlano({
            plano,
            senhaDoSys,
            bancoExistente,
            cadastrarBanco: (cadastro) => repositorio.criarBanco(cadastro),
            cadastrarBase: (cadastro) => repositorio.criarBase(cadastro),
            escrever,
          }),
        (evento) => {
          liberarPortas();
          notificarFimDaCriacao(evento, id, pedido.nome, emitirNotificacao);
        },
      );

      return resposta.status(202).send({ id });
    } catch (erro) {
      if (erro instanceof PedidoDeCriacaoInvalidoError) {
        return resposta.status(409).send({ mensagem: erro.message });
      }
      return responderErroDoDocker(resposta, erro);
    }
  });

  servidor.get('/api/local/containers/em-andamento', async () => ({
    id: criacoes.emAndamento(),
  }));

  servidor.get('/api/local/containers/:id/stream', async (requisicao, resposta) => {
    const parametros = esquemaDeParametros.safeParse(requisicao.params);
    if (!parametros.success) {
      return responderErroDeValidacao(resposta, parametros.error);
    }

    const eventos: EventoDaCriacao[] = [];
    let enviar: ((evento: EventoDaCriacao) => void) | null = null;
    const cancelar = criacoes.assinar(parametros.data.id, (evento) =>
      enviar ? enviar(evento) : eventos.push(evento),
    );
    if (!cancelar) {
      return resposta.status(404).send({ mensagem: 'Criação não encontrada.' });
    }

    resposta.raw.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    // O evento final encerra a resposta: depois dele não há mais nada para acompanhar.
    enviar = (evento) => {
      resposta.raw.write(`event: ${evento.tipo}\ndata: ${JSON.stringify(evento.dados)}\n\n`);
      if (evento.tipo !== 'saida') resposta.raw.end();
    };
    for (const evento of eventos) enviar(evento);

    requisicao.raw.on('close', cancelar);
    resposta.hijack();
  });
}

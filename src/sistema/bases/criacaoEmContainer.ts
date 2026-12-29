import { randomBytes, randomUUID } from 'node:crypto';
import { connect, createServer } from 'node:net';
import type { DadosDeBancoLocal, DadosDeBaseLocal } from '../../repositorio/repositorioLocal.ts';
import type { BancoLocal, BaseLocal, Sgbd } from '../../tipos.ts';
import {
  acompanharLogAtePronto,
  executarComSaida,
  objetoDockerExiste,
  removerContainerEVolumes,
  type SinaisDoLog,
} from './docker.ts';

/**
 * Criação de base e banco locais em container Docker: monta os comandos
 * (`montarPlanoDeCriacao`, puro e testável), executa em segundo plano
 * (`executarPlano`) e guarda a saída para a tela acompanhar mesmo depois de
 * fechar e reabrir o modal (`CriacoesEmContainer`).
 *
 * As tags são fixas de propósito: a base só é restaurada com o volume vazio, então
 * trocar de tag num banco já criado não atualiza nada — sobe a versão do HUB SNK.
 */

export const IMAGEM_DO_ORACLE = 'frshaka/skdev-oracle:1.1.4';
export const IMAGEM_DO_SQL_SERVER = 'sankhyaimages/skdev-mssql:1.1.0';
export const IMAGEM_DO_WILDFLY = 'frshaka/skdev-wildfly:23.0.1';

export const PORTAS_PADRAO = { oracle: 1521, sqlserver: 1433, wildfly: 8080 } as const;

/** Primeira subida do Oracle leva de 15 a 30 minutos; folga para máquina lenta. */
const TEMPO_LIMITE_DA_PRIMEIRA_SUBIDA_MS = 60 * 60 * 1000;
const TEMPO_LIMITE_DO_TESTE_DE_PORTA_MS = 500;
const TENTATIVAS_DE_PORTA_LIVRE = 100;
const BYTES_DA_SENHA_DO_SYS = 12;
/** Teto de trechos guardados por criação: o `docker pull` sozinho passa de mil linhas. */
const MAXIMO_DE_TRECHOS_GUARDADOS = 2000;
const MEMORIA_DO_WILDFLY = '5g';
/** Só a máquina do usuário acessa: banco e WildFly de desenvolvimento não vão para a rede. */
const ENDERECO_DE_PUBLICACAO = '127.0.0.1';

interface DefinicaoDoBanco {
  imagem: string;
  portaInterna: number;
  apelidoNaRede: string;
  pontosDeMontagem: { sufixo: string; caminho: string }[];
  argumentosExtras: string[];
  nomeDoServico: string;
  usuario: string;
  senha: string;
  sinais: SinaisDoLog;
}

/*
 * Usuário, senha e serviço vêm de dentro das imagens: a do Oracle traz o schema
 * SANKHYA e o script `01_ajustesPrimeiraSubida.sh`, que imprime o sinal de pronto
 * só depois de recompilar o schema; a senha do SYS é a do `ORACLE_PWD`. A do SQL
 * Server restaura a base `jiva` e o login SANKHYA na construção da imagem, e a
 * senha do SA vem fixa nela.
 */
const DEFINICOES_DOS_BANCOS: Record<Sgbd, DefinicaoDoBanco> = {
  oracle: {
    imagem: IMAGEM_DO_ORACLE,
    portaInterna: 1521,
    apelidoNaRede: 'oracle',
    pontosDeMontagem: [
      { sufixo: 'oracle-dados', caminho: '/u01/app/oracle/oradata' },
      // Os datafiles do schema SANKHYA ficam aqui: sem este volume, recriar o container perde o banco.
      { sufixo: 'oracle-dbs', caminho: '/u01/app/oracle/product/11.2.0/xe/dbs' },
    ],
    argumentosExtras: ['--shm-size=1g', '-e', 'ORACLE_PWD'],
    nomeDoServico: 'XE',
    usuario: 'SANKHYA',
    senha: 'developer',
    sinais: { pronto: /Ajustes skdev aplicados/, falha: /ERRO: ajustes skdev falharam/ },
  },
  sqlserver: {
    imagem: IMAGEM_DO_SQL_SERVER,
    portaInterna: 1433,
    apelidoNaRede: 'sqlserver',
    pontosDeMontagem: [{ sufixo: 'sqlserver-dados', caminho: '/var/opt/mssql' }],
    argumentosExtras: [],
    nomeDoServico: 'jiva',
    usuario: 'SANKHYA',
    senha: 'developer',
    sinais: { pronto: /SQL Server is now ready for client connections/ },
  },
};

const SINAIS_DO_WILDFLY: SinaisDoLog = {
  // 0025: subiu; 0026: subiu com erro em algum deploy — o WPM continua acessível.
  pronto: /WFLYSRV0025|WFLYSRV0026/,
};

export interface PedidoDeCriacao {
  nome: string;
  banco?: { sgbd: Sgbd; porta: number };
  wildfly?: { porta: number };
}

export interface ContainerPlanejado {
  container: string;
  volumes: string[];
  argumentosDoRun: string[];
  sinais: SinaisDoLog;
}

export interface PlanoDeCriacao {
  imagens: string[];
  rede: string | null;
  banco: (ContainerPlanejado & { cadastro: DadosDeBancoLocal; apelidoNaRede: string }) | null;
  wildfly: (ContainerPlanejado & { cadastro: DadosDeBaseLocal }) | null;
}

function montarArgumentosDoRun(dados: {
  container: string;
  rede: string | null;
  apelido?: string;
  portaNoHost: number;
  portaInterna: number;
  volumes: { nome: string; caminho: string }[];
  argumentosExtras: string[];
  imagem: string;
}): string[] {
  const argumentos = ['run', '-d', '--name', dados.container];
  if (dados.rede) argumentos.push('--network', dados.rede);
  if (dados.rede && dados.apelido) argumentos.push('--network-alias', dados.apelido);
  argumentos.push('-p', `${ENDERECO_DE_PUBLICACAO}:${dados.portaNoHost}:${dados.portaInterna}`);
  for (const volume of dados.volumes) argumentos.push('-v', `${volume.nome}:${volume.caminho}`);
  argumentos.push(...dados.argumentosExtras, dados.imagem);
  return argumentos;
}

function planejarBanco(
  nome: string,
  banco: NonNullable<PedidoDeCriacao['banco']>,
  rede: string | null,
): NonNullable<PlanoDeCriacao['banco']> {
  const definicao = DEFINICOES_DOS_BANCOS[banco.sgbd];
  const container = `${nome}-${definicao.apelidoNaRede}`;
  const volumes = definicao.pontosDeMontagem.map((ponto) => ({
    nome: `${nome}-${ponto.sufixo}`,
    caminho: ponto.caminho,
  }));

  return {
    container,
    volumes: volumes.map((volume) => volume.nome),
    apelidoNaRede: definicao.apelidoNaRede,
    sinais: definicao.sinais,
    argumentosDoRun: montarArgumentosDoRun({
      container,
      rede,
      apelido: definicao.apelidoNaRede,
      portaNoHost: banco.porta,
      portaInterna: definicao.portaInterna,
      volumes,
      argumentosExtras: definicao.argumentosExtras,
      imagem: definicao.imagem,
    }),
    cadastro: {
      sgbd: banco.sgbd,
      container,
      volumes: volumes.map((volume) => volume.nome),
      host: 'localhost',
      porta: banco.porta,
      nomeDoServico: definicao.nomeDoServico,
      usuario: definicao.usuario,
      senha: definicao.senha,
    },
  };
}

function planejarWildfly(
  nome: string,
  wildfly: NonNullable<PedidoDeCriacao['wildfly']>,
  rede: string | null,
): NonNullable<PlanoDeCriacao['wildfly']> {
  const container = `${nome}-wildfly`;
  const volumes = [{ nome: `${nome}-wildfly-dados`, caminho: '/opt/sk' }];

  return {
    container,
    volumes: volumes.map((volume) => volume.nome),
    sinais: SINAIS_DO_WILDFLY,
    argumentosDoRun: montarArgumentosDoRun({
      container,
      rede,
      portaNoHost: wildfly.porta,
      portaInterna: PORTAS_PADRAO.wildfly,
      volumes,
      // `host-gateway` faz o `host.docker.internal` existir também no Docker Engine do Linux.
      argumentosExtras: [
        `--memory=${MEMORIA_DO_WILDFLY}`,
        '--add-host=host.docker.internal:host-gateway',
      ],
      imagem: IMAGEM_DO_WILDFLY,
    }),
    cadastro: {
      nome,
      container,
      porta: wildfly.porta,
      volumes: volumes.map((volume) => volume.nome),
    },
  };
}

/**
 * Banco e WildFly juntos ganham uma rede própria, onde o WildFly acha o banco
 * pelo apelido (`oracle` ou `sqlserver`), sem depender da porta publicada no host.
 */
export function montarPlanoDeCriacao(pedido: PedidoDeCriacao): PlanoDeCriacao {
  const rede = pedido.banco && pedido.wildfly ? `${pedido.nome}-rede` : null;
  const banco = pedido.banco ? planejarBanco(pedido.nome, pedido.banco, rede) : null;
  const wildfly = pedido.wildfly ? planejarWildfly(pedido.nome, pedido.wildfly, rede) : null;

  const imagens = [
    ...(pedido.banco ? [DEFINICOES_DOS_BANCOS[pedido.banco.sgbd].imagem] : []),
    ...(pedido.wildfly ? [IMAGEM_DO_WILDFLY] : []),
  ];

  return { imagens, rede, banco, wildfly };
}

/**
 * Só letra e número: a senha entra entre aspas no `alter user` do script da
 * imagem, e começar por letra é exigência do Oracle.
 */
export function gerarSenhaDoSys(): string {
  return `S${randomBytes(BYTES_DA_SENHA_DO_SYS).toString('hex')}`;
}

/** Algo já atende na porta (container rodando, outro programa). */
function portaAtende(porta: number): Promise<boolean> {
  return new Promise((resolver) => {
    const conexao = connect({ host: ENDERECO_DE_PUBLICACAO, port: porta });
    const finalizar = (atende: boolean) => {
      conexao.destroy();
      resolver(atende);
    };
    conexao.setTimeout(TEMPO_LIMITE_DO_TESTE_DE_PORTA_MS);
    conexao.once('connect', () => finalizar(true));
    conexao.once('timeout', () => finalizar(false));
    conexao.once('error', () => finalizar(false));
  });
}

function portaPodeSerAberta(porta: number): Promise<boolean> {
  return new Promise((resolver) => {
    const servidor = createServer();
    servidor.once('error', () => resolver(false));
    servidor.listen(porta, ENDERECO_DE_PUBLICACAO, () => servidor.close(() => resolver(true)));
  });
}

/**
 * Primeira porta a partir de `inicial` que ninguém usa. `ocupadas` são as das
 * bases e bancos já cadastrados: um container parado não segura a porta, mas
 * vai querer de volta quando ligar.
 */
export async function escolherPortaLivre(inicial: number, ocupadas: Set<number>): Promise<number> {
  for (let porta = inicial; porta < inicial + TENTATIVAS_DE_PORTA_LIVRE; porta++) {
    if (ocupadas.has(porta)) continue;
    if (await portaAtende(porta)) continue;
    if (await portaPodeSerAberta(porta)) return porta;
  }
  throw new Error(
    `Nenhuma porta livre entre ${inicial} e ${inicial + TENTATIVAS_DE_PORTA_LIVRE - 1}.`,
  );
}

/** Dados para preencher no WPM: como o WildFly do container enxerga o banco. */
export interface DadosDeConexaoParaOWpm {
  sgbd: Sgbd;
  host: string;
  porta: number;
  nomeDoServico: string;
  usuario: string;
  senha: string;
}

export interface ResultadoDaCriacao {
  banco: BancoLocal | null;
  base: BaseLocal | null;
  /** Só existe quando o HUB SNK criou o Oracle e escolheu a senha do SYS. */
  senhaDoSys: string | null;
  conexaoParaOWpm: DadosDeConexaoParaOWpm | null;
}

export interface DependenciasDaExecucao {
  plano: PlanoDeCriacao;
  senhaDoSys: string;
  /** Banco já cadastrado para o WildFly criado sozinho; ignorado quando o banco é criado junto. */
  bancoExistente: BancoLocal | null;
  cadastrarBanco: (dados: DadosDeBancoLocal) => Promise<BancoLocal>;
  cadastrarBase: (dados: DadosDeBaseLocal) => Promise<BaseLocal>;
  escrever: (trecho: string) => void;
}

function conexaoParaOWpm(
  plano: PlanoDeCriacao,
  bancoExistente: BancoLocal | null,
): DadosDeConexaoParaOWpm | null {
  if (!plano.wildfly) return null;

  if (plano.banco) {
    const { cadastro, apelidoNaRede } = plano.banco;
    return {
      sgbd: cadastro.sgbd,
      host: apelidoNaRede,
      porta: DEFINICOES_DOS_BANCOS[cadastro.sgbd].portaInterna,
      nomeDoServico: cadastro.nomeDoServico,
      usuario: cadastro.usuario,
      senha: cadastro.senha,
    };
  }

  if (!bancoExistente) return null;
  // O `localhost` do cadastro, visto de dentro do container do WildFly, é ele mesmo.
  const host = ['localhost', '127.0.0.1'].includes(bancoExistente.host)
    ? 'host.docker.internal'
    : bancoExistente.host;
  return {
    sgbd: bancoExistente.sgbd,
    host,
    porta: bancoExistente.porta,
    nomeDoServico: bancoExistente.nomeDoServico,
    usuario: bancoExistente.usuario,
    senha: bancoExistente.senha,
  };
}

function docker(argumentos: string[], escrever: (trecho: string) => void): Promise<void> {
  escrever(`\n$ docker ${argumentos.join(' ')}\n`);
  return executarComSaida(argumentos, escrever);
}

/**
 * Cria os volumes e roda o container. Se o `docker run` falhar (porta tomada no
 * meio do caminho, por exemplo), desfaz o que criou: o container fica em "Created"
 * e, sem cadastro, só sairia à mão — e bloquearia a próxima tentativa com o mesmo nome.
 */
async function subirContainer(
  planejado: ContainerPlanejado,
  escrever: (trecho: string) => void,
  ambiente?: NodeJS.ProcessEnv,
): Promise<void> {
  try {
    for (const volume of planejado.volumes) await docker(['volume', 'create', volume], escrever);
    escrever(`\n$ docker ${planejado.argumentosDoRun.join(' ')}\n`);
    await executarComSaida(planejado.argumentosDoRun, escrever, ambiente);
  } catch (erro) {
    await removerContainerEVolumes(planejado.container, planejado.volumes).catch(() => undefined);
    throw erro;
  }
}

/**
 * Baixa as imagens, cria rede e volumes, sobe os containers e cadastra cada um
 * assim que o `docker run` volta — se a espera pela primeira subida falhar ou o
 * HUB SNK fechar no meio, o container já aparece na aba Local para ligar ou excluir.
 */
export async function executarPlano(
  dependencias: DependenciasDaExecucao,
): Promise<ResultadoDaCriacao> {
  const { plano, senhaDoSys, escrever } = dependencias;

  for (const imagem of plano.imagens) {
    await docker(['pull', imagem], escrever);
  }
  // A rede de uma tentativa que falhou antes fica para trás vazia: reaproveita.
  if (plano.rede && !(await objetoDockerExiste('network', plano.rede))) {
    await docker(['network', 'create', plano.rede], escrever);
  }

  let banco: BancoLocal | null = null;
  if (plano.banco) {
    await subirContainer(plano.banco, escrever, { ORACLE_PWD: senhaDoSys });
    banco = await dependencias.cadastrarBanco(plano.banco.cadastro);
  }

  let base: BaseLocal | null = null;
  if (plano.wildfly) {
    await subirContainer(plano.wildfly, escrever);
    base = await dependencias.cadastrarBase(plano.wildfly.cadastro);
  }

  for (const planejado of [plano.banco, plano.wildfly]) {
    if (!planejado) continue;
    escrever(
      `\nAguardando ${planejado.container} ficar pronto (a primeira subida pode levar 30 minutos)...\n`,
    );
    await acompanharLogAtePronto(
      planejado.container,
      planejado.sinais,
      escrever,
      TEMPO_LIMITE_DA_PRIMEIRA_SUBIDA_MS,
    );
  }

  return {
    banco,
    base,
    senhaDoSys: plano.banco?.cadastro.sgbd === 'oracle' ? senhaDoSys : null,
    conexaoParaOWpm: conexaoParaOWpm(plano, dependencias.bancoExistente),
  };
}

export type EventoDaCriacao =
  | { tipo: 'saida'; dados: string }
  | { tipo: 'concluida'; dados: ResultadoDaCriacao }
  | { tipo: 'falhou'; dados: string };

type OuvinteDaCriacao = (evento: EventoDaCriacao) => void;

interface Criacao {
  eventos: EventoDaCriacao[];
  terminada: boolean;
  ouvintes: Set<OuvinteDaCriacao>;
}

/**
 * Criações em andamento, só em memória: a tela pode fechar o modal e voltar
 * depois, e quem assina recebe tudo o que já saiu antes de acompanhar o resto.
 * Reiniciar o HUB SNK perde o acompanhamento, não os containers.
 */
export class CriacoesEmContainer {
  readonly #criacoes = new Map<string, Criacao>();

  iniciar(
    executar: (escrever: (trecho: string) => void) => Promise<ResultadoDaCriacao>,
    aoTerminar: (evento: EventoDaCriacao) => void,
  ): string {
    const id = randomUUID();
    const criacao: Criacao = { eventos: [], terminada: false, ouvintes: new Set() };
    this.#criacoes.set(id, criacao);

    const publicar = (evento: EventoDaCriacao) => {
      criacao.eventos.push(evento);
      if (criacao.eventos.length > MAXIMO_DE_TRECHOS_GUARDADOS) criacao.eventos.shift();
      for (const ouvinte of criacao.ouvintes) ouvinte(evento);
    };

    executar((trecho) => publicar({ tipo: 'saida', dados: trecho }))
      .then((resultado) => ({ tipo: 'concluida', dados: resultado }) as const)
      .catch(
        (erro: unknown) =>
          ({
            tipo: 'falhou',
            dados: erro instanceof Error ? erro.message : String(erro),
          }) as const,
      )
      .then((final: EventoDaCriacao) => {
        criacao.terminada = true;
        publicar(final);
        aoTerminar(final);
      });

    return id;
  }

  /** Devolve `null` para criação desconhecida; senão, a função que cancela a assinatura. */
  assinar(id: string, ouvinte: OuvinteDaCriacao): (() => void) | null {
    const criacao = this.#criacoes.get(id);
    if (!criacao) return null;

    for (const evento of criacao.eventos) ouvinte(evento);
    if (criacao.terminada) return () => {};

    criacao.ouvintes.add(ouvinte);
    return () => criacao.ouvintes.delete(ouvinte);
  }

  /** A mais recente ainda rodando — a tela reabre o acompanhamento depois de recarregar. */
  emAndamento(): string | null {
    let ultima: string | null = null;
    for (const [id, criacao] of this.#criacoes) {
      if (!criacao.terminada) ultima = id;
    }
    return ultima;
  }
}

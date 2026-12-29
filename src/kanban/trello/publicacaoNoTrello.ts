/**
 * Publicação do kanban no Trello, só de ida: o hub manda, o Trello mostra.
 *
 * Cada cliente vira um workspace (`HUB - <cliente>`) e cada kanban publicado, um board
 * dele; o kanban sem projeto é o board "Geral". As listas são as colunas do hub e cada
 * tarefa, um card. A publicação reescreve só o que é do hub: comentários, anexos,
 * membros e etiquetas criadas à mão no Trello ficam.
 *
 * A publicação de um kanban é sempre completa: lê o board inteiro e corrige o que
 * diverge. Sai um minuto depois da última mudança, para juntar as edições, e ao abrir o
 * HUB SNK, para levar o que mudou com ele fechado. Uma publicação por vez: o limite de
 * requisições do Trello é por token.
 *
 * As tabelas moram no `sankhya.db`, como as do kanban, numa conexão própria.
 */
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import {
  DemandaNaoEncontradaError,
  type KanbanDosProjetos,
  type MudancaNoKanban,
} from '../kanbanDosProjetos.ts';
import { CLIENTE_INTERNO, type DemandaDoKanban, type TarefaDoKanban } from '../tiposDoKanban.ts';
import {
  ErroDoTrello,
  type CardDoTrello,
  type ChecklistDoTrello,
  type ClienteDoTrello,
  type DadosDoCard,
} from './clienteDoTrello.ts';
import type { ContaDoTrello } from './contaDoTrello.ts';
import {
  AVISO_DO_BOARD,
  NOME_DO_CHECKLIST,
  chaveDaPrioridade,
  chaveDoTipo,
  descricaoDoCard,
  etiquetasDesejadas,
  idDaTarefaNoCard,
  mesmaLista,
  mesmoTexto,
  nomeDoWorkspace,
  posicaoNoTrello,
  saiDoBoard,
} from './conteudoDoCard.ts';

const ESPERA_DEPOIS_DA_MUDANCA_MS = 60_000;
/* Um agente mexendo sem parar adiaria a publicação para sempre: depois disto ela sai. */
const ESPERA_MAXIMA_DESDE_A_PRIMEIRA_MUDANCA_MS = 5 * 60_000;
const PRIMEIRA_ESPERA_DE_NOVA_TENTATIVA_MS = 30_000;
const MAIOR_ESPERA_DE_NOVA_TENTATIVA_MS = 30 * 60_000;
const NOME_DO_BOARD_SEM_PROJETO = 'Geral';
const TAMANHO_MAXIMO_DO_ERRO = 1000;
const MENSAGEM_DO_TOKEN_RECUSADO =
  'O Trello recusou o token (revogado ou inválido). Conecte a conta de novo em Configurações > Kanban.';

export class PublicacaoNoTrelloInvalidaError extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'PublicacaoNoTrelloInvalidaError';
  }
}

export interface SituacaoDaPublicacao {
  ligada: boolean;
  /** Endereço do board, depois da primeira publicação. */
  url: string;
  enviadoEm: string;
  erro: string;
  /** Parada por um erro que repetir não resolve: volta com "Publicar agora". */
  pausada: boolean;
  enviando: boolean;
}

export interface DependenciasDaPublicacao {
  diretorioDeDados: string;
  kanban: KanbanDosProjetos;
  conta: ContaDoTrello;
  /** `null` quando o cliente não existe (mais). */
  nomeDoCliente: (clienteId: string) => Promise<string | null>;
  registrador: { warn: (mensagem: string) => void };
  agora?: () => Date;
  esperaDepoisDaMudancaMs?: number;
}

interface LinhaDaPublicacao {
  demanda_id: number;
  ligada: number;
  board_id: string;
  url: string;
  enviado_em: string;
  erro: string;
  pausada: number;
}

type TipoDeVinculo = 'workspace' | 'lista' | 'etiqueta';

interface Vinculo {
  chave: string;
  idTrello: string;
  nome: string;
}

export class PublicacaoNoTrello {
  readonly #db: DatabaseSync;
  readonly #dependencias: DependenciasDaPublicacao;
  readonly #agendadas = new Map<number, NodeJS.Timeout>();
  readonly #tentativas = new Map<number, number>();
  readonly #primeiraMudanca = new Map<number, number>();
  readonly #enviando = new Set<number>();
  readonly #desligarOuvintes: (() => void)[] = [];
  #fila: Promise<void> = Promise.resolve();

  constructor(dependencias: DependenciasDaPublicacao) {
    this.#dependencias = dependencias;
    this.#db = new DatabaseSync(join(dependencias.diretorioDeDados, 'sankhya.db'));
    this.#db.exec('PRAGMA journal_mode = WAL');
    this.#db.exec(`
      CREATE TABLE IF NOT EXISTS kb_trello_publicacoes (
        demanda_id INTEGER PRIMARY KEY,
        ligada     INTEGER NOT NULL DEFAULT 0,
        board_id   TEXT    NOT NULL DEFAULT '',
        url        TEXT    NOT NULL DEFAULT '',
        enviado_em TEXT    NOT NULL DEFAULT '',
        erro       TEXT    NOT NULL DEFAULT '',
        pausada    INTEGER NOT NULL DEFAULT 0
      );

      -- workspace: escopo vazio, chave = id do cliente. lista e etiqueta: escopo = id do board.
      CREATE TABLE IF NOT EXISTS kb_trello (
        tipo      TEXT NOT NULL,
        escopo    TEXT NOT NULL,
        chave     TEXT NOT NULL,
        id_trello TEXT NOT NULL,
        nome      TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (tipo, escopo, chave)
      );
    `);
  }

  /** Passa a ouvir o kanban e publica o que estava ligado: é a publicação da abertura. */
  iniciar(): void {
    const { kanban, conta } = this.#dependencias;
    this.#desligarOuvintes.push(
      kanban.aoMudar((mudanca) => this.#aoMudarOKanban(mudanca)),
      kanban.aoMudarCadastros(() => this.#agendarTodas(this.#espera())),
      conta.aoConectar(() => this.#retomarTodas()),
    );
    this.#agendarTodas(0);
  }

  parar(): void {
    for (const desligar of this.#desligarOuvintes.splice(0)) {
      desligar();
    }
    for (const agendada of this.#agendadas.values()) {
      clearTimeout(agendada);
    }
    this.#agendadas.clear();
    this.#db.close();
  }

  situacao(demandaId: number): SituacaoDaPublicacao {
    const linha = this.#linha(demandaId);
    return {
      ligada: linha?.ligada === 1,
      url: linha?.url ?? '',
      enviadoEm: linha?.enviado_em ?? '',
      erro: linha?.erro ?? '',
      pausada: linha?.pausada === 1,
      enviando: this.#enviando.has(demandaId),
    };
  }

  /** Liga e já publica: a resposta traz o board criado, ou o erro do Trello. */
  async ligar(demandaId: number): Promise<SituacaoDaPublicacao> {
    const demanda = this.#dependencias.kanban.demanda(demandaId);
    if (demanda.clienteId === CLIENTE_INTERNO) {
      throw new PublicacaoNoTrelloInvalidaError('O quadro Interno não é publicado no Trello.');
    }
    this.#db
      .prepare(
        `INSERT INTO kb_trello_publicacoes (demanda_id, ligada) VALUES (?, 1)
         ON CONFLICT (demanda_id) DO UPDATE SET ligada = 1, pausada = 0, erro = ''`,
      )
      .run(demandaId);
    return this.publicarAgora(demandaId);
  }

  /** Para de publicar. O board continua no Trello, e religar volta a usar o mesmo. */
  desligar(demandaId: number): SituacaoDaPublicacao {
    this.#cancelarAgendada(demandaId);
    this.#db
      .prepare(
        `UPDATE kb_trello_publicacoes SET ligada = 0, erro = '', pausada = 0 WHERE demanda_id = ?`,
      )
      .run(demandaId);
    return this.situacao(demandaId);
  }

  /** Tira a pausa e publica na hora, sem esperar o minuto da mudança. */
  async publicarAgora(demandaId: number): Promise<SituacaoDaPublicacao> {
    this.#cancelarAgendada(demandaId);
    this.#db
      .prepare('UPDATE kb_trello_publicacoes SET pausada = 0 WHERE demanda_id = ?')
      .run(demandaId);
    await this.#enfileirar(demandaId);
    return this.situacao(demandaId);
  }

  // --- agenda -------------------------------------------------------------------------

  #espera(): number {
    return this.#dependencias.esperaDepoisDaMudancaMs ?? ESPERA_DEPOIS_DA_MUDANCA_MS;
  }

  #aoMudarOKanban({ demandaId, removida }: MudancaNoKanban): void {
    if (removida) {
      // O board fica no Trello; aqui some só o que apontava para o kanban que deixou de existir.
      this.#cancelarAgendada(demandaId);
      this.#db.prepare('DELETE FROM kb_trello_publicacoes WHERE demanda_id = ?').run(demandaId);
      return;
    }
    if (!this.#publicavel(demandaId)) {
      return;
    }
    const agora = Date.now();
    const primeira = this.#primeiraMudanca.get(demandaId) ?? agora;
    this.#primeiraMudanca.set(demandaId, primeira);
    const restante = primeira + ESPERA_MAXIMA_DESDE_A_PRIMEIRA_MUDANCA_MS - agora;
    this.#agendar(demandaId, Math.max(0, Math.min(this.#espera(), restante)));
  }

  #publicavel(demandaId: number): boolean {
    const linha = this.#linha(demandaId);
    return linha?.ligada === 1 && linha.pausada === 0;
  }

  #agendarTodas(espera: number): void {
    const ligadas = this.#db
      .prepare('SELECT demanda_id FROM kb_trello_publicacoes WHERE ligada = 1 AND pausada = 0')
      .all() as { demanda_id: number }[];
    for (const { demanda_id } of ligadas) {
      this.#agendar(demanda_id, espera);
    }
  }

  /** Token novo: o que o token velho pausou volta a publicar. */
  #retomarTodas(): void {
    this.#db.exec(`UPDATE kb_trello_publicacoes SET pausada = 0, erro = '' WHERE ligada = 1`);
    this.#agendarTodas(0);
  }

  /** Mudança nova reinicia a espera: as edições seguidas viram uma publicação só. */
  #agendar(demandaId: number, espera: number): void {
    this.#cancelarAgendada(demandaId);
    const agendada = setTimeout(() => {
      this.#agendadas.delete(demandaId);
      void this.#enfileirar(demandaId);
    }, espera);
    agendada.unref();
    this.#agendadas.set(demandaId, agendada);
  }

  #cancelarAgendada(demandaId: number): void {
    clearTimeout(this.#agendadas.get(demandaId));
    this.#agendadas.delete(demandaId);
  }

  /** A fila nunca fica rejeitada: uma falha inesperada não pode parar as próximas publicações. */
  #enfileirar(demandaId: number): Promise<void> {
    this.#fila = this.#fila
      .then(() => this.#publicar(demandaId))
      .catch((erro: unknown) =>
        this.#dependencias.registrador.warn(
          `Publicação do kanban ${demandaId} no Trello falhou: ${erro instanceof Error ? erro.message : String(erro)}`,
        ),
      );
    return this.#fila;
  }

  async #publicar(demandaId: number): Promise<void> {
    this.#primeiraMudanca.delete(demandaId);
    if (!this.#publicavel(demandaId)) {
      return;
    }
    this.#enviando.add(demandaId);
    try {
      await this.#sincronizar(demandaId);
      this.#tentativas.delete(demandaId);
      this.#db
        .prepare(
          `UPDATE kb_trello_publicacoes SET enviado_em = ?, erro = '', pausada = 0 WHERE demanda_id = ?`,
        )
        .run(this.#agora().toISOString(), demandaId);
    } catch (erro) {
      this.#registrarFalha(demandaId, erro);
    } finally {
      this.#enviando.delete(demandaId);
    }
  }

  /**
   * Rede e Trello fora do ar passam sozinhos: tenta de novo, esperando cada vez mais.
   * Recusa do Trello (limite do plano, permissão) repetiria igual: pausa e mostra.
   */
  #registrarFalha(demandaId: number, erro: unknown): void {
    if (erro instanceof DemandaNaoEncontradaError) {
      this.#db.prepare('DELETE FROM kb_trello_publicacoes WHERE demanda_id = ?').run(demandaId);
      return;
    }
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    this.#dependencias.registrador.warn(`Publicação do kanban ${demandaId} no Trello: ${mensagem}`);

    if (erro instanceof ErroDoTrello && erro.status === 401) {
      this.#db
        .prepare('UPDATE kb_trello_publicacoes SET pausada = 1, erro = ? WHERE ligada = 1')
        .run(MENSAGEM_DO_TOKEN_RECUSADO);
      return;
    }
    const passageiro =
      erro instanceof ErroDoTrello &&
      (erro.status === 0 || erro.status === 429 || erro.status >= 500);
    this.#db
      .prepare('UPDATE kb_trello_publicacoes SET erro = ?, pausada = ? WHERE demanda_id = ?')
      .run(mensagem.slice(0, TAMANHO_MAXIMO_DO_ERRO), passageiro ? 0 : 1, demandaId);
    if (passageiro) {
      const tentativa = (this.#tentativas.get(demandaId) ?? 0) + 1;
      this.#tentativas.set(demandaId, tentativa);
      this.#agendar(
        demandaId,
        Math.min(
          PRIMEIRA_ESPERA_DE_NOVA_TENTATIVA_MS * 2 ** (tentativa - 1),
          MAIOR_ESPERA_DE_NOVA_TENTATIVA_MS,
        ),
      );
    }
  }

  // --- sincronização ------------------------------------------------------------------

  async #sincronizar(demandaId: number): Promise<void> {
    const { kanban, conta, nomeDoCliente } = this.#dependencias;
    const demanda = kanban.demanda(demandaId);
    const cliente = await nomeDoCliente(demanda.clienteId);
    if (cliente === null) {
      throw new PublicacaoNoTrelloInvalidaError('O cliente deste kanban não existe mais.');
    }
    const trello = await conta.cliente();
    const idDoBoard = await this.#garantirDestino(trello, demanda, cliente);

    const tarefas = kanban
      .tarefasDaDemanda(demandaId)
      .filter((tarefa) => !saiDoBoard(tarefa, kanban.colunas().at(-1)!.chave, this.#agora()));
    const listas = await this.#garantirListas(trello, idDoBoard);
    const etiquetas = await this.#garantirEtiquetas(trello, idDoBoard, tarefas);
    await this.#sincronizarCards(trello, idDoBoard, tarefas, listas, etiquetas);
  }

  /** Workspace apagado no Trello responde 404 pelo vínculo velho: esquece, recria e tenta uma vez. */
  async #garantirDestino(
    trello: ClienteDoTrello,
    demanda: DemandaDoKanban,
    nomeDoCliente: string,
  ): Promise<string> {
    const idDoWorkspace = await this.#garantirWorkspace(trello, demanda.clienteId, nomeDoCliente);
    try {
      return await this.#garantirBoard(trello, demanda, idDoWorkspace);
    } catch (erro) {
      if (!(erro instanceof ErroDoTrello && erro.status === 404)) {
        throw erro;
      }
      this.#apagarVinculo('workspace', '', demanda.clienteId);
      const recriado = await this.#garantirWorkspace(trello, demanda.clienteId, nomeDoCliente);
      return this.#garantirBoard(trello, demanda, recriado);
    }
  }

  /** Workspace perdido do vínculo (banco restaurado) é reencontrado pelo nome antes de criar outro. */
  async #garantirWorkspace(
    trello: ClienteDoTrello,
    clienteId: string,
    nomeDoCliente: string,
  ): Promise<string> {
    const nome = nomeDoWorkspace(nomeDoCliente);
    const vinculo = this.#vinculo('workspace', '', clienteId);
    if (vinculo) {
      if (vinculo.nome === nome) {
        return vinculo.idTrello;
      }
      try {
        await trello.renomearWorkspace(vinculo.idTrello, nome);
        this.#gravarVinculo('workspace', '', clienteId, vinculo.idTrello, nome);
        return vinculo.idTrello;
      } catch (erro) {
        if (!(erro instanceof ErroDoTrello && erro.status === 404)) {
          throw erro;
        }
        this.#apagarVinculo('workspace', '', clienteId);
      }
    }
    const workspace =
      (await trello.workspacesDoMembro()).find((item) => item.displayName === nome) ??
      (await trello.criarWorkspace(nome));
    this.#gravarVinculo('workspace', '', clienteId, workspace.id, nome);
    return workspace.id;
  }

  /** Board apagado no Trello é criado de novo; renomear o projeto renomeia o board. */
  async #garantirBoard(
    trello: ClienteDoTrello,
    demanda: DemandaDoKanban,
    idDoWorkspace: string,
  ): Promise<string> {
    const nome = demanda.projetoId ? demanda.nome : NOME_DO_BOARD_SEM_PROJETO;
    const idAtual = this.#linha(demanda.id)?.board_id;
    if (idAtual) {
      try {
        const board = await trello.board(idAtual);
        if (board.closed) {
          throw new PublicacaoNoTrelloInvalidaError(
            'O board deste kanban está arquivado no Trello: desarquive para voltar a publicar, ou pare de publicar.',
          );
        }
        if (board.name !== nome) {
          await trello.renomearBoard(board.id, nome);
        }
        return board.id;
      } catch (erro) {
        if (!(erro instanceof ErroDoTrello && erro.status === 404)) {
          throw erro;
        }
        this.#db.prepare('DELETE FROM kb_trello WHERE escopo = ?').run(idAtual);
      }
    }
    // Dois projetos com o mesmo nome não podem cair no mesmo board.
    const deOutrosKanbans = new Set(
      (
        this.#db
          .prepare(
            `SELECT board_id FROM kb_trello_publicacoes WHERE demanda_id <> ? AND board_id <> ''`,
          )
          .all(demanda.id) as { board_id: string }[]
      ).map((linha) => linha.board_id),
    );
    const board =
      (await trello.boardsDoWorkspace(idDoWorkspace)).find(
        (item) => item.name === nome && !deOutrosKanbans.has(item.id),
      ) ?? (await trello.criarBoard(nome, idDoWorkspace, AVISO_DO_BOARD));
    this.#db
      .prepare('UPDATE kb_trello_publicacoes SET board_id = ?, url = ? WHERE demanda_id = ?')
      .run(board.id, board.url, demanda.id);
    return board.id;
  }

  /** Uma lista por coluna, na ordem das colunas. Coluna excluída no hub arquiva a lista. */
  async #garantirListas(trello: ClienteDoTrello, idDoBoard: string): Promise<Map<string, string>> {
    const colunas = this.#dependencias.kanban.colunas();
    const doTrello = await trello.listas(idDoBoard);
    const porId = new Map(doTrello.map((lista) => [lista.id, lista]));
    const usadas = new Set<string>();
    const resultado = new Map<string, string>();

    for (const [indice, coluna] of colunas.entries()) {
      const posicao = posicaoNoTrello(indice);
      const idVinculado = this.#vinculo('lista', idDoBoard, coluna.chave)?.idTrello;
      let lista =
        (idVinculado ? porId.get(idVinculado) : undefined) ??
        doTrello.find((item) => item.name === coluna.nome && !usadas.has(item.id));
      if (!lista) {
        lista = await trello.criarLista(idDoBoard, coluna.nome, posicao);
      } else if (lista.name !== coluna.nome || lista.pos !== posicao || lista.closed) {
        await trello.alterarLista(lista.id, { name: coluna.nome, pos: posicao, closed: false });
      }
      usadas.add(lista.id);
      this.#gravarVinculo('lista', idDoBoard, coluna.chave, lista.id, coluna.nome);
      resultado.set(coluna.chave, lista.id);
    }

    for (const vinculo of this.#vinculos('lista', idDoBoard)) {
      if (resultado.has(vinculo.chave)) {
        continue;
      }
      if (porId.get(vinculo.idTrello)?.closed === false) {
        await trello.arquivarLista(vinculo.idTrello);
      }
      this.#apagarVinculo('lista', idDoBoard, vinculo.chave);
    }
    return resultado;
  }

  /** Etiqueta apagada no Trello volta; renomear o tipo no hub renomeia a etiqueta. */
  async #garantirEtiquetas(
    trello: ClienteDoTrello,
    idDoBoard: string,
    tarefas: TarefaDoKanban[],
  ): Promise<Map<string, string>> {
    const doTrello = await trello.etiquetas(idDoBoard);
    const resultado = new Map<string, string>();
    for (const desejada of etiquetasDesejadas(tarefas, this.#dependencias.kanban.tipos())) {
      const idVinculado = this.#vinculo('etiqueta', idDoBoard, desejada.chave)?.idTrello;
      let etiqueta =
        doTrello.find((item) => item.id === idVinculado) ??
        doTrello.find((item) => item.name === desejada.nome && item.color === desejada.cor);
      if (!etiqueta) {
        etiqueta = await trello.criarEtiqueta(idDoBoard, desejada.nome, desejada.cor);
      } else if (etiqueta.name !== desejada.nome) {
        await trello.renomearEtiqueta(etiqueta.id, desejada.nome);
      }
      this.#gravarVinculo('etiqueta', idDoBoard, desejada.chave, etiqueta.id, desejada.nome);
      resultado.set(desejada.chave, etiqueta.id);
    }
    return resultado;
  }

  async #sincronizarCards(
    trello: ClienteDoTrello,
    idDoBoard: string,
    tarefas: TarefaDoKanban[],
    listas: Map<string, string>,
    etiquetas: Map<string, string>,
  ): Promise<void> {
    const [cards, checklists] = await Promise.all([
      trello.cards(idDoBoard),
      trello.checklists(idDoBoard),
    ]);
    const porTarefa = new Map<number, CardDoTrello>();
    const copias: CardDoTrello[] = [];
    for (const card of cards) {
      const id = idDaTarefaNoCard(card.desc);
      if (id === null) {
        continue;
      }
      if (porTarefa.has(id)) {
        copias.push(card);
      } else {
        porTarefa.set(id, card);
      }
    }
    const etiquetasDoHub = new Set(
      this.#vinculos('etiqueta', idDoBoard).map((vinculo) => vinculo.idTrello),
    );

    for (const tarefa of tarefas) {
      const existente = porTarefa.get(tarefa.id);
      const desejado = this.#cardDesejado(tarefa, listas, etiquetas, existente, etiquetasDoHub);
      const card = existente ?? (await trello.criarCard(desejado));
      if (existente && !mesmoCard(existente, desejado)) {
        await trello.alterarCard(existente.id, desejado);
      }
      const doCard = checklists.filter(
        (checklist) => checklist.idCard === card.id && checklist.name === NOME_DO_CHECKLIST,
      );
      await this.#sincronizarChecklist(trello, card.id, tarefa, doCard);
    }

    // Card copiado no Trello leva o marcador junto: a cópia sai, fica só um card por tarefa.
    const noBoard = new Set(tarefas.map((tarefa) => tarefa.id));
    const sobrando = [
      ...[...porTarefa].filter(([idDaTarefa]) => !noBoard.has(idDaTarefa)).map(([, card]) => card),
      ...copias,
    ];
    for (const card of sobrando.filter((item) => !item.closed)) {
      await trello.alterarCard(card.id, { closed: true });
    }
  }

  /** As etiquetas do card: as do hub calculadas aqui, mais as que alguém pôs à mão. */
  #cardDesejado(
    tarefa: TarefaDoKanban,
    listas: Map<string, string>,
    etiquetas: Map<string, string>,
    existente: CardDoTrello | undefined,
    etiquetasDoHub: Set<string>,
  ): DadosDoCard {
    const manuais = (existente?.idLabels ?? []).filter((id) => !etiquetasDoHub.has(id));
    const doHub = [etiquetas.get(chaveDaPrioridade(tarefa)), etiquetas.get(chaveDoTipo(tarefa))];
    return {
      name: tarefa.titulo,
      desc: descricaoDoCard(tarefa),
      idList: listas.get(tarefa.estado)!,
      pos: posicaoNoTrello(tarefa.ordem),
      idLabels: [...manuais, ...doHub.filter((id): id is string => Boolean(id))],
      closed: false,
    };
  }

  /** Checklist diferente é refeito inteiro: mais simples que casar item a item. */
  async #sincronizarChecklist(
    trello: ClienteDoTrello,
    idDoCard: string,
    tarefa: TarefaDoKanban,
    doCard: ChecklistDoTrello[],
  ): Promise<void> {
    const igual = doCard.length <= 1 && mesmaLista(tarefa.checklist, doCard[0]?.checkItems ?? []);
    if (igual) {
      return;
    }
    for (const checklist of doCard) {
      await trello.excluirChecklist(checklist.id);
    }
    if (!tarefa.checklist.length) {
      return;
    }
    const checklist = await trello.criarChecklist(idDoCard, NOME_DO_CHECKLIST);
    for (const item of tarefa.checklist) {
      await trello.adicionarItemAoChecklist(checklist.id, item.texto, item.feito);
    }
  }

  // --- banco --------------------------------------------------------------------------

  #agora(): Date {
    return this.#dependencias.agora?.() ?? new Date();
  }

  #linha(demandaId: number): LinhaDaPublicacao | undefined {
    return this.#db
      .prepare('SELECT * FROM kb_trello_publicacoes WHERE demanda_id = ?')
      .get(demandaId) as LinhaDaPublicacao | undefined;
  }

  #vinculo(tipo: TipoDeVinculo, escopo: string, chave: string): Vinculo | undefined {
    return this.#vinculos(tipo, escopo).find((vinculo) => vinculo.chave === chave);
  }

  #vinculos(tipo: TipoDeVinculo, escopo: string): Vinculo[] {
    return this.#db
      .prepare(
        'SELECT chave, id_trello AS idTrello, nome FROM kb_trello WHERE tipo = ? AND escopo = ?',
      )
      .all(tipo, escopo) as unknown as Vinculo[];
  }

  #gravarVinculo(
    tipo: TipoDeVinculo,
    escopo: string,
    chave: string,
    idTrello: string,
    nome: string,
  ): void {
    this.#db
      .prepare(
        `INSERT INTO kb_trello (tipo, escopo, chave, id_trello, nome) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (tipo, escopo, chave) DO UPDATE SET id_trello = excluded.id_trello,
           nome = excluded.nome`,
      )
      .run(tipo, escopo, chave, idTrello, nome);
  }

  #apagarVinculo(tipo: TipoDeVinculo, escopo: string, chave: string): void {
    this.#db
      .prepare('DELETE FROM kb_trello WHERE tipo = ? AND escopo = ? AND chave = ?')
      .run(tipo, escopo, chave);
  }
}

function mesmoCard(atual: CardDoTrello, desejado: DadosDoCard): boolean {
  const etiquetas = (ids: string[]) => [...ids].sort().join(',');
  return (
    atual.name === desejado.name &&
    mesmoTexto(atual.desc, desejado.desc) &&
    atual.idList === desejado.idList &&
    atual.pos === desejado.pos &&
    atual.closed === desejado.closed &&
    etiquetas(atual.idLabels) === etiquetas(desejado.idLabels)
  );
}

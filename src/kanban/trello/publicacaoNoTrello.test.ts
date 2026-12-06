import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, describe, it } from 'node:test';
import { KanbanDosProjetos } from '../kanbanDosProjetos.ts';
import { ContaDoTrello, type CofreDoTrello, type SegredoDoTrello } from './contaDoTrello.ts';
import { descricaoDoCard, idDaTarefaNoCard } from './conteudoDoCard.ts';
import { PublicacaoNoTrello } from './publicacaoNoTrello.ts';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const PROJETO = '22222222-2222-4222-8222-222222222222';
const TOKEN_BOM = 'tokenbom';

const pasta = mkdtempSync(join(tmpdir(), 'hub-snk-trello-'));
after(() => rmSync(pasta, { recursive: true, force: true }));

type Objeto = Record<string, unknown> & { id: string };

/** O pedaço da API do Trello que a publicação usa, em memória. */
class TrelloFalso {
  readonly organizacoes: Objeto[] = [];
  readonly boards: Objeto[] = [];
  readonly listas: Objeto[] = [];
  readonly etiquetas: Objeto[] = [];
  readonly cards: Objeto[] = [];
  readonly checklists: (Objeto & { checkItems: Objeto[] })[] = [];
  escritas = 0;
  /** Status que a próxima requisição devolve, para simular falhas. */
  falharCom: number | null = null;
  #proximo = 1;

  readonly buscar = (async (entrada: URL | string, init?: RequestInit) => {
    const endereco = new URL(String(entrada));
    const metodo = init?.method ?? 'GET';
    if (this.falharCom !== null) {
      return new Response(JSON.stringify({ message: 'falha simulada' }), {
        status: this.falharCom,
      });
    }
    if (endereco.searchParams.get('token') !== TOKEN_BOM) {
      return new Response('invalid token', { status: 401 });
    }
    if (metodo !== 'GET') this.escritas += 1;
    const p = Object.fromEntries(endereco.searchParams);
    const resultado = this.#tratar(metodo, endereco.pathname.replace('/1', ''), p);
    return resultado === undefined
      ? new Response('not found', { status: 404 })
      : new Response(JSON.stringify(resultado), { status: 200 });
  }) as typeof fetch;

  #id(): string {
    return `t${this.#proximo++}`;
  }

  #tratar(metodo: string, caminho: string, p: Record<string, string>): unknown {
    const [, recurso, id, sub, subsub] = caminho.split('/');
    const rota = `${metodo} /${recurso}${id ? '/:id' : ''}${sub ? `/${sub}` : ''}${subsub ? `/${subsub}` : ''}`;
    const achar = (lista: Objeto[]) => lista.find((item) => item.id === id);
    switch (rota) {
      case 'GET /members/:id':
        return { id: 'm1', username: 'carlos', fullName: 'Carlos' };
      case 'GET /members/:id/organizations':
        return this.organizacoes;
      case 'POST /organizations':
        return this.#criar(this.organizacoes, { displayName: p.displayName });
      case 'PUT /organizations/:id':
        return this.#alterar(achar(this.organizacoes), { displayName: p.displayName });
      case 'GET /organizations/:id/boards':
        return (
          achar(this.organizacoes) &&
          this.boards.filter((board) => board.idOrganization === id && !board.closed)
        );
      case 'POST /boards': {
        const board = this.#criar(this.boards, {
          name: p.name,
          idOrganization: p.idOrganization,
          desc: p.desc,
          closed: false,
        });
        board.url = `https://trello.com/b/${board.id}`;
        return board;
      }
      case 'GET /boards/:id':
        return achar(this.boards);
      case 'PUT /boards/:id':
        return this.#alterar(achar(this.boards), { name: p.name });
      case 'GET /boards/:id/lists':
        return achar(this.boards) && this.listas.filter((lista) => lista.idBoard === id);
      case 'POST /lists':
        return this.#criar(this.listas, {
          idBoard: p.idBoard,
          name: p.name,
          pos: Number(p.pos),
          closed: false,
        });
      case 'PUT /lists/:id':
        return this.#alterar(achar(this.listas), {
          name: p.name,
          pos: Number(p.pos),
          closed: p.closed === 'true',
        });
      case 'PUT /lists/:id/closed':
        return this.#alterar(achar(this.listas), { closed: true });
      case 'GET /boards/:id/labels':
        return this.etiquetas.filter((etiqueta) => etiqueta.idBoard === id);
      case 'POST /labels':
        return this.#criar(this.etiquetas, { idBoard: p.idBoard, name: p.name, color: p.color });
      case 'PUT /labels/:id':
        return this.#alterar(achar(this.etiquetas), { name: p.name });
      case 'GET /boards/:id/cards/all':
        return this.cards.filter((card) => this.#listaDoCard(card)?.idBoard === id);
      case 'POST /cards':
        return this.#criar(this.cards, this.#dadosDoCard(p));
      case 'PUT /cards/:id':
        return this.#alterar(achar(this.cards), this.#dadosDoCard(p));
      case 'GET /boards/:id/checklists':
        return this.checklists.filter((checklist) =>
          this.cards.some(
            (card) => card.id === checklist.idCard && this.#listaDoCard(card)?.idBoard === id,
          ),
        );
      case 'POST /checklists': {
        const checklist = { id: this.#id(), idCard: p.idCard, name: p.name, checkItems: [] };
        this.checklists.push(checklist);
        return checklist;
      }
      case 'POST /checklists/:id/checkItems': {
        const checklist = this.checklists.find((item) => item.id === id)!;
        const item = {
          id: this.#id(),
          name: p.name,
          state: p.checked === 'true' ? 'complete' : 'incomplete',
          pos: checklist.checkItems.length + 1,
        };
        checklist.checkItems.push(item);
        return item;
      }
      case 'DELETE /checklists/:id':
        this.checklists.splice(
          this.checklists.findIndex((item) => item.id === id),
          1,
        );
        return {};
      default:
        throw new Error(`Rota não simulada: ${rota}`);
    }
  }

  #listaDoCard(card: Objeto): Objeto | undefined {
    return this.listas.find((lista) => lista.id === card.idList);
  }

  #dadosDoCard(p: Record<string, string>): Record<string, unknown> {
    const dados: Record<string, unknown> = {};
    if (p.name !== undefined) dados.name = p.name;
    if (p.desc !== undefined) dados.desc = p.desc;
    if (p.idList !== undefined) dados.idList = p.idList;
    if (p.pos !== undefined) dados.pos = Number(p.pos);
    if (p.idLabels !== undefined) dados.idLabels = p.idLabels ? p.idLabels.split(',') : [];
    if (p.closed !== undefined) dados.closed = p.closed === 'true';
    return dados;
  }

  #criar(lista: Objeto[], dados: Record<string, unknown>): Objeto {
    const objeto = { idLabels: [], ...dados, id: this.#id() };
    lista.push(objeto);
    return objeto;
  }

  #alterar(objeto: Objeto | undefined, dados: Record<string, unknown>): Objeto | undefined {
    return objeto && Object.assign(objeto, dados);
  }

  cardsAbertos(): Objeto[] {
    return this.cards.filter((card) => !card.closed);
  }
}

class CofreFalso implements CofreDoTrello {
  segredo: SegredoDoTrello | null = { token: TOKEN_BOM, usuario: 'carlos' };
  async ler() {
    return this.segredo;
  }
  async gravar(segredo: SegredoDoTrello) {
    this.segredo = segredo;
  }
  async remover() {
    this.segredo = null;
  }
}

function montar(opcoes: { agora?: () => Date; espera?: number; dados?: string } = {}) {
  const dados = opcoes.dados ?? mkdtempSync(join(pasta, 'dados-'));
  const trello = new TrelloFalso();
  const cofre = new CofreFalso();
  const kanban = new KanbanDosProjetos(dados);
  const conta = new ContaDoTrello('chave', cofre, trello.buscar);
  const avisos: string[] = [];
  const nomes = new Map([[CLIENTE, 'Acme']]);
  const publicacao = new PublicacaoNoTrello({
    diretorioDeDados: dados,
    kanban,
    conta,
    nomeDoCliente: async (id) => nomes.get(id) ?? null,
    registrador: { warn: (mensagem) => avisos.push(mensagem) },
    ...(opcoes.agora ? { agora: opcoes.agora } : {}),
    esperaDepoisDaMudancaMs: opcoes.espera ?? 60_000,
  });
  const demanda = kanban.criarDemanda(CLIENTE, { projetoId: PROJETO, nome: 'Implantação' });
  after(() => {
    publicacao.parar();
    kanban.close();
  });
  return { dados, trello, cofre, kanban, conta, publicacao, demanda, nomes, avisos };
}

describe('PublicacaoNoTrello', () => {
  it('cria workspace do cliente, board do projeto, listas, etiquetas e cards', async () => {
    const { trello, kanban, publicacao, demanda } = montar();
    const tarefa = kanban.criarTarefa(demanda.id, {
      titulo: 'Criar campo AD_X',
      descricao: 'Na TGFPAR',
      criteriosDeAceite: 'Campo visível na tela',
      prioridade: 'alta',
      tipo: 'dados',
      estimativaHoras: 4,
      notas: 'interna',
      checklist: [
        { texto: 'Criar', feito: true },
        { texto: 'Testar', feito: false },
      ],
    });

    const situacao = await publicacao.ligar(demanda.id);

    assert.equal(situacao.erro, '');
    assert.equal(situacao.ligada, true);
    assert.ok(situacao.enviadoEm);
    assert.deepEqual(
      trello.organizacoes.map((item) => item.displayName),
      ['HUB - Acme'],
    );
    assert.equal(trello.boards[0]!.name, 'Implantação');
    assert.equal(situacao.url, trello.boards[0]!.url);
    assert.deepEqual(
      trello.listas.map((lista) => lista.name),
      kanban.colunas().map((coluna) => coluna.nome),
    );
    const [card] = trello.cards;
    assert.equal(card!.name, 'Criar campo AD_X');
    assert.match(String(card!.desc), /Na TGFPAR/);
    assert.match(String(card!.desc), /Critérios de aceite\*\*\nCampo visível na tela/);
    assert.match(String(card!.desc), new RegExp(`hub:${tarefa.id}$`));
    assert.doesNotMatch(String(card!.desc), /interna/);
    const nomesDasEtiquetas = (card!.idLabels as string[]).map(
      (id) => trello.etiquetas.find((etiqueta) => etiqueta.id === id)!.name,
    );
    assert.deepEqual(nomesDasEtiquetas.sort(), ['Dados', 'Prioridade alta']);
    assert.deepEqual(
      trello.checklists[0]!.checkItems.map((item) => [item.name, item.state]),
      [
        ['Criar', 'complete'],
        ['Testar', 'incomplete'],
      ],
    );
  });

  it('republicar sem mudança não escreve nada no Trello', async () => {
    const { trello, kanban, publicacao, demanda } = montar();
    kanban.criarTarefa(demanda.id, { titulo: 'A', checklist: [{ texto: 'x', feito: false }] });
    await publicacao.ligar(demanda.id);
    trello.escritas = 0;

    await publicacao.publicarAgora(demanda.id);

    assert.equal(trello.escritas, 0);
  });

  it('desfaz o que mudou no Trello e mantém a etiqueta posta à mão', async () => {
    const { trello, kanban, publicacao, demanda } = montar();
    kanban.criarTarefa(demanda.id, { titulo: 'A' });
    await publicacao.ligar(demanda.id);
    const card = trello.cards[0]!;
    const manual = {
      id: 'manual',
      idBoard: trello.boards[0]!.id,
      name: 'Cliente',
      color: 'purple',
    };
    trello.etiquetas.push(manual);
    card.name = 'Renomeado no Trello';
    card.idList = trello.listas.at(-1)!.id;
    card.idLabels = [...(card.idLabels as string[]), 'manual'];

    await publicacao.publicarAgora(demanda.id);

    assert.equal(card.name, 'A');
    assert.equal(card.idList, trello.listas[0]!.id);
    assert.ok((card.idLabels as string[]).includes('manual'));
  });

  it('arquiva o card da tarefa removida e o da concluída há mais de 30 dias', async () => {
    let agora = new Date();
    const { trello, kanban, publicacao, demanda } = montar({ agora: () => agora });
    const removida = kanban.criarTarefa(demanda.id, { titulo: 'Removida' });
    const concluida = kanban.criarTarefa(demanda.id, { titulo: 'Concluída' });
    kanban.moverTarefa(concluida.id, kanban.colunas().at(-1)!.chave, 0);
    await publicacao.ligar(demanda.id);
    assert.equal(trello.cardsAbertos().length, 2);

    kanban.removerTarefa(removida.id);
    await publicacao.publicarAgora(demanda.id);
    assert.deepEqual(
      trello.cardsAbertos().map((card) => card.name),
      ['Concluída'],
    );

    agora = new Date(agora.getTime() + 31 * 86_400_000);
    await publicacao.publicarAgora(demanda.id);
    assert.equal(trello.cardsAbertos().length, 0);
    assert.equal(trello.cards.length, 2, 'arquiva, nunca exclui');
  });

  it('banco sem os vínculos reencontra workspace, board e cards sem duplicar', async () => {
    const { dados, trello, kanban, publicacao, demanda } = montar();
    kanban.criarTarefa(demanda.id, { titulo: 'A' });
    await publicacao.ligar(demanda.id);
    const banco = new DatabaseSync(join(dados, 'sankhya.db'));
    banco.exec("DELETE FROM kb_trello; UPDATE kb_trello_publicacoes SET board_id = ''");
    banco.close();

    await publicacao.publicarAgora(demanda.id);

    assert.equal(trello.organizacoes.length, 1);
    assert.equal(trello.boards.length, 1);
    assert.equal(trello.cards.length, 1);
    assert.equal(trello.listas.length, kanban.colunas().length);
  });

  it('renomear projeto, cliente e coluna renomeia board, workspace e lista', async () => {
    const { trello, kanban, publicacao, demanda, nomes } = montar();
    await publicacao.ligar(demanda.id);
    kanban.alterarDemanda(demanda.id, { nome: 'Fase 2' });
    nomes.set(CLIENTE, 'Acme SA');
    kanban.renomearColuna('backlog', 'Ideias');

    await publicacao.publicarAgora(demanda.id);

    assert.equal(trello.boards[0]!.name, 'Fase 2');
    assert.equal(trello.organizacoes[0]!.displayName, 'HUB - Acme SA');
    assert.equal(trello.listas[0]!.name, 'Ideias');
  });

  it('kanban sem projeto vira o board Geral', async () => {
    const { trello, kanban, publicacao } = montar();
    const semProjeto = kanban.criarDemanda(CLIENTE, { projetoId: '', nome: 'Kanban' });

    await publicacao.ligar(semProjeto.id);

    assert.equal(trello.boards[0]!.name, 'Geral');
  });

  it('recusa publicar o quadro Interno', async () => {
    const { kanban, publicacao } = montar();
    const interno = kanban.criarDemanda('', { projetoId: '', nome: 'Interno' });

    await assert.rejects(publicacao.ligar(interno.id), /Interno não é publicado/);
  });

  it('recusa do Trello pausa o kanban com a mensagem da API; token recusado pausa todos', async () => {
    const { trello, cofre, publicacao, demanda, kanban } = montar();
    const outra = kanban.criarDemanda(CLIENTE, {
      projetoId: '44444444-4444-4444-8444-444444444444',
      nome: 'Outro',
    });
    await publicacao.ligar(outra.id);

    trello.falharCom = 403;
    const recusada = await publicacao.ligar(demanda.id);
    assert.equal(recusada.pausada, true);
    assert.match(recusada.erro, /Trello \(403\): falha simulada/);

    trello.falharCom = null;
    cofre.segredo = { token: 'revogado', usuario: 'carlos' };
    await publicacao.publicarAgora(outra.id);
    assert.equal(publicacao.situacao(outra.id).pausada, true);
    assert.match(publicacao.situacao(demanda.id).erro, /recusou o token/);
  });

  it('Trello fora do ar não pausa: tenta de novo sozinho', async () => {
    const { trello, publicacao, demanda } = montar();
    trello.falharCom = 503;

    const situacao = await publicacao.ligar(demanda.id);

    assert.equal(situacao.pausada, false);
    assert.match(situacao.erro, /503/);
  });

  it('publica sozinho depois da espera que segue a mudança', async () => {
    const { trello, kanban, publicacao, demanda } = montar({ espera: 20 });
    await publicacao.ligar(demanda.id);
    publicacao.iniciar();

    kanban.criarTarefa(demanda.id, { titulo: 'Nova' });
    await new Promise((pronto) => setTimeout(pronto, 150));

    assert.deepEqual(
      trello.cardsAbertos().map((card) => card.name),
      ['Nova'],
    );
  });

  it('workspace apagado no Trello é recriado com o board', async () => {
    const { trello, publicacao, demanda } = montar();
    await publicacao.ligar(demanda.id);
    trello.organizacoes.splice(0);
    trello.boards.splice(0);

    const situacao = await publicacao.publicarAgora(demanda.id);

    assert.equal(situacao.erro, '');
    assert.equal(trello.organizacoes.length, 1);
    assert.equal(trello.boards.length, 1);
  });

  it('board arquivado no Trello pausa com aviso em vez de publicar nele', async () => {
    const { trello, publicacao, demanda } = montar();
    await publicacao.ligar(demanda.id);
    trello.boards[0]!.closed = true;

    const situacao = await publicacao.publicarAgora(demanda.id);

    assert.equal(situacao.pausada, true);
    assert.match(situacao.erro, /arquivado/);
  });

  it('cópia de card feita no Trello é arquivada', async () => {
    const { trello, kanban, publicacao, demanda } = montar();
    kanban.criarTarefa(demanda.id, { titulo: 'A' });
    await publicacao.ligar(demanda.id);
    trello.cards.push({ ...trello.cards[0]!, id: 'copia' });

    await publicacao.publicarAgora(demanda.id);

    assert.equal(trello.cardsAbertos().length, 1);
  });

  it('descrição longa é cortada antes do marcador, dentro do limite do Trello', () => {
    const tarefa = {
      id: 7,
      descricao: 'x'.repeat(15_000),
      criteriosDeAceite: 'y'.repeat(5_000),
    } as Parameters<typeof descricaoDoCard>[0];

    const descricao = descricaoDoCard(tarefa);

    assert.ok(descricao.length <= 16_384);
    assert.equal(idDaTarefaNoCard(descricao), 7);
  });

  it('dois projetos com o mesmo nome ganham boards separados', async () => {
    const { trello, kanban, publicacao, demanda } = montar();
    const homonimo = kanban.criarDemanda(CLIENTE, {
      projetoId: '55555555-5555-4555-8555-555555555555',
      nome: demanda.nome,
    });

    await publicacao.ligar(demanda.id);
    await publicacao.ligar(homonimo.id);

    assert.equal(trello.boards.length, 2);
  });

  it('desligado não publica, e o board continua no Trello', async () => {
    const { trello, kanban, publicacao, demanda } = montar({ espera: 10 });
    await publicacao.ligar(demanda.id);
    publicacao.iniciar();

    publicacao.desligar(demanda.id);
    kanban.criarTarefa(demanda.id, { titulo: 'Nova' });
    await new Promise((pronto) => setTimeout(pronto, 80));

    assert.equal(trello.cards.length, 0);
    assert.equal(trello.boards.length, 1);
    assert.equal(publicacao.situacao(demanda.id).ligada, false);
  });
});

/**
 * Chamadas à API REST do Trello que a publicação do kanban usa, e só elas.
 *
 * A chave da API é do aplicativo HUB SNK e não é segredo; o token é do usuário e vem do
 * cofre do desktop. O Trello aceita 100 requisições a cada 10 s por token: o cliente
 * espera sozinho quando chega perto disso, para a publicação não precisar contar.
 */

const ENDERECO_DA_API = 'https://api.trello.com/1';
const JANELA_DO_LIMITE_MS = 10_000;
/* Abaixo dos 100 do Trello: sobra para o usuário mexer no Trello com o mesmo token. */
const REQUISICOES_POR_JANELA = 80;
const ESPERA_DEPOIS_DO_429_MS = 10_000;
/* Chave saturada por outras instalações não pode prender a fila: desiste e tenta mais tarde. */
const TENTATIVAS_NO_429 = 3;
const PRAZO_DA_REQUISICAO_MS = 30_000;

/** O Trello respondeu com erro. `status` 0 é falha de rede, antes de qualquer resposta. */
export class ErroDoTrello extends Error {
  readonly status: number;

  constructor(mensagem: string, status: number) {
    super(mensagem);
    this.name = 'ErroDoTrello';
    this.status = status;
  }
}

export interface MembroDoTrello {
  id: string;
  username: string;
  fullName: string;
}

export interface WorkspaceDoTrello {
  id: string;
  displayName: string;
}

export interface BoardDoTrello {
  id: string;
  name: string;
  url: string;
  closed: boolean;
}

export interface ListaDoTrello {
  id: string;
  name: string;
  pos: number;
  closed: boolean;
}

export interface EtiquetaDoTrello {
  id: string;
  name: string;
  color: string | null;
}

export interface CardDoTrello {
  id: string;
  name: string;
  desc: string;
  idList: string;
  pos: number;
  idLabels: string[];
  closed: boolean;
}

export interface ItemDoChecklistDoTrello {
  name: string;
  state: 'complete' | 'incomplete';
  pos: number;
}

export interface ChecklistDoTrello {
  id: string;
  idCard: string;
  name: string;
  checkItems: ItemDoChecklistDoTrello[];
}

export interface DadosDoCard {
  name: string;
  desc: string;
  idList: string;
  pos: number;
  idLabels: string[];
  closed: boolean;
}

type Parametros = Record<string, string | number | boolean>;

export type BuscarNaRede = typeof fetch;

export class ClienteDoTrello {
  readonly #chave: string;
  readonly #token: string;
  readonly #buscar: BuscarNaRede;
  readonly #esperar: (ms: number) => Promise<void>;
  readonly #enviadas: number[] = [];

  constructor(
    chave: string,
    token: string,
    buscar: BuscarNaRede = fetch,
    esperar: (ms: number) => Promise<void> = (ms) =>
      new Promise((pronto) => setTimeout(pronto, ms)),
  ) {
    this.#chave = chave;
    this.#token = token;
    this.#buscar = buscar;
    this.#esperar = esperar;
  }

  membroAtual(): Promise<MembroDoTrello> {
    return this.#chamar('GET', '/members/me', { fields: 'username,fullName' });
  }

  workspacesDoMembro(): Promise<WorkspaceDoTrello[]> {
    return this.#chamar('GET', '/members/me/organizations', { fields: 'displayName' });
  }

  criarWorkspace(nome: string): Promise<WorkspaceDoTrello> {
    return this.#chamar('POST', '/organizations', { displayName: nome });
  }

  renomearWorkspace(id: string, nome: string): Promise<WorkspaceDoTrello> {
    return this.#chamar('PUT', `/organizations/${id}`, { displayName: nome });
  }

  boardsDoWorkspace(id: string): Promise<BoardDoTrello[]> {
    return this.#chamar('GET', `/organizations/${id}/boards`, {
      filter: 'open',
      fields: 'name,url,closed',
    });
  }

  /** Board privado e sem as listas padrão do Trello: as listas são as colunas do hub. */
  criarBoard(nome: string, idWorkspace: string, descricao: string): Promise<BoardDoTrello> {
    return this.#chamar('POST', '/boards', {
      name: nome,
      idOrganization: idWorkspace,
      desc: descricao,
      defaultLists: false,
      defaultLabels: false,
      prefs_permissionLevel: 'private',
    });
  }

  board(id: string): Promise<BoardDoTrello> {
    return this.#chamar('GET', `/boards/${id}`, { fields: 'name,url,closed' });
  }

  renomearBoard(id: string, nome: string): Promise<BoardDoTrello> {
    return this.#chamar('PUT', `/boards/${id}`, { name: nome });
  }

  listas(idBoard: string): Promise<ListaDoTrello[]> {
    return this.#chamar('GET', `/boards/${idBoard}/lists`, {
      filter: 'all',
      fields: 'name,pos,closed',
    });
  }

  criarLista(idBoard: string, nome: string, posicao: number): Promise<ListaDoTrello> {
    return this.#chamar('POST', '/lists', { idBoard, name: nome, pos: posicao });
  }

  alterarLista(
    id: string,
    dados: { name: string; pos: number; closed: boolean },
  ): Promise<ListaDoTrello> {
    return this.#chamar('PUT', `/lists/${id}`, dados);
  }

  arquivarLista(id: string): Promise<ListaDoTrello> {
    return this.#chamar('PUT', `/lists/${id}/closed`, { value: true });
  }

  etiquetas(idBoard: string): Promise<EtiquetaDoTrello[]> {
    return this.#chamar('GET', `/boards/${idBoard}/labels`, { fields: 'name,color', limit: 1000 });
  }

  criarEtiqueta(idBoard: string, nome: string, cor: string): Promise<EtiquetaDoTrello> {
    return this.#chamar('POST', '/labels', { idBoard, name: nome, color: cor });
  }

  renomearEtiqueta(id: string, nome: string): Promise<EtiquetaDoTrello> {
    return this.#chamar('PUT', `/labels/${id}`, { name: nome });
  }

  /** Inclui os arquivados: é o que impede recriar o card de uma tarefa já arquivada. */
  cards(idBoard: string): Promise<CardDoTrello[]> {
    return this.#chamar('GET', `/boards/${idBoard}/cards/all`, {
      fields: 'name,desc,idList,pos,idLabels,closed',
    });
  }

  checklists(idBoard: string): Promise<ChecklistDoTrello[]> {
    return this.#chamar('GET', `/boards/${idBoard}/checklists`, {
      fields: 'name,idCard',
      checkItem_fields: 'name,state,pos',
    });
  }

  criarCard(dados: DadosDoCard): Promise<CardDoTrello> {
    return this.#chamar('POST', '/cards', this.#parametrosDoCard(dados));
  }

  alterarCard(id: string, dados: Partial<DadosDoCard>): Promise<CardDoTrello> {
    return this.#chamar('PUT', `/cards/${id}`, this.#parametrosDoCard(dados));
  }

  criarChecklist(idCard: string, nome: string): Promise<ChecklistDoTrello> {
    return this.#chamar('POST', '/checklists', { idCard, name: nome });
  }

  async adicionarItemAoChecklist(idChecklist: string, nome: string, feito: boolean): Promise<void> {
    await this.#chamar('POST', `/checklists/${idChecklist}/checkItems`, {
      name: nome,
      checked: feito,
      pos: 'bottom',
    });
  }

  async excluirChecklist(id: string): Promise<void> {
    await this.#chamar('DELETE', `/checklists/${id}`, {});
  }

  /* `idLabels` vazio vai como texto vazio: é como o Trello entende "sem etiqueta". */
  #parametrosDoCard(dados: Partial<DadosDoCard>): Parametros {
    const { idLabels, ...resto } = dados;
    const parametros: Parametros = { ...resto };
    if (idLabels) {
      parametros.idLabels = idLabels.join(',');
    }
    return parametros;
  }

  async #chamar<T>(
    metodo: string,
    caminho: string,
    parametros: Parametros,
    tentativa = 1,
  ): Promise<T> {
    await this.#respeitarLimite();
    const endereco = new URL(`${ENDERECO_DA_API}${caminho}`);
    for (const [nome, valor] of Object.entries({
      ...parametros,
      key: this.#chave,
      token: this.#token,
    })) {
      endereco.searchParams.set(nome, String(valor));
    }

    let resposta: Response;
    try {
      resposta = await this.#buscar(endereco, {
        method: metodo,
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(PRAZO_DA_REQUISICAO_MS),
      });
    } catch (erro) {
      throw new ErroDoTrello(
        `Sem conexão com o Trello: ${erro instanceof Error ? erro.message : String(erro)}`,
        0,
      );
    }

    if (resposta.status === 429 && tentativa < TENTATIVAS_NO_429) {
      await this.#esperar(ESPERA_DEPOIS_DO_429_MS);
      return this.#chamar(metodo, caminho, parametros, tentativa + 1);
    }
    const texto = await resposta.text();
    if (!resposta.ok) {
      throw new ErroDoTrello(mensagemDoErro(texto, resposta.status), resposta.status);
    }
    return (texto ? JSON.parse(texto) : undefined) as T;
  }

  async #respeitarLimite(): Promise<void> {
    const agora = Date.now();
    while (this.#enviadas.length && this.#enviadas[0]! <= agora - JANELA_DO_LIMITE_MS) {
      this.#enviadas.shift();
    }
    if (this.#enviadas.length >= REQUISICOES_POR_JANELA) {
      await this.#esperar(this.#enviadas[0]! + JANELA_DO_LIMITE_MS - agora);
      return this.#respeitarLimite();
    }
    this.#enviadas.push(agora);
  }
}

/** O Trello responde ora JSON (`{ message }`), ora texto puro. */
function mensagemDoErro(texto: string, status: number): string {
  try {
    const corpo = JSON.parse(texto) as { message?: unknown; error?: unknown };
    const mensagem = corpo.message ?? corpo.error;
    if (typeof mensagem === 'string' && mensagem) {
      return `Trello (${status}): ${mensagem}`;
    }
  } catch {
    // Não é JSON: o texto puro já é a mensagem.
  }
  return `Trello (${status}): ${texto.trim() || 'erro sem mensagem'}`;
}

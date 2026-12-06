/**
 * A conta do Trello conectada ao HUB SNK.
 *
 * O Trello não devolve o token para um endereço local: a página de autorização mostra o
 * token e o usuário cola no HUB SNK. O token não expira e fica no cofre do desktop
 * (`safeStorage`), nunca na pasta de dados, que vai para o backup e para o Drive.
 */
import type { PonteDoDesktop } from '../../sankhya/ponteDoDesktop.ts';
import { ClienteDoTrello, ErroDoTrello, type BuscarNaRede } from './clienteDoTrello.ts';

const ENDERECO_DE_AUTORIZACAO = 'https://trello.com/1/authorize';
const NOME_DO_APLICATIVO = 'HUB SNK';

/** A conta não está conectada, ou o aplicativo foi gerado sem a chave da API. */
export class TrelloNaoConectadoError extends Error {
  constructor(
    mensagem = 'O Trello não está conectado: conecte a conta em Configurações > Kanban.',
  ) {
    super(mensagem);
    this.name = 'TrelloNaoConectadoError';
  }
}

export interface SegredoDoTrello {
  token: string;
  /** Nome de usuário do Trello, só para a tela mostrar qual conta está conectada. */
  usuario: string;
}

export interface CofreDoTrello {
  ler(): Promise<SegredoDoTrello | null>;
  gravar(segredo: SegredoDoTrello): Promise<void>;
  remover(): Promise<void>;
}

export interface SituacaoDaContaDoTrello {
  /** Falso quando o aplicativo foi gerado sem a chave da API do Trello. */
  configurado: boolean;
  conectado: boolean;
  usuario: string;
}

/** O cofre do shell desktop, pelo mesmo caminho genérico dos segredos do Google. */
export class CofreDoTrelloNaPonte implements CofreDoTrello {
  static readonly #CAMINHO = '/segredos/trello';
  readonly #ponte: PonteDoDesktop;

  constructor(ponte: PonteDoDesktop) {
    this.#ponte = ponte;
  }

  async ler(): Promise<SegredoDoTrello | null> {
    const { valor } = await this.#ponte.requisitar<{ valor: string | null }>(
      CofreDoTrelloNaPonte.#CAMINHO,
    );
    if (!valor) {
      return null;
    }
    try {
      const segredo = JSON.parse(valor) as Partial<SegredoDoTrello>;
      return typeof segredo.token === 'string' && segredo.token
        ? { token: segredo.token, usuario: String(segredo.usuario ?? '') }
        : null;
    } catch {
      // Valor ilegível vale como conta não conectada: o usuário conecta de novo.
      return null;
    }
  }

  async gravar(segredo: SegredoDoTrello): Promise<void> {
    await this.#ponte.requisitar(CofreDoTrelloNaPonte.#CAMINHO, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ valor: JSON.stringify(segredo) }),
    });
  }

  async remover(): Promise<void> {
    await this.#ponte.requisitar(CofreDoTrelloNaPonte.#CAMINHO, { method: 'DELETE' });
  }
}

export class ContaDoTrello {
  readonly #chaveDaApi: string;
  readonly #cofre: CofreDoTrello;
  readonly #buscar: BuscarNaRede;
  readonly #aoConectar = new Set<() => void>();
  #emUso: { token: string; cliente: ClienteDoTrello } | null = null;

  constructor(chaveDaApi: string, cofre: CofreDoTrello, buscar: BuscarNaRede = fetch) {
    this.#chaveDaApi = chaveDaApi;
    this.#cofre = cofre;
    this.#buscar = buscar;
  }

  async situacao(): Promise<SituacaoDaContaDoTrello> {
    if (!this.#chaveDaApi) {
      return { configurado: false, conectado: false, usuario: '' };
    }
    const segredo = await this.#cofre.ler();
    return { configurado: true, conectado: Boolean(segredo), usuario: segredo?.usuario ?? '' };
  }

  urlDeAutorizacao(): string {
    this.#exigirChave();
    const endereco = new URL(ENDERECO_DE_AUTORIZACAO);
    endereco.searchParams.set('key', this.#chaveDaApi);
    endereco.searchParams.set('name', NOME_DO_APLICATIVO);
    endereco.searchParams.set('scope', 'read,write');
    endereco.searchParams.set('expiration', 'never');
    endereco.searchParams.set('response_type', 'token');
    return endereco.toString();
  }

  /** Confere o token no Trello antes de guardar: token errado não chega ao cofre. */
  async conectar(token: string): Promise<SituacaoDaContaDoTrello> {
    this.#exigirChave();
    let usuario: string;
    try {
      usuario = (await new ClienteDoTrello(this.#chaveDaApi, token, this.#buscar).membroAtual())
        .username;
    } catch (erro) {
      if (erro instanceof ErroDoTrello && erro.status === 401) {
        throw new TrelloNaoConectadoError(
          'O Trello recusou o token: copie de novo e cole inteiro.',
        );
      }
      throw erro;
    }
    await this.#cofre.gravar({ token, usuario });
    for (const ouvinte of this.#aoConectar) {
      ouvinte();
    }
    return this.situacao();
  }

  async desconectar(): Promise<SituacaoDaContaDoTrello> {
    await this.#cofre.remover();
    return this.situacao();
  }

  /** Avisado quando um token novo é guardado: a publicação retoma o que o token velho parou. */
  aoConectar(ouvinte: () => void): () => void {
    this.#aoConectar.add(ouvinte);
    return () => this.#aoConectar.delete(ouvinte);
  }

  /** O mesmo cliente enquanto o token não muda: é ele que conta o limite de requisições. */
  async cliente(): Promise<ClienteDoTrello> {
    this.#exigirChave();
    const segredo = await this.#cofre.ler();
    if (!segredo) {
      throw new TrelloNaoConectadoError();
    }
    if (this.#emUso?.token !== segredo.token) {
      this.#emUso = {
        token: segredo.token,
        cliente: new ClienteDoTrello(this.#chaveDaApi, segredo.token, this.#buscar),
      };
    }
    return this.#emUso.cliente;
  }

  #exigirChave(): void {
    if (!this.#chaveDaApi) {
      throw new TrelloNaoConectadoError(
        'Esta versão do HUB SNK foi gerada sem a chave da API do Trello.',
      );
    }
  }
}

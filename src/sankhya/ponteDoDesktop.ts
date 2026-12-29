/**
 * Transporte para o shell desktop (Electron, `desktop/`), que expõe em
 * `127.0.0.1:4103` o `/credentials/*`, o `/browser/*` e as consultas feitas de
 * dentro da guia autenticada do ERP.
 *
 * Existe porque, com o HUB SNK hospedado pelo shell, o navegador logado no
 * Sankhya é o próprio Electron: só ele consegue chamar o `service.sbr` de dentro
 * da página autenticada e guardar as credenciais com `safeStorage`.
 *
 * Toda rota exige o header `X-Hub-Token`. O shell grava o token em
 * `desktop-token.txt`, na pasta de IPC, e ele é lido daqui a
 * cada chamada: o shell recria o token quando o arquivo some, e uma cópia em
 * memória responderia 401 para sempre depois disso.
 */
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { Readable } from 'node:stream';

/** Status sem corpo: o `Response` recusa corpo neles. */
const STATUS_SEM_CORPO = new Set([204, 205, 304]);

interface PedidoHttp {
  method: string;
  headers: Record<string, string>;
  corpo?: string;
}

/**
 * Requisição pelo `node:http`, devolvida como `Response`. O `fetch` do Node desiste quando a
 * resposta não começa em 300 s (o `headersTimeout` do undici, que não se muda sem a
 * dependência), e a ponte espera o usuário entrar na janela de login por mais que isso: o
 * backend desistia, e a ação seguia no shell (a ocorrência saía, e a nova tentativa a
 * duplicava). Aqui o único prazo é o `signal` de quem chama.
 */
function enviarPorHttp(url: string, pedido: PedidoHttp, signal: AbortSignal): Promise<Response> {
  return new Promise((resolve, reject) => {
    const requisicao = request(
      url,
      { method: pedido.method, headers: pedido.headers, signal },
      (resposta) => {
        const status = resposta.statusCode ?? 502;
        const cabecalhos = new Headers();
        for (const [nome, valor] of Object.entries(resposta.headers)) {
          if (valor !== undefined)
            cabecalhos.set(nome, Array.isArray(valor) ? valor.join(', ') : valor);
        }
        const corpo = STATUS_SEM_CORPO.has(status)
          ? null
          : (Readable.toWeb(resposta) as ReadableStream<Uint8Array>);
        resolve(new Response(corpo, { status, headers: cabecalhos }));
      },
    );
    requisicao.on('error', reject);
    requisicao.end(pedido.corpo);
  });
}

/** O shell não está no ar, ou o token não chegou a ser lido. */
export class PonteDoDesktopIndisponivelError extends Error {}

/**
 * O shell aceitou o pedido mas não respondeu no prazo. Continua sendo "indisponível" para
 * quem só quer saber se dá para contar com ele, mas a tela não deve dizer "fora do ar".
 */
export class PonteDoDesktopSemRespostaError extends PonteDoDesktopIndisponivelError {}

/** O shell respondeu, mas com erro de negócio (sistema desconhecido, corpo inválido). */
export class PonteDoDesktopError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const TIMEOUT_PADRAO_MS = 10_000;

export interface OpcoesDaPonte {
  timeoutMs?: number;
}

/** Arquivo vindo do shell: o corpo ainda por ler e o tamanho, quando o shell o informa. */
export interface ArquivoDaPonte {
  corpo: ReadableStream<Uint8Array>;
  tamanho: number | null;
}

/**
 * Lê o token gravado pelo shell. Arquivo ausente ou vazio é o shell fora do ar,
 * não defeito: quem roda só o backend (`npm run dev`) cai sempre aqui.
 */
export function lerTokenDoDesktop(caminho: string): string {
  try {
    const token = readFileSync(caminho, 'utf8').trim();
    if (token) {
      return token;
    }
  } catch {
    /* Tratado abaixo, junto com o arquivo vazio. */
  }

  throw new PonteDoDesktopIndisponivelError(
    `token do shell desktop não encontrado em ${caminho} — o HUB SNK desktop está rodando?`,
  );
}

export class PonteDoDesktop {
  readonly #baseUrl: string;
  readonly #arquivoToken: string;

  constructor(baseUrl: string, arquivoToken: string) {
    this.#baseUrl = baseUrl.replace(/\/$/, '');
    this.#arquivoToken = arquivoToken;
  }

  async requisitar<T>(
    caminho: string,
    init: RequestInit = {},
    opcoes: OpcoesDaPonte = {},
  ): Promise<T> {
    const resposta = await this.#enviar(
      caminho,
      init,
      AbortSignal.timeout(opcoes.timeoutMs ?? TIMEOUT_PADRAO_MS),
    );
    const corpo = (await resposta.json().catch(() => ({}))) as { erro?: string } & T;
    if (!resposta.ok) throw this.#erroDaResposta(resposta, corpo);
    return corpo;
  }

  /**
   * Arquivo em fluxo. O prazo vale só até a resposta começar: um arquivo grande pode levar
   * mais que ele para chegar inteiro, e quem lê o corpo é que decide quando desistir.
   */
  async requisitarArquivo(
    caminho: string,
    init: RequestInit = {},
    opcoes: OpcoesDaPonte = {},
  ): Promise<ArquivoDaPonte> {
    const controle = new AbortController();
    const prazo = setTimeout(
      () => controle.abort(new Error('tempo esgotado esperando o shell desktop')),
      opcoes.timeoutMs ?? TIMEOUT_PADRAO_MS,
    );
    const resposta = await this.#enviar(caminho, init, controle.signal).finally(() =>
      clearTimeout(prazo),
    );
    if (!resposta.ok || !resposta.body) {
      const corpo = (await resposta.json().catch(() => ({}))) as { erro?: string };
      throw this.#erroDaResposta(resposta, corpo);
    }
    const tamanho = Number(resposta.headers.get('content-length'));
    return { corpo: resposta.body, tamanho: tamanho > 0 ? tamanho : null };
  }

  async #enviar(caminho: string, init: RequestInit, signal: AbortSignal): Promise<Response> {
    const token = lerTokenDoDesktop(this.#arquivoToken);
    try {
      return await enviarPorHttp(
        `${this.#baseUrl}${caminho}`,
        {
          method: init.method ?? 'GET',
          headers: { ...(init.headers as Record<string, string>), 'x-hub-token': token },
          corpo: typeof init.body === 'string' ? init.body : undefined,
        },
        signal,
      );
    } catch (erro) {
      if (signal.aborted) {
        throw new PonteDoDesktopSemRespostaError(
          `o shell desktop não respondeu a tempo (${caminho}) — tente de novo`,
        );
      }
      throw new PonteDoDesktopIndisponivelError(
        `não consegui falar com o shell desktop em ${this.#baseUrl}: ${(erro as Error).message}`,
      );
    }
  }

  #erroDaResposta(resposta: Response, corpo: { erro?: string }): PonteDoDesktopError {
    return new PonteDoDesktopError(
      corpo.erro ?? `shell desktop respondeu HTTP ${resposta.status}`,
      resposta.status,
    );
  }
}

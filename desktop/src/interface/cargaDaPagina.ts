/**
 * Acompanha a carga de uma página remota (guia ou painel de comunicação): se está carregando,
 * e se a última carga falhou. Na falha — endereço que não responde ou processo da página que
 * caiu — troca a página crua do Chromium pela página do shell, com o motivo e o "Tentar de
 * novo", que volta ao endereço que falhou.
 */
import type { WebContents } from 'electron';
import { logEvento, origemSemQuery } from '../log';
import {
  TITULO_DA_PAGINA_QUE_PAROU,
  ehPaginaDeFalha,
  enderecoParaNovaTentativa,
  entradaQueSobraNoHistorico,
  motivoDaFalhaDeCarga,
  motivoDoProcessoEncerrado,
  urlDaPaginaDeFalha,
} from './paginaDeFalha';
import { temaDasTelas } from './temaDasTelas';

export interface EstadoDaCarga {
  carregando: boolean;
  falhou: boolean;
  /**
   * Para onde o "Tentar de novo" e o Recarregar voltam: o endereço que falhou, sem os
   * parâmetros de um retorno de login (ver `enderecoParaNovaTentativa`).
   */
  enderecoQueFalhou: string;
}

export interface OpcoesDaCarga {
  /**
   * Nome da guia ou do serviço, lido na hora (o título de uma guia muda). Recebe o endereço
   * que falhou: a guia avulsa se chama pelo site, não pelo título da página anterior.
   */
  nome(endereco: string): string;
  aoMudar?(estado: EstadoDaCarga): void;
  /** Página própria no lugar da padrão (o Painel com o HUB parado); `null` usa a padrão. */
  paginaDeFalha?(motivo: string, endereco: string): string | null;
  /** Para onde voltar quando o endereço que falhou era o retorno de um login. */
  urlInicial?: string;
}

/**
 * Destino do botão "Tentar de novo" da página de falha. A página é `data:`, sem ponte com o
 * shell, e o endereço que falhou não vai nela (pode levar token): o botão navega para cá, e o
 * `will-navigate` troca pela nova tentativa. O domínio `.invalid` nunca resolve.
 */
export const URL_DE_NOVA_TENTATIVA = 'https://hub-snk.invalid/tentar-de-novo';

const ROTULO_DE_NOVA_TENTATIVA = 'Tentar de novo';

/** Ao abrir uma página, tira do histórico o que sobrou da falha: o Voltar leva à última boa. */
function limparHistoricoDaFalha(conteudo: WebContents, enderecoQueFalhou: string): void {
  const historico = conteudo.navigationHistory;
  for (let removidas = 0; removidas < historico.length(); removidas++) {
    const enderecos = historico.getAllEntries().map((entrada) => entrada.url);
    const sobra = entradaQueSobraNoHistorico(
      enderecos,
      historico.getActiveIndex(),
      enderecoQueFalhou,
    );
    if (sobra < 0 || !historico.removeEntryAtIndex(sobra)) return;
  }
}

/** Devolve quem lê o estado atual da carga. */
export function acompanharCarga(conteudo: WebContents, opcoes: OpcoesDaCarga): () => EstadoDaCarga {
  const estado: EstadoDaCarga = { carregando: false, falhou: false, enderecoQueFalhou: '' };
  /** O endereço como falhou, só para achá-lo no histórico: nunca vai para a tela. */
  let enderecoBruto = '';
  const mudar = (parcial: Partial<EstadoDaCarga>): void => {
    Object.assign(estado, parcial);
    opcoes.aoMudar?.({ ...estado });
  };

  const mostrarFalha = (
    titulo: (nome: string) => string,
    motivo: string,
    endereco: string,
  ): void => {
    if (conteudo.isDestroyed()) return;
    enderecoBruto = endereco;
    mudar({
      falhou: true,
      enderecoQueFalhou: enderecoParaNovaTentativa(endereco, opcoes.urlInicial),
    });
    const nome = opcoes.nome(endereco);
    const pagina =
      opcoes.paginaDeFalha?.(motivo, endereco) ??
      urlDaPaginaDeFalha({
        titulo: titulo(nome),
        tituloDaJanela: nome,
        motivo,
        // Sem a querystring: o retorno do login carrega o token nela.
        endereco: origemSemQuery(endereco),
        tema: temaDasTelas(),
        acao: { rotulo: ROTULO_DE_NOVA_TENTATIVA, url: URL_DE_NOVA_TENTATIVA },
      });
    logEvento('pagina-de-falha-mostrada', { nome, url: origemSemQuery(endereco) });
    conteudo.loadURL(pagina).catch((erro: unknown) => {
      logEvento('pagina-de-falha-nao-carregou', { erro: String(erro) });
    });
  };

  conteudo.on('will-navigate', (evento, destino) => {
    if (destino !== URL_DE_NOVA_TENTATIVA) return;
    evento.preventDefault();
    if (!estado.enderecoQueFalhou) return;
    conteudo.loadURL(estado.enderecoQueFalhou).catch((erro: unknown) => {
      logEvento('nova-tentativa-falhou', { erro: String(erro) });
    });
  });
  conteudo.on('did-start-loading', () => mudar({ carregando: true }));
  conteudo.on('did-stop-loading', () => mudar({ carregando: false }));
  conteudo.on('did-navigate', (_evento, endereco) => {
    limparHistoricoDaFalha(conteudo, enderecoBruto);
    if (ehPaginaDeFalha(endereco)) return;
    enderecoBruto = '';
    mudar({ falhou: false, enderecoQueFalhou: '' });
  });
  conteudo.on('did-fail-load', (_evento, codigo, descricao, endereco, ehQuadroPrincipal) => {
    if (!ehQuadroPrincipal) return;
    const motivo = motivoDaFalhaDeCarga(codigo, descricao);
    if (motivo) mostrarFalha((nome) => `Não foi possível carregar ${nome}`, motivo, endereco);
  });
  conteudo.on('render-process-gone', (_evento, { reason }) => {
    const motivo = motivoDoProcessoEncerrado(reason);
    if (!motivo) return;
    const endereco = estado.falhou ? enderecoBruto : conteudo.getURL();
    mostrarFalha(() => TITULO_DA_PAGINA_QUE_PAROU, motivo, endereco);
  });
  return () => ({ ...estado });
}

/**
 * Distingue a ação do usuário (um clique no painel) do que o painel ou o backend fazem
 * sozinhos (os selos da agenda ao carregar, a atualização em segundo plano, o alerta da
 * agenda). Só a ação do usuário abre no shell a janela de login quando a sessão do Sankhya
 * caiu; o resto falha com o motivo, e o aviso do sino leva ao login.
 *
 * O padrão é "não foi o usuário": uma consulta automática esquecida sem marca só falha, em
 * vez de abrir uma janela que ninguém pediu. Visto no primeiro teste: o painel, ao abrir,
 * consultava a situação do dia no Experience e a janela de login aparecia sozinha.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { FastifyInstance } from 'fastify';

/** Cabeçalho que o painel põe no que o usuário pediu (ver `requisitar` em `public/js/app.js`). */
export const CABECALHO_DA_ACAO_DO_USUARIO = 'x-hub-acao-do-usuario';
/** O mesmo, na query, para o que o painel abre por endereço (o anexo da DS). */
export const PARAMETRO_DA_ACAO_DO_USUARIO = 'acaoDoUsuario';

const requisicaoAtual = new AsyncLocalStorage<boolean>();

/** Cada requisição roda sabendo se foi pedida pelo usuário: o que ela chamar consulta `ehAcaoDoUsuario`. */
export function registrarAcaoDoUsuario(servidor: FastifyInstance): void {
  servidor.addHook('onRequest', (requisicao, _resposta, continuar) => {
    const consulta = requisicao.query as Record<string, unknown> | undefined;
    const pedidaPeloUsuario =
      requisicao.headers[CABECALHO_DA_ACAO_DO_USUARIO] === '1' ||
      consulta?.[PARAMETRO_DA_ACAO_DO_USUARIO] === '1';
    requisicaoAtual.run(pedidaPeloUsuario, continuar);
  });
}

/** `true` só dentro de uma requisição marcada pelo painel; fora de requisição, `false`. */
export function ehAcaoDoUsuario(): boolean {
  return requisicaoAtual.getStore() ?? false;
}

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { seloDaConexao } from './seloDaConexao.js';

/* 10/12/2026 16:45, horário local. */
const VENCE_EM = new Date(2026, 11, 10, 16, 45).toISOString();

describe('seloDaConexao', () => {
  it('conectado mostra até quando, em verde, e Renovar só se vence no expediente de hoje', () => {
    assert.deepEqual(seloDaConexao({ estado: 'conectado', venceEm: VENCE_EM, renovarHoje: true }), {
      texto: 'Conectado até 10/12 16:45',
      classe: 'ok',
      acao: 'renovar',
    });
    assert.equal(
      seloDaConexao({ estado: 'conectado', venceEm: VENCE_EM, renovarHoje: false }).acao,
      null,
    );
  });

  it('pedido de código e sessão vencida pedem Entrar, com o estado escrito', () => {
    assert.deepEqual(seloDaConexao({ estado: 'pede-codigo', definido: true }), {
      texto: 'Pede código',
      classe: 'atencao',
      acao: 'entrar',
    });
    assert.deepEqual(seloDaConexao({ estado: 'vencida', definido: true }), {
      texto: 'Vencida',
      classe: 'erro',
      acao: 'entrar',
    });
  });

  it('desconectado é neutro; sem Sankhya ID não oferece Entrar', () => {
    assert.deepEqual(seloDaConexao({ estado: 'desconectado', definido: true }), {
      texto: 'Desconectado',
      classe: '',
      acao: 'entrar',
    });
    assert.equal(seloDaConexao({ estado: 'desconectado', definido: false }).acao, null);
    assert.equal(seloDaConexao({}).texto, 'Desconectado');
  });
});

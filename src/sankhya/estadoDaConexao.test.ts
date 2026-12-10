import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { estadoDaConexao } from './estadoDaConexao.ts';

/* Quinta-feira, 10/12/2026, horário local. */
function quinta(hora: number, minuto = 0): Date {
  return new Date(2026, 11, 10, hora, minuto);
}

describe('estadoDaConexao', () => {
  it('sessão válida é conectado; vence no expediente de hoje oferece Renovar', () => {
    const agora = quinta(9);

    assert.deepEqual(
      estadoDaConexao({ definido: true, pedido: '', venceEm: quinta(16, 45).toISOString() }, agora),
      { estado: 'conectado', renovarHoje: true },
    );
    assert.deepEqual(
      estadoDaConexao(
        { definido: true, pedido: '', venceEm: new Date(2026, 11, 11, 9).toISOString() },
        agora,
      ),
      { estado: 'conectado', renovarHoje: false },
    );
  });

  it('o pedido do sino vale sobre o vencimento: código e Google pedem código, vencida é vencida', () => {
    const vivo = { definido: true, venceEm: quinta(16).toISOString() };

    assert.equal(estadoDaConexao({ ...vivo, pedido: 'codigo' }, quinta(9)).estado, 'pede-codigo');
    assert.equal(estadoDaConexao({ ...vivo, pedido: 'google' }, quinta(9)).estado, 'pede-codigo');
    assert.equal(estadoDaConexao({ ...vivo, pedido: 'vencida' }, quinta(9)).estado, 'vencida');
  });

  it('vencimento passado é vencida, mesmo sem pedido', () => {
    const conexao = estadoDaConexao(
      { definido: true, pedido: '', venceEm: quinta(8).toISOString() },
      quinta(9),
    );

    assert.deepEqual(conexao, { estado: 'vencida', renovarHoje: false });
  });

  it('sem Sankhya ID ou sem sessão conhecida é desconectado (cookie velho não conecta)', () => {
    assert.equal(
      estadoDaConexao(
        { definido: false, pedido: 'codigo', venceEm: quinta(16).toISOString() },
        quinta(9),
      ).estado,
      'desconectado',
    );
    assert.equal(
      estadoDaConexao({ definido: true, pedido: '', venceEm: '' }, quinta(9)).estado,
      'desconectado',
    );
  });
});

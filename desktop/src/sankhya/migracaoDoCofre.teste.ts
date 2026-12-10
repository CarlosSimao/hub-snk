import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  contadorRevisto,
  REVISAO_DO_CONTADOR_DE_LOGIN,
  revisarContadorGravando,
} from './migracaoDoCofre';

const COFRE_DE_ANTES = {
  id: { usuario: 'ana@exemplo.com', senha: 'cifrada', aviso: '' },
  tentativasDeLogin: { quantidade: 2, desde: '2026-12-09T10:00:00.000Z' },
};

describe('contadorRevisto', () => {
  it('limpa uma vez a suspensão contada antes da tela do código', () => {
    const revisto = contadorRevisto(COFRE_DE_ANTES);

    assert.deepEqual(revisto, {
      id: COFRE_DE_ANTES.id,
      revisaoDoContador: REVISAO_DO_CONTADOR_DE_LOGIN,
    });
    assert.equal(COFRE_DE_ANTES.tentativasDeLogin.quantidade, 2, 'o original não é alterado');
  });

  it('é idempotente: o cofre já revisto volta igual, com o que esta versão contou', () => {
    const revisto = {
      revisaoDoContador: REVISAO_DO_CONTADOR_DE_LOGIN,
      tentativasDeLogin: { quantidade: 2, desde: '2026-12-10T10:00:00.000Z' },
    };

    assert.equal(contadorRevisto(revisto), revisto);
  });
});

const naoDeveFalhar = (erro: unknown) => assert.fail(String(erro));

describe('revisarContadorGravando', () => {
  it('grava só quando a revisão muda o cofre', () => {
    const gravados: unknown[] = [];
    const revisto = contadorRevisto(COFRE_DE_ANTES);

    revisarContadorGravando(revisto, (cofre) => gravados.push(cofre), naoDeveFalhar);
    revisarContadorGravando(COFRE_DE_ANTES, (cofre) => gravados.push(cofre), naoDeveFalhar);

    assert.deepEqual(gravados, [revisto]);
  });

  it('a gravação que falha não vira cofre ilegível: o Sankhya ID continua', () => {
    const falhas: unknown[] = [];

    const lido = revisarContadorGravando(
      COFRE_DE_ANTES,
      () => {
        throw new Error('EBUSY: o antivírus está com o arquivo');
      },
      (erro) => falhas.push(erro),
    );

    assert.equal(lido.id, COFRE_DE_ANTES.id);
    assert.equal(lido.tentativasDeLogin, undefined);
    assert.equal(falhas.length, 1);
  });
});

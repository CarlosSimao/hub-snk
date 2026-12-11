import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { backendParouSemQuerer, dicaDaBandeja } from './saidaDoBackend';

describe('backendParouSemQuerer', () => {
  it('só a saída que ninguém pediu mostra o "parou de responder"', () => {
    assert.equal(backendParouSemQuerer({ deProposito: false, appEncerrando: false }), true);
  });

  it('desligamento proposital ou saída do app não é alarme', () => {
    assert.equal(backendParouSemQuerer({ deProposito: true, appEncerrando: false }), false);
    assert.equal(backendParouSemQuerer({ deProposito: false, appEncerrando: true }), false);
    assert.equal(backendParouSemQuerer({ deProposito: true, appEncerrando: true }), false);
  });
});

describe('dicaDaBandeja', () => {
  it('mostra o estado só com o backend parado', () => {
    assert.equal(dicaDaBandeja('HUB SNK', false), 'HUB SNK');
    assert.equal(dicaDaBandeja('HUB SNK', true), 'HUB SNK: parou de responder');
  });
});

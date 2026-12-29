import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { guiaVizinha } from './guiaVizinha';

const GUIAS = ['hub', 'erp', 'https://base.example', 'avulsa:1'];

describe('guiaVizinha', () => {
  it('anda para a próxima e para a anterior', () => {
    assert.equal(guiaVizinha(GUIAS, 'erp', 1), 'https://base.example');
    assert.equal(guiaVizinha(GUIAS, 'erp', -1), 'hub');
  });

  it('dá a volta nas pontas', () => {
    assert.equal(guiaVizinha(GUIAS, 'avulsa:1', 1), 'hub');
    assert.equal(guiaVizinha(GUIAS, 'hub', -1), 'avulsa:1');
  });

  it('sem guia ativa, começa da ponta', () => {
    assert.equal(guiaVizinha(GUIAS, '', 1), 'hub');
    assert.equal(guiaVizinha(GUIAS, '', -1), 'avulsa:1');
  });

  it('uma guia só, ou nenhuma, não vai a lugar nenhum', () => {
    assert.equal(guiaVizinha(['hub'], 'hub', 1), undefined);
    assert.equal(guiaVizinha([], '', 1), undefined);
  });
});

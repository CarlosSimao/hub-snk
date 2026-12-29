import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { lerEnderecoDoSuporte } from './configuracao.ts';

describe('lerEnderecoDoSuporte', () => {
  it('sem a variável, usa o serviço de suporte padrão', () => {
    assert.equal(
      lerEnderecoDoSuporte({}),
      'https://hub-snk-suporte.carlos-snuk.workers.dev/api/relatos',
    );
  });

  it('com a variável vazia ou só com espaços, desliga o relato', () => {
    assert.equal(lerEnderecoDoSuporte({ HUB_ENDERECO_DO_SUPORTE: '' }), null);
    assert.equal(lerEnderecoDoSuporte({ HUB_ENDERECO_DO_SUPORTE: '   ' }), null);
  });

  it('com valor, usa o endereço informado, sem os espaços das pontas', () => {
    assert.equal(
      lerEnderecoDoSuporte({ HUB_ENDERECO_DO_SUPORTE: ' http://127.0.0.1:8787/api/relatos ' }),
      'http://127.0.0.1:8787/api/relatos',
    );
  });
});

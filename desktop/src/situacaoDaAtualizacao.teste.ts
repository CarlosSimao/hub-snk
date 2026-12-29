import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  motivoDaFalhaDaAtualizacao,
  porcentagemInteira,
  rotuloDaAtualizacao,
} from './situacaoDaAtualizacao';

describe('rotuloDaAtualizacao', () => {
  it('cada fase tem o seu texto, e parada não mostra nada', () => {
    assert.equal(rotuloDaAtualizacao({ fase: 'parada' }), null);
    assert.equal(rotuloDaAtualizacao({ fase: 'verificando' }), 'Verificando atualizações…');
    assert.equal(
      rotuloDaAtualizacao({ fase: 'baixando', versao: '2.38.0', porcentagem: 42 }),
      'Baixando a versão 2.38.0: 42%',
    );
    assert.equal(
      rotuloDaAtualizacao({ fase: 'pronta', versao: '2.38.0' }),
      'Versão 2.38.0 pronta para instalar',
    );
    assert.equal(
      rotuloDaAtualizacao({ fase: 'falhou', motivo: 'sem conexão com o GitHub' }),
      'A atualização falhou: sem conexão com o GitHub',
    );
  });
});

describe('porcentagemInteira', () => {
  it('arredonda para baixo e fica entre 0 e 100', () => {
    assert.equal(porcentagemInteira(41.97), 41);
    assert.equal(porcentagemInteira(-3), 0);
    assert.equal(porcentagemInteira(100.4), 100);
    assert.equal(porcentagemInteira(Number.NaN), 0);
  });
});

describe('motivoDaFalhaDaAtualizacao', () => {
  it('traduz os erros de rede, de arquivo e de limite do GitHub', () => {
    assert.equal(
      motivoDaFalhaDaAtualizacao('net::ERR_INTERNET_DISCONNECTED'),
      'sem conexão com o GitHub',
    );
    assert.equal(
      motivoDaFalhaDaAtualizacao('getaddrinfo ENOTFOUND github.com'),
      'sem conexão com o GitHub',
    );
    assert.match(motivoDaFalhaDaAtualizacao('sha512 checksum mismatch'), /corrompido/);
    assert.match(motivoDaFalhaDaAtualizacao('HttpError: 403 Forbidden'), /recusou/);
  });

  it('o desconhecido vira a primeira linha, cortada', () => {
    assert.equal(motivoDaFalhaDaAtualizacao('Algo estranho\nstack...'), 'Algo estranho');
    const longo = motivoDaFalhaDaAtualizacao('x'.repeat(300));
    assert.equal(longo.length, 120);
    assert.ok(longo.endsWith('…'));
    assert.equal(motivoDaFalhaDaAtualizacao(''), 'erro desconhecido');
  });
});

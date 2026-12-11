import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  estadoDoDownloadTerminado,
  motivoDaFalhaDoDownload,
  podeTentarDeNovo,
} from './situacaoDoDownload';

describe('estadoDoDownloadTerminado', () => {
  it('concluído, cancelado e o resto como falha', () => {
    assert.equal(estadoDoDownloadTerminado('completed'), 'concluido');
    assert.equal(estadoDoDownloadTerminado('cancelled'), 'cancelado');
    assert.equal(estadoDoDownloadTerminado('interrupted'), 'interrompido');
  });
});

describe('motivoDaFalhaDoDownload', () => {
  it('diz se nada chegou, ou até onde chegou', () => {
    assert.equal(motivoDaFalhaDoDownload(0, 1000), 'O servidor não entregou o arquivo.');
    assert.match(motivoDaFalhaDoDownload(420, 1000), /^Parou em 42%/);
    assert.match(motivoDaFalhaDoDownload(420, 0), /^Parou no meio/);
  });
});

describe('podeTentarDeNovo', () => {
  it('só o GET http(s) baixa de novo', () => {
    assert.equal(podeTentarDeNovo('https://base.example/mge/arquivo.pdf', false), true);
    assert.equal(podeTentarDeNovo('http://localhost:8080/mge/x.zip', false), true);
  });

  it('esconde para blob:, data:, endereço inválido e o que veio de um envio (POST)', () => {
    assert.equal(podeTentarDeNovo('blob:https://base.example/1234', false), false);
    assert.equal(podeTentarDeNovo('data:text/plain,oi', false), false);
    assert.equal(podeTentarDeNovo('', false), false);
    assert.equal(podeTentarDeNovo('https://base.example/mge/relatorio', true), false);
  });
});

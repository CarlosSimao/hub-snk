import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import Fastify from 'fastify';
import { PonteDoDesktopIndisponivelError, type PonteDoDesktop } from '../sankhya/ponteDoDesktop.ts';
import { registrarRotasDeGuias } from './rotasGuias.ts';

function cenario(ponte?: PonteDoDesktop) {
  const servidor = Fastify();
  registrarRotasDeGuias(servidor, ponte);
  return (url: unknown, extra: Record<string, unknown> = {}) =>
    servidor.inject({ method: 'POST', url: '/api/guias/abrir', payload: { url, ...extra } });
}

describe('POST /api/guias/abrir', () => {
  it('manda ao shell o endereço desta máquina', async () => {
    const pedidos: unknown[] = [];
    const ponte = {
      requisitar: async (caminho: string, init: RequestInit) => {
        pedidos.push({ caminho, corpo: JSON.parse(String(init.body)) });
        return { ok: true };
      },
    } as unknown as PonteDoDesktop;

    for (const url of [
      'http://127.0.0.1:8765/',
      'http://localhost:8080/mge',
      'http://[::1]:3000/x',
    ]) {
      assert.equal((await cenario(ponte)(url)).statusCode, 204, url);
    }
    assert.deepEqual(pedidos[0], {
      caminho: '/guias/abrir',
      corpo: { url: 'http://127.0.0.1:8765/' },
    });

    const comTitulo = await cenario(ponte)('http://127.0.0.1:8765/', { titulo: ' Esteira ' });
    assert.equal(comTitulo.statusCode, 204);
    assert.deepEqual(pedidos.at(-1), {
      caminho: '/guias/abrir',
      corpo: { url: 'http://127.0.0.1:8765/', titulo: 'Esteira' },
    });
  });

  it('endereço de fora da máquina é 400 e não chega ao shell', async () => {
    let chamou = false;
    const ponte = {
      requisitar: async () => {
        chamou = true;
      },
    } as unknown as PonteDoDesktop;

    for (const url of [
      'https://exemplo.com',
      'http://127.0.0.1.exemplo.com/',
      'file:///C:/x.html',
      '',
      42,
    ]) {
      assert.equal((await cenario(ponte)(url)).statusCode, 400, String(url));
    }
    for (const titulo of [42, 'x'.repeat(81)]) {
      const resposta = await cenario(ponte)('http://127.0.0.1:8765/', { titulo });
      assert.equal(resposta.statusCode, 400, String(titulo));
    }
    assert.equal(chamou, false);
  });

  it('sem o aplicativo desktop é 503', async () => {
    assert.equal((await cenario()('http://127.0.0.1:8765/')).statusCode, 503);
    const ponteFora = {
      requisitar: async () => {
        throw new PonteDoDesktopIndisponivelError('shell fora');
      },
    } as unknown as PonteDoDesktop;
    assert.equal((await cenario(ponteFora)('http://127.0.0.1:8765/')).statusCode, 503);
  });
});

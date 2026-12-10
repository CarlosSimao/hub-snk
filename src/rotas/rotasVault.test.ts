import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import Fastify from 'fastify';
import {
  PonteDoDesktopIndisponivelError,
  PonteDoDesktopSemRespostaError,
  type PonteDoDesktop,
} from '../sankhya/ponteDoDesktop.ts';
import { Vault } from '../sankhya/vault.ts';
import { registrarRotasDoVault } from './rotasVault.ts';

/** Ponte falsa: responde o que `responder` devolver para cada caminho pedido ao shell. */
function cenario(responder: (caminho: string, corpo: unknown) => unknown) {
  const ponte = {
    requisitar: async (caminho: string, init: RequestInit) =>
      responder(caminho, init.body ? JSON.parse(String(init.body)) : undefined),
  } as unknown as PonteDoDesktop;
  const servidor = Fastify();
  registrarRotasDoVault(servidor, new Vault(ponte));
  return (url: string, payload: Record<string, unknown>) =>
    servidor.inject({ method: 'POST', url, payload });
}

const PASTAS = [
  { mount: 'carlos.nascimento', pasta: 'agroflora' },
  { mount: 'carlos.nascimento', pasta: 'comellitransportes' },
];

describe('POST /api/vault/pastas', () => {
  it('lista as pastas e sugere a do cliente', async () => {
    const resposta = await cenario(() => ({ pastas: PASTAS }))('/api/vault/pastas', {
      cliente: 'Comelli Transportes',
    });

    assert.equal(resposta.statusCode, 200);
    assert.deepEqual(resposta.json(), { pastas: PASTAS, sugerida: PASTAS[1] });
  });

  it('avisa quando o aplicativo desktop não está aberto', async () => {
    const resposta = await cenario(() => {
      throw new PonteDoDesktopIndisponivelError('shell fora do ar');
    })('/api/vault/pastas', { cliente: 'Agroflora' });

    assert.equal(resposta.statusCode, 503);
    assert.equal(resposta.json().shellIndisponivel, true);
  });
});

describe('POST /api/vault/banco', () => {
  it('pede ao shell a pasta e o ambiente escolhidos', async () => {
    const pedidos: unknown[] = [];
    const resposta = await cenario((caminho, corpo) => {
      pedidos.push({ caminho, corpo });
      return {
        segredo: {
          hostname: 'db.exemplo.local',
          port: 1521,
          servicename: 'ORCL',
          username: 'usuario',
          password: 'senha',
        },
      };
    })('/api/vault/banco', { ...PASTAS[0], ambiente: 'tst' });

    assert.equal(resposta.statusCode, 200);
    assert.equal(resposta.json().nomeDoServico, 'ORCL');
    assert.deepEqual(pedidos, [
      { caminho: '/vault/segredo', corpo: { ...PASTAS[0], ambiente: 'tst' } },
    ]);
  });

  it('recusa ambiente fora de prd e tst', async () => {
    const resposta = await cenario(() => assert.fail('não devia chamar o shell'))(
      '/api/vault/banco',
      { ...PASTAS[0], ambiente: 'hml' },
    );

    assert.equal(resposta.statusCode, 400);
  });

  it('recusa mount ou pasta vazios sem chamar o shell', async () => {
    for (const escolha of [
      { mount: '', pasta: 'agroflora' },
      { mount: 'carlos.nascimento', pasta: '' },
    ]) {
      const resposta = await cenario(() => assert.fail('não devia chamar o shell'))(
        '/api/vault/banco',
        { ...escolha, ambiente: 'prd' },
      );

      assert.equal(resposta.statusCode, 400, JSON.stringify(escolha));
    }
  });

  it('responde 504 sem o aviso de fora do ar quando o shell não responde a tempo', async () => {
    const resposta = await cenario(() => {
      throw new PonteDoDesktopSemRespostaError('o shell desktop não respondeu a tempo');
    })('/api/vault/banco', { ...PASTAS[0], ambiente: 'prd' });

    assert.equal(resposta.statusCode, 504);
    assert.equal(resposta.json().shellIndisponivel, undefined);
  });

  it('responde 422 quando o segredo vem sem algum campo', async () => {
    const resposta = await cenario(() => ({ segredo: { hostname: 'db.exemplo.local' } }))(
      '/api/vault/banco',
      { ...PASTAS[0], ambiente: 'prd' },
    );

    assert.equal(resposta.statusCode, 422);
    assert.match(resposta.json().mensagem, /port, servicename, username, password/);
  });
});

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DadosDeNotificacao } from '../notificacoes/centralDeNotificacoes.ts';
import { PonteDoDesktopIndisponivelError } from '../sankhya/ponteDoDesktop.ts';
import {
  PREFIXO_DO_PEDIDO_DE_LOGIN,
  PREFIXO_DO_SANKHYA_ID_AUSENTE,
  registrarRotasDeSistema,
} from './rotasSistema.ts';

const TOKEN_DO_SHELL = 'token-do-shell';

const pasta = mkdtempSync(join(tmpdir(), 'hub-snk-rotas-sistema-'));
const arquivoDeToken = join(pasta, 'desktop-token.txt');
writeFileSync(arquivoDeToken, TOKEN_DO_SHELL);

after(() => rmSync(pasta, { recursive: true, force: true }));

function criarServidor(): { servidor: FastifyInstance; pedidosDeEncerramento: () => number } {
  let pedidos = 0;
  const servidor = Fastify();
  registrarRotasDeSistema(servidor, {
    arquivoTokenDoDesktop: arquivoDeToken,
    encerrar: () => {
      pedidos += 1;
    },
  });
  return { servidor, pedidosDeEncerramento: () => pedidos };
}

/* O encerramento é agendado com `setImmediate`, depois da resposta. */
function aguardarAgendamentos(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe('GET /api/healthz', () => {
  it('responde 200 para a sonda de vida do shell desktop', async () => {
    const { servidor } = criarServidor();

    const resposta = await servidor.inject({ method: 'GET', url: '/api/healthz' });

    assert.equal(resposta.statusCode, 200);
    assert.deepEqual(resposta.json(), { ok: true });
  });
});

describe('POST /api/sistema/encerrar', () => {
  it('encerra depois de responder quando o pedido vem do shell', async () => {
    const { servidor, pedidosDeEncerramento } = criarServidor();

    const resposta = await servidor.inject({
      method: 'POST',
      url: '/api/sistema/encerrar',
      headers: { 'x-hub-token': TOKEN_DO_SHELL },
    });
    await aguardarAgendamentos();

    assert.equal(resposta.statusCode, 202);
    assert.equal(pedidosDeEncerramento(), 1);
  });

  it('não encerra sem o token do shell', async () => {
    const { servidor, pedidosDeEncerramento } = criarServidor();

    const semToken = await servidor.inject({ method: 'POST', url: '/api/sistema/encerrar' });
    const tokenErrado = await servidor.inject({
      method: 'POST',
      url: '/api/sistema/encerrar',
      headers: { 'x-hub-token': 'outro' },
    });
    await aguardarAgendamentos();

    assert.equal(semToken.statusCode, 401);
    assert.equal(tokenErrado.statusCode, 401);
    assert.equal(pedidosDeEncerramento(), 0);
  });
});

describe('POST /api/sistema/login-automatico-suspenso', () => {
  function servidorQueNotifica(): { servidor: FastifyInstance; emitidas: DadosDeNotificacao[] } {
    const emitidas: DadosDeNotificacao[] = [];
    const servidor = Fastify();
    registrarRotasDeSistema(servidor, {
      arquivoTokenDoDesktop: arquivoDeToken,
      encerrar: () => {},
      emitirNotificacao: async (dados) => {
        emitidas.push(dados);
      },
    });
    return { servidor, emitidas };
  }

  it('notifica no sino, sem e-mail, com a suspensão na chave', async () => {
    const { servidor, emitidas } = servidorQueNotifica();

    const resposta = await servidor.inject({
      method: 'POST',
      url: '/api/sistema/login-automatico-suspenso',
      headers: { 'x-hub-token': TOKEN_DO_SHELL },
      payload: { desde: '2026-11-19T19:13:08.000Z' },
    });

    assert.equal(resposta.statusCode, 204);
    assert.equal(emitidas.length, 1);
    assert.equal(emitidas[0]?.chave, 'login-automatico-suspenso:2026-11-19T19:13:08.000Z');
    assert.equal(emitidas[0]?.origem, 'sistema');
    assert.equal(emitidas[0]?.enviarEmail, false);
  });

  it('só aceita o shell, e exige o início da suspensão', async () => {
    const { servidor, emitidas } = servidorQueNotifica();

    const semToken = await servidor.inject({
      method: 'POST',
      url: '/api/sistema/login-automatico-suspenso',
      payload: { desde: '2026-11-19T19:13:08.000Z' },
    });
    const semDesde = await servidor.inject({
      method: 'POST',
      url: '/api/sistema/login-automatico-suspenso',
      headers: { 'x-hub-token': TOKEN_DO_SHELL },
      payload: {},
    });

    assert.equal(semToken.statusCode, 401);
    assert.equal(semDesde.statusCode, 400);
    assert.equal(emitidas.length, 0);
  });
});

describe('POST /api/sistema/atualizar', () => {
  function servidorQueAtualiza(atualizarAgora?: () => Promise<{ situacao: 'baixando' }>) {
    const servidor = Fastify();
    registrarRotasDeSistema(servidor, {
      arquivoTokenDoDesktop: arquivoDeToken,
      encerrar: () => {},
      ...(atualizarAgora ? { atualizarAgora } : {}),
    });
    return servidor;
  }

  it('repassa a situação que o shell devolve', async () => {
    const servidor = servidorQueAtualiza(async () => ({ situacao: 'baixando' }));

    const resposta = await servidor.inject({ method: 'POST', url: '/api/sistema/atualizar' });

    assert.equal(resposta.statusCode, 200);
    assert.deepEqual(resposta.json(), { situacao: 'baixando' });
  });

  it('sem o shell desktop, responde indisponível', async () => {
    const semShell = servidorQueAtualiza();
    const shellForaDoAr = servidorQueAtualiza(async () => {
      throw new PonteDoDesktopIndisponivelError('shell fora do ar');
    });

    for (const servidor of [semShell, shellForaDoAr]) {
      const resposta = await servidor.inject({ method: 'POST', url: '/api/sistema/atualizar' });
      assert.deepEqual(resposta.json(), { situacao: 'indisponivel' });
    }
  });
});

describe('GET /api/sistema/branch-padrao', () => {
  it('devolve a branch do origin/HEAD, ou null quando a pasta não a registra', async () => {
    const { servidor } = criarServidor();
    const comOrigin = mkdtempSync(join(pasta, 'com-origin-'));
    const pastaDoOrigin = join(comOrigin, '.git', 'refs', 'remotes', 'origin');
    mkdirSync(pastaDoOrigin, { recursive: true });
    writeFileSync(join(pastaDoOrigin, 'HEAD'), 'ref: refs/remotes/origin/main\n');

    const encontrada = await servidor.inject({
      method: 'GET',
      url: '/api/sistema/branch-padrao',
      query: { caminho: comOrigin },
    });
    const ausente = await servidor.inject({
      method: 'GET',
      url: '/api/sistema/branch-padrao',
      query: { caminho: join(pasta, 'nao-existe') },
    });

    assert.deepEqual(encontrada.json(), { branchPadrao: 'main' });
    assert.deepEqual(ausente.json(), { branchPadrao: null });
  });

  it('recusa caminho relativo ou ausente', async () => {
    const { servidor } = criarServidor();

    const relativo = await servidor.inject({
      method: 'GET',
      url: '/api/sistema/branch-padrao',
      query: { caminho: 'repo' },
    });
    const semCaminho = await servidor.inject({ method: 'GET', url: '/api/sistema/branch-padrao' });

    assert.equal(relativo.statusCode, 400);
    assert.equal(semCaminho.statusCode, 400);
  });
});

describe('POST /api/sistema/sankhya-precisa-do-usuario', () => {
  it('notifica no sino, sem e-mail, com o sistema e o pedido na chave, e só aceita o shell', async () => {
    const emitidas: DadosDeNotificacao[] = [];
    const servidor = Fastify();
    registrarRotasDeSistema(servidor, {
      arquivoTokenDoDesktop: arquivoDeToken,
      encerrar: () => {},
      emitirNotificacao: async (dados) => {
        emitidas.push(dados);
      },
    });

    const url = '/api/sistema/sankhya-precisa-do-usuario';
    const pedido = {
      sistema: 'sankhya-experience',
      motivo: 'codigo',
      desde: '2026-12-03T18:00:00.000Z',
    };
    const semToken = await servidor.inject({ method: 'POST', url, payload: pedido });
    const semDesde = await servidor.inject({
      method: 'POST',
      url,
      headers: { 'x-hub-token': TOKEN_DO_SHELL },
      payload: { ...pedido, desde: '' },
    });
    const motivoDesconhecido = await servidor.inject({
      method: 'POST',
      url,
      headers: { 'x-hub-token': TOKEN_DO_SHELL },
      payload: { ...pedido, motivo: 'senha' },
    });
    const resposta = await servidor.inject({
      method: 'POST',
      url,
      headers: { 'x-hub-token': TOKEN_DO_SHELL },
      payload: pedido,
    });

    assert.equal(semToken.statusCode, 401);
    assert.equal(semDesde.statusCode, 400);
    assert.equal(motivoDesconhecido.statusCode, 400);
    assert.equal(resposta.statusCode, 204);
    assert.equal(emitidas.length, 1);
    assert.equal(
      emitidas[0]?.chave,
      `${PREFIXO_DO_PEDIDO_DE_LOGIN}sankhya-experience:2026-12-03T18:00:00.000Z`,
    );
    assert.equal(emitidas[0]?.titulo, 'Experience pede o código enviado por e-mail');
    assert.equal(emitidas[0]?.enviarEmail, false);
  });

  it('dá a cada sistema o texto do motivo', async () => {
    const emitidas: DadosDeNotificacao[] = [];
    const servidor = Fastify();
    registrarRotasDeSistema(servidor, {
      arquivoTokenDoDesktop: arquivoDeToken,
      encerrar: () => {},
      emitirNotificacao: async (dados) => {
        emitidas.push(dados);
      },
    });

    await servidor.inject({
      method: 'POST',
      url: '/api/sistema/sankhya-precisa-do-usuario',
      headers: { 'x-hub-token': TOKEN_DO_SHELL },
      payload: { sistema: 'sankhya-erp', motivo: 'codigo', desde: '2026-12-03T18:00:00.000Z' },
    });

    assert.equal(emitidas[0]?.titulo, 'SankhyaOm pede o código do app autenticador');
  });
});

describe('POST /api/sistema/sankhya-id-ausente', () => {
  it('pede o Sankhya ID uma vez por sistema (chave sem data) e só aceita o shell', async () => {
    const emitidas: DadosDeNotificacao[] = [];
    const servidor = Fastify();
    registrarRotasDeSistema(servidor, {
      arquivoTokenDoDesktop: arquivoDeToken,
      encerrar: () => {},
      emitirNotificacao: async (dados) => {
        emitidas.push(dados);
      },
    });
    const url = '/api/sistema/sankhya-id-ausente';

    const semToken = await servidor.inject({
      method: 'POST',
      url,
      payload: { sistema: 'sankhya-experience' },
    });
    const sistemaInvalido = await servidor.inject({
      method: 'POST',
      url,
      headers: { 'x-hub-token': TOKEN_DO_SHELL },
      payload: { sistema: 'outro' },
    });
    for (let vez = 0; vez < 2; vez++) {
      await servidor.inject({
        method: 'POST',
        url,
        headers: { 'x-hub-token': TOKEN_DO_SHELL },
        payload: { sistema: 'sankhya-experience' },
      });
    }

    assert.equal(semToken.statusCode, 401);
    assert.equal(sistemaInvalido.statusCode, 400);
    assert.deepEqual(
      emitidas.map((dados) => dados.chave),
      [
        `${PREFIXO_DO_SANKHYA_ID_AUSENTE}sankhya-experience`,
        `${PREFIXO_DO_SANKHYA_ID_AUSENTE}sankhya-experience`,
      ],
      'a mesma chave: a central descarta a repetida',
    );
    assert.equal(emitidas[0]?.titulo, 'Configure o Sankhya ID');
  });
});

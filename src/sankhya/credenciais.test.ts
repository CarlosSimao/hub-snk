import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { Credenciais } from './credenciais.ts';
import { PonteDoDesktop, PonteDoDesktopError } from './ponteDoDesktop.ts';
import { SessaoDoDesktop } from './sessaoDoDesktop.ts';

/* Porta 1 é reservada e nunca escuta: conexão recusada na hora. */
const URL_SEM_NINGUEM_ESCUTANDO = 'http://127.0.0.1:1';

const pasta = mkdtempSync(join(tmpdir(), 'hub-snk-credenciais-'));
const arquivoDeToken = join(pasta, 'token.txt');
writeFileSync(arquivoDeToken, 'token-de-teste');

after(() => rmSync(pasta, { recursive: true, force: true }));

interface ServidorFalso {
  url: string;
  servidor: Server;
  chamadas: string[];
}

/** Servidor que responde sempre o mesmo e anota os caminhos pedidos. */
function subirServidorFalso(status: number, corpo: unknown): Promise<ServidorFalso> {
  const chamadas: string[] = [];
  return new Promise((resolve) => {
    const servidor = createServer((requisicao, resposta) => {
      chamadas.push(requisicao.url ?? '');
      resposta.writeHead(status, { 'content-type': 'application/json' });
      resposta.end(JSON.stringify(corpo));
    });
    servidor.listen(0, '127.0.0.1', () => {
      const endereco = servidor.address();
      const porta = typeof endereco === 'object' && endereco ? endereco.port : 0;
      resolve({ url: `http://127.0.0.1:${porta}`, servidor, chamadas });
    });
  });
}

function criarCredenciais(parametros: {
  urlDaPonte: string;
  sessaoDoDesktop?: SessaoDoDesktop;
}): Credenciais {
  return new Credenciais(
    new PonteDoDesktop(parametros.urlDaPonte, arquivoDeToken),
    parametros.sessaoDoDesktop ?? new SessaoDoDesktop(),
  );
}

describe('Credenciais', () => {
  it('consulta o cofre do shell desktop', async () => {
    const shell = await subirServidorFalso(200, { usuario: 'usuario', definido: true });

    try {
      const status = await criarCredenciais({ urlDaPonte: shell.url }).status('sankhya-erp');

      assert.equal(status.definido, true);
      assert.equal(status.usuario, 'usuario');
      assert.deepEqual(shell.chamadas, ['/credentials/sankhya-erp']);
    } finally {
      shell.servidor.close();
    }
  });

  it('propaga o erro de negócio devolvido pelo shell', async () => {
    const shell = await subirServidorFalso(400, { erro: 'corpo inválido' });

    try {
      const credenciais = criarCredenciais({ urlDaPonte: shell.url });

      await assert.rejects(() => credenciais.gravar('u', 's'), PonteDoDesktopError);
    } finally {
      shell.servidor.close();
    }
  });

  it('grava e remove o Sankhya ID numa rota só, para os dois sistemas', async () => {
    const shell = await subirServidorFalso(200, { usuario: 'ana', definido: true });

    try {
      const credenciais = criarCredenciais({ urlDaPonte: shell.url });
      const gravado = await credenciais.gravar('ana', 'segredo');
      await credenciais.remover();

      assert.deepEqual(gravado, { usuario: 'ana', definido: true, aviso: '' });
      assert.deepEqual(shell.chamadas, ['/credentials/id', '/credentials/id']);
    } finally {
      shell.servidor.close();
    }
  });

  it('esquece a sessão do Experience empurrada pelo shell ao remover o Sankhya ID', async () => {
    const shell = await subirServidorFalso(200, { usuario: '', definido: false });
    const sessaoDoDesktop = new SessaoDoDesktop();
    sessaoDoDesktop.definir({ usuario: 'ana', token: 'jwt', expira: '' });

    try {
      await criarCredenciais({ urlDaPonte: shell.url, sessaoDoDesktop }).remover();

      assert.equal(sessaoDoDesktop.obter(), undefined);
    } finally {
      shell.servidor.close();
    }
  });

  it('consulta a agenda e as negociações pela aba ERP do shell', async () => {
    const shell = await subirServidorFalso(200, { conteudo: '{"status":"1"}' });

    try {
      const credenciais = criarCredenciais({ urlDaPonte: shell.url });
      const agenda = await credenciais.consultarAgendaDeRecursos('01/09/2026', '30/09/2026');
      await credenciais.consultarNegociacoesDoParceiro(42);

      assert.equal(agenda.conteudo, '{"status":"1"}');
      assert.deepEqual(shell.chamadas, ['/agenda/fetch', '/agenda/negociacoes']);
    } finally {
      shell.servidor.close();
    }
  });

  it('entrega o JWT empurrado pelo shell sem consultar o cofre', async () => {
    const sessaoDoDesktop = new SessaoDoDesktop();
    sessaoDoDesktop.definir({ usuario: 'usuario', token: 'jwt-da-guia', expira: '' });
    const credenciais = criarCredenciais({
      urlDaPonte: URL_SEM_NINGUEM_ESCUTANDO,
      sessaoDoDesktop,
    });

    const segredo = await credenciais.revelar('sankhya-experience');

    assert.equal(segredo.token, 'jwt-da-guia');
    assert.equal(segredo.senha, '');
  });

  it('no status, soma a sessão empurrada ao pedido que o shell guarda', async () => {
    const sessaoDoDesktop = new SessaoDoDesktop();
    const venceEm = new Date(Date.now() + 60 * 60_000).toISOString();
    sessaoDoDesktop.definir({ usuario: 'usuario', token: 'jwt-da-guia', expira: venceEm });
    const shell = await subirServidorFalso(200, {
      usuario: 'do-cofre',
      definido: true,
      pedido: '',
    });

    try {
      const credenciais = criarCredenciais({ urlDaPonte: shell.url, sessaoDoDesktop });
      const status = await credenciais.status('sankhya-experience');

      assert.equal(status.sessaoCapturada, true);
      assert.equal(status.estado, 'conectado');
      assert.equal(status.venceEm, venceEm);
      assert.deepEqual(shell.chamadas, ['/credentials/sankhya-experience']);
    } finally {
      shell.servidor.close();
    }
  });

  it('o pedido de código do shell deixa o selo em pede-código, mesmo com o token empurrado', async () => {
    const sessaoDoDesktop = new SessaoDoDesktop();
    const venceEm = new Date(Date.now() + 60 * 60_000).toISOString();
    sessaoDoDesktop.definir({ usuario: 'usuario', token: 'jwt-da-guia', expira: venceEm });
    const shell = await subirServidorFalso(200, { definido: true, pedido: 'codigo' });

    try {
      const credenciais = criarCredenciais({ urlDaPonte: shell.url, sessaoDoDesktop });

      assert.equal((await credenciais.status('sankhya-experience')).estado, 'pede-codigo');
    } finally {
      shell.servidor.close();
    }
  });

  it('não usa a sessão empurrada do Experience para o ERP', async () => {
    const sessaoDoDesktop = new SessaoDoDesktop();
    sessaoDoDesktop.definir({ usuario: 'usuario', token: 'jwt-da-guia', expira: '' });
    const shell = await subirServidorFalso(200, { usuario: 'do-cofre', token: 'jwt-do-cofre' });

    try {
      const credenciais = criarCredenciais({ urlDaPonte: shell.url, sessaoDoDesktop });
      const segredo = await credenciais.revelar('sankhya-erp');

      assert.equal(segredo.token, 'jwt-do-cofre');
    } finally {
      shell.servidor.close();
    }
  });

  it('revela só a senha do Sankhya ID, mesmo com sessão empurrada do Experience', async () => {
    const sessaoDoDesktop = new SessaoDoDesktop();
    sessaoDoDesktop.definir({ usuario: 'usuario', token: 'jwt-da-guia', expira: '' });
    const shell = await subirServidorFalso(200, { senha: 'senha-do-cofre', token: 'jwt' });

    try {
      const credenciais = criarCredenciais({ urlDaPonte: shell.url, sessaoDoDesktop });
      const senha = await credenciais.revelarSenha();

      assert.equal(senha, 'senha-do-cofre');
      assert.deepEqual(shell.chamadas, ['/credentials/id/reveal']);
    } finally {
      shell.servidor.close();
    }
  });

  it('informa indisponível quando o shell não responde', async () => {
    const credenciais = criarCredenciais({ urlDaPonte: URL_SEM_NINGUEM_ESCUTANDO });

    assert.equal(await credenciais.disponivel(), false);
  });
});

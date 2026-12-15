import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { after, describe, it } from 'node:test';
import Fastify, { type FastifyInstance } from 'fastify';
import { RepositorioClientesArquivo } from '../repositorio/arquivo/repositorioClientesArquivo.ts';
import { RepositorioConfiguracaoArquivo } from '../repositorio/arquivo/repositorioConfiguracaoArquivo.ts';
import { registrarRotasDeClientes } from './rotasClientes.ts';

const TOKEN_DO_SHELL = 'token-do-shell';
const ID_INEXISTENTE = '00000000-0000-4000-8000-000000000000';

const pasta = mkdtempSync(join(tmpdir(), 'hub-snk-rotas-clientes-'));
const arquivoDeToken = join(pasta, 'desktop-token.txt');
writeFileSync(arquivoDeToken, TOKEN_DO_SHELL);

after(() => rmSync(pasta, { recursive: true, force: true }));

async function criarCenario(): Promise<{
  servidor: FastifyInstance;
  caminhoDaSenha: string;
}> {
  const pastaDeDados = mkdtempSync(join(pasta, 'dados-'));
  const repositorio = new RepositorioClientesArquivo(pastaDeDados);
  const cliente = await repositorio.criar({ nome: 'Indústria Alfa' });
  const base = await repositorio.adicionarBase(cliente.id, {
    url: 'https://alfa.sankhyacloud.com.br/mge',
    tipo: 'producao',
    usuario: 'usuario',
    senha: 'senha-da-base',
  });

  const servidor = Fastify();
  registrarRotasDeClientes(
    servidor,
    repositorio,
    new RepositorioConfiguracaoArquivo(pastaDeDados),
    arquivoDeToken,
  );

  return { servidor, caminhoDaSenha: `/api/clientes/${cliente.id}/bases/${base.id}/senha` };
}

describe('POST /api/clientes/:id/bases/:idBase/senha', () => {
  it('entrega a senha da base ao shell desktop', async () => {
    const { servidor, caminhoDaSenha } = await criarCenario();

    const resposta = await servidor.inject({
      method: 'POST',
      url: caminhoDaSenha,
      headers: { 'x-hub-token': TOKEN_DO_SHELL },
    });

    assert.equal(resposta.statusCode, 200);
    assert.deepEqual(resposta.json(), { usuario: 'usuario', senha: 'senha-da-base' });
  });

  it('não entrega a senha sem o token do shell', async () => {
    const { servidor, caminhoDaSenha } = await criarCenario();

    const resposta = await servidor.inject({ method: 'POST', url: caminhoDaSenha });

    assert.equal(resposta.statusCode, 401);
    assert.equal(resposta.body.includes('senha-da-base'), false);
  });

  it('responde 404 para base que não existe', async () => {
    const { servidor, caminhoDaSenha } = await criarCenario();
    const caminhoDeOutraBase = caminhoDaSenha.replace(/bases\/[^/]+/, `bases/${ID_INEXISTENTE}`);

    const resposta = await servidor.inject({
      method: 'POST',
      url: caminhoDeOutraBase,
      headers: { 'x-hub-token': TOKEN_DO_SHELL },
    });

    assert.equal(resposta.statusCode, 404);
  });
});

describe('DELETE /api/clientes/:id', () => {
  it('avisa quem depende do cliente depois de excluí-lo', async () => {
    const pastaDeDados = mkdtempSync(join(pasta, 'dados-'));
    const repositorio = new RepositorioClientesArquivo(pastaDeDados);
    const cliente = await repositorio.criar({ nome: 'Indústria Alfa' });
    const removidos: string[] = [];
    const servidor = Fastify();
    registrarRotasDeClientes(
      servidor,
      repositorio,
      new RepositorioConfiguracaoArquivo(pastaDeDados),
      arquivoDeToken,
      async (clienteId) => {
        removidos.push(clienteId);
      },
    );

    const resposta = await servidor.inject({
      method: 'DELETE',
      url: `/api/clientes/${cliente.id}`,
    });

    assert.equal(resposta.statusCode, 204);
    assert.deepEqual(removidos, [cliente.id]);
  });
});

describe('branchPrincipal do repositório', () => {
  async function criarCenarioDeRepositorios(): Promise<{
    servidor: FastifyInstance;
    idDoCliente: string;
    pastaDoRepositorio: string;
  }> {
    const pastaDeDados = mkdtempSync(join(pasta, 'dados-'));
    const repositorio = new RepositorioClientesArquivo(pastaDeDados);
    const cliente = await repositorio.criar({ nome: 'Indústria Alfa' });
    const servidor = Fastify();
    registrarRotasDeClientes(
      servidor,
      repositorio,
      new RepositorioConfiguracaoArquivo(pastaDeDados),
      arquivoDeToken,
    );

    const pastaDoRepositorio = mkdtempSync(join(pasta, 'repo-'));
    const pastaDoOrigin = join(pastaDoRepositorio, '.git', 'refs', 'remotes', 'origin');
    mkdirSync(pastaDoOrigin, { recursive: true });
    writeFileSync(join(pastaDoOrigin, 'HEAD'), 'ref: refs/remotes/origin/develop\n');

    return { servidor, idDoCliente: cliente.id, pastaDoRepositorio };
  }

  it('branch vazia ao cadastrar vem do origin/HEAD; sem ele, fica sem branch', async () => {
    const { servidor, idDoCliente, pastaDoRepositorio } = await criarCenarioDeRepositorios();
    const pastaComum = mkdtempSync(join(pasta, 'comum-'));

    const semBranch = await servidor.inject({
      method: 'POST',
      url: `/api/clientes/${idDoCliente}/repositorios`,
      payload: { caminhoLocal: pastaDoRepositorio, branchPrincipal: '   ', url: '' },
    });
    const semGit = await servidor.inject({
      method: 'POST',
      url: `/api/clientes/${idDoCliente}/repositorios`,
      payload: { caminhoLocal: pastaComum },
    });

    assert.equal(semBranch.statusCode, 201);
    assert.equal(semBranch.json().branchPrincipal, 'develop');
    assert.equal(semBranch.json().url, undefined);
    assert.equal(semGit.statusCode, 201);
    assert.deepEqual(Object.keys(semGit.json()).sort(), ['caminhoLocal', 'id']);
  });

  it('exige o diretório e recusa URL preenchida que não é http/https', async () => {
    const { servidor, idDoCliente, pastaDoRepositorio } = await criarCenarioDeRepositorios();

    const semDiretorio = await servidor.inject({
      method: 'POST',
      url: `/api/clientes/${idDoCliente}/repositorios`,
      payload: { caminhoLocal: '  ' },
    });
    const urlInvalida = await servidor.inject({
      method: 'POST',
      url: `/api/clientes/${idDoCliente}/repositorios`,
      payload: { caminhoLocal: pastaDoRepositorio, url: 'git@github.com:grupo/projeto.git' },
    });

    assert.equal(semDiretorio.statusCode, 400);
    assert.equal(semDiretorio.json().mensagem, 'Informe o diretório.');
    assert.equal(urlInvalida.statusCode, 400);
  });

  it('recusa diretório repetido no cliente (maiúsculas e barra final) e URL repetida só se preenchida', async () => {
    const { servidor, idDoCliente } = await criarCenarioDeRepositorios();
    const cadastrar = (payload: object) =>
      servidor.inject({
        method: 'POST',
        url: `/api/clientes/${idDoCliente}/repositorios`,
        payload,
      });

    const alfa = join(pasta, 'Projetos', 'Alfa');

    const primeiro = await cadastrar({ caminhoLocal: alfa });
    const mesmaPasta = await cadastrar({ caminhoLocal: `${alfa.toUpperCase()}${sep}` });
    const outraSemUrl = await cadastrar({ caminhoLocal: join(pasta, 'Beta') });
    const comUrl = await cadastrar({ caminhoLocal: join(pasta, 'Gama'), url: 'https://x.com/g' });
    const mesmaUrl = await cadastrar({
      caminhoLocal: join(pasta, 'Delta'),
      url: 'https://x.com/G',
    });
    const editarParaPastaRepetida = await servidor.inject({
      method: 'PUT',
      url: `/api/clientes/${idDoCliente}/repositorios/${outraSemUrl.json().id}`,
      payload: { caminhoLocal: `${alfa.toLowerCase()}/` },
    });

    assert.equal(primeiro.statusCode, 201);
    assert.equal(mesmaPasta.statusCode, 409);
    assert.match(mesmaPasta.json().mensagem, /diretório/);
    assert.equal(outraSemUrl.statusCode, 201);
    assert.equal(comUrl.statusCode, 201);
    assert.equal(mesmaUrl.statusCode, 409);
    assert.equal(editarParaPastaRepetida.statusCode, 409);
  });

  it('na importação em lote, a branch é opcional e vem do origin/HEAD quando ausente', async () => {
    const { servidor, pastaDoRepositorio } = await criarCenarioDeRepositorios();
    const semOrigin = mkdtempSync(join(pasta, 'sem-origin-'));

    const resposta = await servidor.inject({
      method: 'POST',
      url: '/api/clientes/importacao-de-repositorios',
      payload: {
        repositorios: [
          {
            nomeDoCliente: 'Beta',
            url: 'https://exemplo.com/beta.git',
            caminhoLocal: pastaDoRepositorio,
          },
          {
            nomeDoCliente: 'Gama',
            url: 'https://exemplo.com/gama.git',
            caminhoLocal: semOrigin,
            branchPrincipal: 'producao',
          },
          {
            nomeDoCliente: 'Delta',
            url: 'https://exemplo.com/delta.git',
            caminhoLocal: mkdtempSync(join(pasta, 'sem-head-')),
          },
        ],
      },
    });
    const clientes = (await servidor.inject({ method: 'GET', url: '/api/clientes' })).json();
    const branchPorNome = Object.fromEntries(
      clientes.map((item: { nome: string; repositorios: { branchPrincipal?: string }[] }) => [
        item.nome,
        item.repositorios[0]?.branchPrincipal,
      ]),
    );

    assert.equal(resposta.statusCode, 201);
    assert.equal(branchPorNome['Beta'], 'develop');
    assert.equal(branchPorNome['Gama'], 'producao');
    assert.equal(branchPorNome['Delta'], undefined);
  });

  it('importa repositório sem URL e recusa diretório repetido no lote ou já cadastrado', async () => {
    const { servidor, idDoCliente, pastaDoRepositorio } = await criarCenarioDeRepositorios();
    const importar = (repositorios: object[]) =>
      servidor.inject({
        method: 'POST',
        url: '/api/clientes/importacao-de-repositorios',
        payload: { repositorios },
      });

    const semUrl = await importar([{ nomeDoCliente: 'Beta', caminhoLocal: pastaDoRepositorio }]);
    const repo = join(pasta, 'Repo');
    const repetidoNoLote = await importar([
      { nomeDoCliente: 'Gama', caminhoLocal: repo },
      { nomeDoCliente: 'gama', caminhoLocal: `${repo.toLowerCase()}${sep}` },
    ]);
    const jaCadastradoNoCliente = join(pasta, 'Ja', 'Cadastrado');
    await servidor.inject({
      method: 'POST',
      url: `/api/clientes/${idDoCliente}/repositorios`,
      payload: { caminhoLocal: jaCadastradoNoCliente },
    });
    const jaCadastrado = await importar([
      { nomeDoCliente: 'Indústria Alfa', caminhoLocal: jaCadastradoNoCliente.toUpperCase() },
    ]);

    assert.equal(semUrl.statusCode, 201);
    assert.equal(repetidoNoLote.statusCode, 409);
    assert.equal(jaCadastrado.statusCode, 409);
  });
});

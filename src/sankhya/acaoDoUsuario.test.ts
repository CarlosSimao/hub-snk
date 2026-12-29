import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import Fastify from 'fastify';
import {
  CABECALHO_DA_ACAO_DO_USUARIO,
  ehAcaoDoUsuario,
  PARAMETRO_DA_ACAO_DO_USUARIO,
  registrarAcaoDoUsuario,
} from './acaoDoUsuario.ts';
import { Credenciais } from './credenciais.ts';
import { PonteDoDesktop } from './ponteDoDesktop.ts';
import { SessaoDoDesktop } from './sessaoDoDesktop.ts';

/** Rota que responde o que a requisição sabe de si: o que o Experience e a Agenda consultam. */
function montar() {
  const credenciais = new Credenciais(
    new PonteDoDesktop('http://127.0.0.1:1', 'sem-token.txt'),
    new SessaoDoDesktop(),
  );
  const servidor = Fastify();
  registrarAcaoDoUsuario(servidor);
  servidor.get('/consulta', async () => {
    // Depois de um `await`, como numa consulta de verdade: o contexto atravessa.
    await new Promise((resolve) => setImmediate(resolve));
    return { acaoDoUsuario: ehAcaoDoUsuario(), segundoPlano: credenciais.emSegundoPlano };
  });
  return servidor;
}

describe('ação do usuário', () => {
  it('sem a marca do painel é segundo plano: a consulta automática não abre janela de login', async () => {
    const resposta = await montar().inject({ method: 'GET', url: '/consulta' });

    assert.deepEqual(resposta.json(), { acaoDoUsuario: false, segundoPlano: true });
  });

  it('com o cabeçalho ou com o parâmetro do painel, é a ação do usuário', async () => {
    const servidor = montar();
    const peloCabecalho = await servidor.inject({
      method: 'GET',
      url: '/consulta',
      headers: { [CABECALHO_DA_ACAO_DO_USUARIO]: '1' },
    });
    const pelaQuery = await servidor.inject({
      method: 'GET',
      url: `/consulta?${PARAMETRO_DA_ACAO_DO_USUARIO}=1`,
    });

    assert.deepEqual(peloCabecalho.json(), { acaoDoUsuario: true, segundoPlano: false });
    assert.deepEqual(pelaQuery.json(), { acaoDoUsuario: true, segundoPlano: false });
  });

  it('fora de requisição (o alerta da agenda) nunca é a ação do usuário', () => {
    assert.equal(ehAcaoDoUsuario(), false);
  });
});

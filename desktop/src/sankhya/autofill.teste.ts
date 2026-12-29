import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync } from 'node:fs';
import Module from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { InfoBaseCliente } from '../interface/tabs';

const perfil = mkdtempSync(join(tmpdir(), 'hub-snk-autofill-'));
const avisos: string[] = [];

class NotificacaoFalsa extends EventEmitter {
  static isSupported() {
    return true;
  }
  constructor(private readonly opcoes: { title: string; body: string }) {
    super();
  }
  show() {
    avisos.push(`${this.opcoes.title} ${this.opcoes.body}`);
  }
}

const modulo = Module as unknown as {
  _load: (nome: string, ...resto: unknown[]) => unknown;
};
const carregarOriginal = modulo._load;
modulo._load = (nome, ...resto) =>
  nome === 'electron'
    ? {
        app: { getPath: () => perfil, getVersion: () => '0.0.0' },
        Notification: NotificacaoFalsa,
      }
    : carregarOriginal.call(Module, nome, ...resto);

const senhas = new Map<string, string>();
const usuarios = new Map<string, string>();
globalThis.fetch = (async (url: string) => {
  const baseId = /bases\/([^/]+)\/senha/.exec(String(url))?.[1] ?? '';
  return Response.json({ usuario: usuarios.get(baseId) ?? 'ana', senha: senhas.get(baseId) });
}) as typeof fetch;

const { tentarAutofill } = require('./autofill') as typeof import('./autofill');

const ORIGEM = 'https://alfa.exemplo';
const ESPERA_DO_VEREDITO_MS = 2_500;
const NA_TELA_DE_LOGIN = { carregada: true, campoDeSenha: true, codigo: false, recusa: false };

/** A guia na tela de login; `aposEnvio` é o que a página mostra depois do clique em entrar. */
function guia(aposEnvio: Partial<typeof NA_TELA_DE_LOGIN>, enderecoAposEnvio = `${ORIGEM}/mge/`) {
  let envios = 0;
  let fechada = false;
  const webContents = Object.assign(new EventEmitter(), {
    isDestroyed: () => fechada,
    getURL: () => (envios ? enderecoAposEnvio : `${ORIGEM}/mge/`),
    executeJavaScript: async (script: string) => {
      if (script.includes('campoDeSenha')) {
        return envios ? { ...NA_TELA_DE_LOGIN, ...aposEnvio } : NA_TELA_DE_LOGIN;
      }
      if (script.includes("etapa: 'senha'")) return { ok: true, etapa: 'senha' };
      envios += 1;
      return true;
    },
  });
  webContents.once('destroyed', () => (fechada = true));
  return { view: { webContents } as never, envios: () => envios, webContents };
}

function acesso(baseId: string): InfoBaseCliente {
  senhas.set(baseId, `segredo-de-${baseId}`);
  return {
    clienteId: 'c1',
    baseId,
    clienteNome: 'Alfa',
    ambiente: 'producao',
    usuario: 'ana',
    temSenha: true,
  };
}

const esperar = () => new Promise((resolver) => setTimeout(resolver, ESPERA_DO_VEREDITO_MS));

async function abrir(info: InfoBaseCliente, ...tela: Parameters<typeof guia>) {
  const aberta = guia(...tela);
  await tentarAutofill(aberta.view, info, ORIGEM);
  await esperar();
  aberta.webContents.emit('destroyed');
  return aberta.envios();
}

describe('senha recusada da base', { concurrency: true }, () => {
  it('não é enviada de novo ao reabrir a guia, e o usuário é avisado', async () => {
    const info = acesso('recusada');
    assert.equal(await abrir(info, { recusa: true }), 1);
    assert.equal(await abrir(info, { recusa: true }), 0);
    assert.equal(avisos.filter((aviso) => aviso.includes('Alfa')).length >= 2, true);
  });

  it('volta a ser enviada quando a senha ou o usuário do cadastro muda', async () => {
    const info = acesso('corrigida');
    await abrir(info, { recusa: true });
    senhas.set('corrigida', 'outra');
    assert.equal(await abrir(info, { recusa: true }), 1);
    usuarios.set('corrigida', 'bia');
    assert.equal(await abrir({ ...info, usuario: 'bia' }, { recusa: true }), 1);
  });

  it('senha de um cadastro cujo usuário já mudou não é enviada com o usuário antigo', async () => {
    const info = acesso('trocada');
    usuarios.set('trocada', 'bia');
    assert.equal(await abrir(info, {}), 0);
  });

  it('servidor fora ou sessão expirada, sem a mensagem de recusa, não suspende', async () => {
    const info = acesso('sem-resposta');
    assert.equal(await abrir(info, {}), 1);
    assert.equal(await abrir(info, {}), 1);
  });

  it('mensagem de senha inválida já dentro do sistema não é recusa do login', async () => {
    const info = acesso('dentro');
    const dentro = [{ recusa: true, campoDeSenha: false }, `${ORIGEM}/mge/system.jsp`] as const;
    assert.equal(await abrir(info, ...dentro), 1);
    assert.equal(await abrir(info, ...dentro), 1);
  });

  it('limpar a sessão não reenvia a senha recusada nem a que ficou sem confirmação', async () => {
    for (const tela of [{ recusa: true }, {}]) {
      const info = acesso(`limpeza-${Object.keys(tela).length}`);
      assert.equal(await abrir(info, tela), 1);
      const limpa = guia(tela);
      await tentarAutofill(limpa.view, info, ORIGEM, true);
      await esperar();
      limpa.webContents.emit('destroyed');
      assert.equal(limpa.envios(), 0);
    }
  });

  it('limpar a sessão entra de novo quando a senha tinha sido aceita', async () => {
    const info = acesso('aceita');
    const dentro = [{ campoDeSenha: false }, `${ORIGEM}/mge/system.jsp`] as const;
    assert.equal(await abrir(info, ...dentro), 1);
    const limpa = guia(...dentro);
    await tentarAutofill(limpa.view, info, ORIGEM, true);
    await esperar();
    limpa.webContents.emit('destroyed');
    assert.equal(limpa.envios(), 1);
  });

  it('a senha não vai para o log nem para o aviso', async () => {
    await abrir(acesso('sigilo'), { recusa: true });
    const log = readFileSync(join(perfil, 'log', 'desktop.log'), 'utf8');
    assert.doesNotMatch(`${log} ${avisos.join(' ')}`, /segredo-de-/);
  });
});

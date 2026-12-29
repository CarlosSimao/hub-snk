import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { PonteDoDesktop, PonteDoDesktopError } from './ponteDoDesktop.ts';
import {
  bancoDoSegredo,
  CredencialDoVaultIncompletaError,
  normalizarNome,
  sugerirPasta,
  Vault,
} from './vault.ts';

const pasta = mkdtempSync(join(tmpdir(), 'hub-snk-vault-'));
const arquivoDeToken = join(pasta, 'token.txt');
writeFileSync(arquivoDeToken, 'token-de-teste');

after(() => rmSync(pasta, { recursive: true, force: true }));

const PASTAS = ['agroflora', 'comellitransportes', 'konicaminoltabs', 'santacruz'].map((nome) => ({
  mount: 'carlos.nascimento',
  pasta: nome,
}));

const SEGREDO_COMPLETO = {
  hostname: 'db.exemplo.local',
  port: '1521',
  servicename: 'ORCL',
  username: 'usuario',
  password: 'senha',
};

/** Shell falso que responde sempre o mesmo, como a ponte do desktop. */
function subirShellFalso(
  status: number,
  corpo: unknown,
): Promise<{ url: string; servidor: Server }> {
  return new Promise((resolve) => {
    const servidor = createServer((_requisicao, resposta) => {
      resposta.writeHead(status, { 'content-type': 'application/json' });
      resposta.end(JSON.stringify(corpo));
    });
    servidor.listen(0, '127.0.0.1', () => {
      const endereco = servidor.address();
      const porta = typeof endereco === 'object' && endereco ? endereco.port : 0;
      resolve({ url: `http://127.0.0.1:${porta}`, servidor });
    });
  });
}

describe('normalizarNome', () => {
  it('tira acento, espaço, pontuação e maiúsculas', () => {
    assert.equal(normalizarNome('Konica Minolta B.S. — Ação'), 'konicaminoltabsacao');
  });
});

describe('sugerirPasta', () => {
  it('escolhe a pasta igual ao nome normalizado', () => {
    assert.equal(sugerirPasta('Comelli Transportes', PASTAS)?.pasta, 'comellitransportes');
  });

  it('escolhe a pasta contida no nome do cliente', () => {
    assert.equal(sugerirPasta('Agroflora Ltda', PASTAS)?.pasta, 'agroflora');
  });

  it('escolhe a pasta que contém o nome do cliente', () => {
    assert.equal(sugerirPasta('Konica Minolta', PASTAS)?.pasta, 'konicaminoltabs');
  });

  it('cai na mais semelhante quando nenhuma contém a outra', () => {
    assert.equal(sugerirPasta('Agrofolra', PASTAS)?.pasta, 'agroflora');
  });

  it('não sugere nada quando nenhuma é parecida', () => {
    assert.equal(sugerirPasta('Padaria Pão Quente', PASTAS), null);
  });

  it('não casa sigla curta por estar contida', () => {
    assert.equal(sugerirPasta('SA', PASTAS), null);
  });

  it('não sugere nada sem nome de cliente', () => {
    assert.equal(sugerirPasta('', PASTAS), null);
  });
});

describe('bancoDoSegredo', () => {
  it('traduz o segredo para Oracle por service name', () => {
    assert.deepEqual(bancoDoSegredo(SEGREDO_COMPLETO), {
      sgbd: 'oracle',
      identificadorOracle: 'service-name',
      host: 'db.exemplo.local',
      porta: 1521,
      nomeDoServico: 'ORCL',
      usuario: 'usuario',
      senha: 'senha',
    });
  });

  it('aceita a porta como número', () => {
    assert.equal(bancoDoSegredo({ ...SEGREDO_COMPLETO, port: 1521 }).porta, 1521);
  });

  it('recusa o segredo sem algum campo, dizendo quais e sem mostrar valores', () => {
    const { password: _semSenha, servicename: _semServico, ...incompleto } = SEGREDO_COMPLETO;
    assert.throws(
      () => bancoDoSegredo(incompleto),
      (erro: Error) =>
        erro instanceof CredencialDoVaultIncompletaError &&
        erro.message.includes('servicename, password') &&
        !erro.message.includes('db.exemplo.local'),
    );
  });

  it('recusa porta que não é número de porta', () => {
    assert.throws(
      () => bancoDoSegredo({ ...SEGREDO_COMPLETO, port: '15x21' }),
      CredencialDoVaultIncompletaError,
    );
  });

  it('recusa porta fora da faixa de 1 a 65535', () => {
    for (const port of ['0', '65536', 70000, '-1']) {
      assert.throws(
        () => bancoDoSegredo({ ...SEGREDO_COMPLETO, port }),
        CredencialDoVaultIncompletaError,
        String(port),
      );
    }
  });
});

describe('Vault', () => {
  it('lê o segredo pelo shell e devolve o banco', async () => {
    const shell = await subirShellFalso(200, { segredo: SEGREDO_COMPLETO });
    try {
      const vault = new Vault(new PonteDoDesktop(shell.url, arquivoDeToken));
      const banco = await vault.lerBanco(PASTAS[0]!, 'prd');
      assert.equal(banco.host, 'db.exemplo.local');
    } finally {
      shell.servidor.close();
    }
  });

  it('repassa a falha do shell com o status e a mensagem dele', async () => {
    const shell = await subirShellFalso(404, { erro: 'não existe agroflora/tst no Vault' });
    try {
      const vault = new Vault(new PonteDoDesktop(shell.url, arquivoDeToken));
      await assert.rejects(
        vault.lerBanco(PASTAS[0]!, 'tst'),
        (erro: Error) =>
          erro instanceof PonteDoDesktopError &&
          erro.status === 404 &&
          erro.message === 'não existe agroflora/tst no Vault',
      );
    } finally {
      shell.servidor.close();
    }
  });

  it('não preenche nada quando o segredo vem incompleto', async () => {
    const shell = await subirShellFalso(200, { segredo: { hostname: 'db.exemplo.local' } });
    try {
      const vault = new Vault(new PonteDoDesktop(shell.url, arquivoDeToken));
      await assert.rejects(vault.lerBanco(PASTAS[0]!, 'prd'), CredencialDoVaultIncompletaError);
    } finally {
      shell.servidor.close();
    }
  });
});

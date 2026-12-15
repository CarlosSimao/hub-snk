import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';
import { ehTextoDeSenhaRecusada, scriptLerLogin, veredito } from './senhaRecusada';
import { scriptEhTelaDeCodigo } from './telaDeCodigo';

/** Roda o script numa página de mentira, com um nó de texto visível por item. */
function rodarNaPagina(script: string, textos: string[]): unknown {
  const pai = { tagName: 'DIV', getClientRects: () => [1] };
  const document = {
    readyState: 'complete',
    querySelectorAll: () => [],
    createTreeWalker: () => {
      const nos = textos.map((nodeValue) => ({ nodeValue, parentElement: pai }));
      return { nextNode: () => nos.shift() ?? null };
    },
  };
  return runInNewContext(script, { document, NodeFilter: { SHOW_TEXT: 4 } });
}

describe('leitura da tela depois do envio', () => {
  const recusa = (textos: string[]) =>
    (rodarNaPagina(scriptLerLogin(), textos) as { recusa: boolean }).recusa;

  it('não junta textos vizinhos numa recusa que a tela não mostra', () => {
    assert.equal(recusa(['Sessão inválida', 'Usuário', 'Senha']), false);
    assert.equal(recusa(['Usuário', 'Código inválido']), false);
    assert.equal(recusa(['Entrar', 'Usuário/Senha inválido.']), true);
  });

  it('a tela do código continua reconhecida com o texto partido', () => {
    assert.equal(rodarNaPagina(scriptEhTelaDeCodigo(), ['Código de', 'verificação']), true);
  });
});

describe('ehTextoDeSenhaRecusada', () => {
  it('reconhece a mensagem de usuário ou senha errados', () => {
    const recusas = [
      'Usuário/Senha inválido.',
      '[LDAP] Usuário / Senha inválida.',
      'Usuário ou senha inválidos',
      'Senha incorreta',
      'Login ou senha incorretos.',
      'Credenciais inválidas',
      'Inválido: usuário ou senha',
    ];
    for (const texto of recusas) assert.equal(ehTextoDeSenhaRecusada(texto), true, texto);
  });

  it('não confunde com sessão, bloqueio, rede nem com a própria tela de login', () => {
    const outros = [
      'Usuário Senha Entrar Esqueci minha senha',
      'Sua sessão expirou. Informe usuário e senha.',
      'Usuário bloqueado. Procure o administrador.',
      'Sua senha expirou. Cadastre uma nova senha.',
      'Serviço indisponível (503)',
      'Sessão inválida. Faça o login.',
    ];
    for (const texto of outros) assert.equal(ehTextoDeSenhaRecusada(texto), false, texto);
  });
});

describe('veredito', () => {
  const leitura = { carregada: true, campoDeSenha: false, codigo: false, recusa: false };

  it('a tela do código e a saída do login provam que a senha entrou', () => {
    assert.equal(veredito({ ...leitura, campoDeSenha: true, codigo: true }, true), 'aceita');
    assert.equal(veredito(leitura, false), 'aceita');
  });

  it('parado no login sem mensagem, ou ainda carregando, não conclui nada', () => {
    assert.equal(veredito({ ...leitura, campoDeSenha: true }, true), null);
    assert.equal(veredito({ ...leitura, carregada: false }, false), null);
  });
});

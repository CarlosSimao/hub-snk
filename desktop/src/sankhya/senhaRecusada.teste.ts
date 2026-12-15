import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ehTextoDeSenhaRecusada, veredito } from './senhaRecusada';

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

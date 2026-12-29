import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ehTextoDeTelaDeCodigo } from './telaDeCodigo';

describe('ehTextoDeTelaDeCodigo', () => {
  it('reconhece a tela do código do Sankhya ID e a do app autenticador', () => {
    const telasDeCodigo = [
      'Confirme sua identidade Informe o código enviado para o e-mail a***@exemplo.com',
      'Código de verificação Reenviar código em 30s Prosseguir',
      'Digite o código de verificação',
      'CODIGO DE VERIFICACAO',
    ];

    for (const texto of telasDeCodigo) assert.equal(ehTextoDeTelaDeCodigo(texto), true, texto);
  });

  it('não confunde a tela do e-mail e da senha com a do código', () => {
    const telasDeLogin = [
      'Entrar E-mail Prosseguir',
      'Senha Esqueci minha senha Entrar',
      'Faça login com o Google',
    ];

    for (const texto of telasDeLogin) assert.equal(ehTextoDeTelaDeCodigo(texto), false, texto);
  });
});

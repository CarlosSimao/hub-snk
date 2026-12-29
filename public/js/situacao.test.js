import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { atualidadeDaVerificacao, comBotaoOcupado, horaCurta } from './situacao.js';

/* Só o que o helper usa de um <button>: o teste roda no Node, sem DOM. */
function criarBotaoFalso(texto) {
  const atributos = new Map();
  return {
    disabled: false,
    childNodes: [texto],
    get textContent() {
      return this.childNodes.join('');
    },
    set textContent(valor) {
      this.childNodes = [valor];
    },
    replaceChildren(...nos) {
      this.childNodes = nos;
    },
    setAttribute: (nome, valor) => atributos.set(nome, valor),
    removeAttribute: (nome) => atributos.delete(nome),
    getAttribute: (nome) => atributos.get(nome) ?? null,
  };
}

describe('comBotaoOcupado', () => {
  it('marca aria-busy e aria-disabled (sem disabled, que tiraria o foco) e troca o rótulo', async () => {
    const botao = criarBotaoFalso('Salvar');
    let duranteAAcao;
    const resultado = await comBotaoOcupado(botao, 'Salvando…', async () => {
      duranteAAcao = {
        disabled: botao.disabled,
        ocupado: botao.getAttribute('aria-busy'),
        bloqueado: botao.getAttribute('aria-disabled'),
        texto: botao.textContent,
      };
      return 42;
    });
    assert.deepEqual(duranteAAcao, {
      disabled: false,
      ocupado: 'true',
      bloqueado: 'true',
      texto: 'Salvando…',
    });
    assert.equal(resultado, 42);
    assert.equal(botao.getAttribute('aria-busy'), null);
    assert.equal(botao.getAttribute('aria-disabled'), null);
    assert.equal(botao.textContent, 'Salvar');
  });

  it('restaura o botão quando a ação falha e repassa o erro', async () => {
    const botao = criarBotaoFalso('Excluir');
    await assert.rejects(
      comBotaoOcupado(botao, 'Excluindo…', async () => {
        throw new Error('falhou');
      }),
      /falhou/,
    );
    assert.equal(botao.getAttribute('aria-busy'), null);
    assert.equal(botao.textContent, 'Excluir');
  });

  it('não roda de novo com o botão ocupado (clique duplo)', async () => {
    const botao = criarBotaoFalso('Iniciar');
    let execucoes = 0;
    const acao = async () => {
      execucoes += 1;
      await new Promise((resolver) => setTimeout(resolver, 5));
    };
    await Promise.all([
      comBotaoOcupado(botao, 'Iniciando…', acao),
      comBotaoOcupado(botao, 'Iniciando…', acao),
    ]);
    assert.equal(execucoes, 1);
  });

  it('não roda com o botão desabilitado por outro motivo', async () => {
    const botao = criarBotaoFalso('Lançar');
    botao.disabled = true;
    let rodou = false;
    await comBotaoOcupado(botao, 'Lançando…', async () => {
      rodou = true;
    });
    assert.equal(rodou, false);
  });

  it('sem rótulo de andamento mantém o conteúdo (botão de ícone)', async () => {
    const botao = criarBotaoFalso('⟳');
    await comBotaoOcupado(botao, null, async () => {
      assert.equal(botao.textContent, '⟳');
    });
    assert.equal(botao.textContent, '⟳');
  });
});

describe('atualidadeDaVerificacao', () => {
  const VERIFICADO_EM = new Date(2026, 11, 10, 14, 5).getTime();
  const MINUTO = 60_000;

  it('dentro da validade só informa a hora', () => {
    assert.deepEqual(atualidadeDaVerificacao(VERIFICADO_EM, 5 * MINUTO, VERIFICADO_EM + MINUTO), {
      desatualizado: false,
      title: 'Verificado às 14:05',
      aviso: '',
    });
  });

  it('passada a validade avisa desde quando está desatualizado', () => {
    const atualidade = atualidadeDaVerificacao(
      VERIFICADO_EM,
      5 * MINUTO,
      VERIFICADO_EM + 6 * MINUTO,
    );
    assert.equal(atualidade.desatualizado, true);
    assert.equal(atualidade.aviso, 'desatualizado desde 14:05');
  });

  it('sem verificação devolve tudo vazio', () => {
    assert.deepEqual(atualidadeDaVerificacao(null, MINUTO), {
      desatualizado: false,
      title: '',
      aviso: '',
    });
  });

  it('horaCurta usa dois dígitos', () => {
    assert.equal(horaCurta(new Date(2026, 0, 1, 7, 3)), '07:03');
  });
});

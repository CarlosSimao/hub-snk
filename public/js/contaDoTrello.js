/*
 * Conta do Trello, na aba Kanban das Configurações. O Trello não devolve o token para o
 * HUB SNK: "Gerar token" abre a autorização no navegador, o Trello mostra o token e a
 * pessoa cola aqui. A publicação em si se liga em cada kanban, no cabeçalho do quadro.
 */

export function iniciarContaDoTrello({ requisitar, exibirAviso }) {
  const el = (id) => document.getElementById(id);
  const elementos = {
    situacao: el('situacao-trello'),
    blocoToken: el('bloco-trello-token'),
    botaoAutorizar: el('btn-trello-autorizar'),
    campoToken: el('campo-trello-token'),
    botaoConectar: el('btn-trello-conectar'),
    botaoDesconectar: el('btn-trello-desconectar'),
  };

  function desenhar({ configurado, conectado, usuario }) {
    elementos.blocoToken.hidden = !configurado || conectado;
    elementos.botaoDesconectar.hidden = !conectado;
    if (!configurado) {
      elementos.situacao.textContent =
        'Indisponível nesta versão: o HUB SNK foi gerado sem a chave da API do Trello.';
      return;
    }
    elementos.situacao.textContent = conectado
      ? `Conectado como @${usuario}. Ligue a publicação no cabeçalho de cada kanban.`
      : 'Publica os kanbans dos clientes no Trello, só para leitura. Gere o token no Trello, cole abaixo e conecte.';
  }

  async function carregar() {
    try {
      desenhar(await requisitar('/api/trello'));
    } catch (erro) {
      elementos.situacao.textContent = `Não foi possível ler a conta do Trello: ${erro.message}`;
    }
  }

  async function executar(botao, acao) {
    botao.disabled = true;
    try {
      await acao();
    } catch (erro) {
      exibirAviso(erro.message, 'erro');
    } finally {
      botao.disabled = false;
    }
  }

  elementos.botaoAutorizar.addEventListener('click', () =>
    executar(elementos.botaoAutorizar, async () => {
      await requisitar('/api/trello/autorizar', { metodo: 'POST' });
      elementos.campoToken.focus();
    }),
  );
  elementos.botaoConectar.addEventListener('click', () =>
    executar(elementos.botaoConectar, async () => {
      const situacao = await requisitar('/api/trello', {
        metodo: 'PUT',
        corpo: { token: elementos.campoToken.value },
      });
      elementos.campoToken.value = '';
      desenhar(situacao);
      exibirAviso('Trello conectado.');
    }),
  );
  elementos.botaoDesconectar.addEventListener('click', () =>
    executar(elementos.botaoDesconectar, async () => {
      desenhar(await requisitar('/api/trello', { metodo: 'DELETE' }));
    }),
  );

  return { carregar };
}

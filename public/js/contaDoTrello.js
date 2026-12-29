/*
 * Conta do Trello, na aba Kanban das Configurações. O Trello não devolve o token para o
 * HUB SNK: "Gerar token" abre a autorização no navegador, o Trello mostra o token e a
 * pessoa cola aqui. A publicação em si se liga em cada kanban, no cabeçalho do quadro.
 */

import { comBotaoOcupado } from './situacao.js';

/** Selo ponto + texto (padrão .selo-situacao) e a explicação logo abaixo. */
function criarSituacao(classe, textoDoSelo, explicacao) {
  const selo = document.createElement('span');
  selo.className = `selo-situacao ${classe}`;
  // Só o selo é anunciado; a explicação embaixo não muda o estado.
  selo.setAttribute('role', 'status');
  const ponto = document.createElement('span');
  ponto.className = `ponto-situacao ${classe}`;
  ponto.setAttribute('aria-hidden', 'true');
  const texto = document.createElement('span');
  texto.textContent = textoDoSelo;
  selo.append(ponto, texto);
  const paragrafo = document.createElement('span');
  paragrafo.className = 'texto-auxiliar';
  paragrafo.textContent = explicacao;
  return [selo, paragrafo];
}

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
      elementos.situacao.replaceChildren(
        ...criarSituacao(
          'neutro',
          'Indisponível',
          'Esta versão do HUB SNK foi gerada sem a chave da API do Trello.',
        ),
      );
      return;
    }
    elementos.situacao.replaceChildren(
      ...(conectado
        ? criarSituacao(
            'ok',
            `Conectado como @${usuario}`,
            'Ligue a publicação no cabeçalho de cada kanban.',
          )
        : criarSituacao(
            'neutro',
            'Desconectado',
            'Publica os kanbans dos clientes no Trello, só para leitura. Gere o token no Trello, cole abaixo e conecte.',
          )),
    );
  }

  async function carregar() {
    try {
      desenhar(await requisitar('/api/trello'));
    } catch (erro) {
      elementos.situacao.replaceChildren(
        ...criarSituacao(
          'neutro',
          'Não foi possível verificar',
          `Não foi possível ler a conta do Trello: ${erro.message}`,
        ),
      );
    }
  }

  async function executar(botao, rotuloEmAndamento, acao) {
    try {
      await comBotaoOcupado(botao, rotuloEmAndamento, acao);
    } catch (erro) {
      exibirAviso(erro.message, 'erro');
    }
  }

  elementos.botaoAutorizar.addEventListener('click', () =>
    executar(elementos.botaoAutorizar, 'Abrindo…', async () => {
      await requisitar('/api/trello/autorizar', { metodo: 'POST' });
      elementos.campoToken.focus();
    }),
  );
  elementos.botaoConectar.addEventListener('click', () =>
    executar(elementos.botaoConectar, 'Conectando…', async () => {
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
    executar(elementos.botaoDesconectar, 'Desconectando…', async () => {
      desenhar(await requisitar('/api/trello', { metodo: 'DELETE' }));
      exibirAviso('Trello desconectado.');
    }),
  );

  return { carregar };
}

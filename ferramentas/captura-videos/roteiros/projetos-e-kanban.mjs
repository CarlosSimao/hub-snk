/**
 * Vídeo da aba "Projetos e Kanban" do site (`site/videos/projetos-e-kanban.mp4`).
 *
 * O HUB SNK roda sobre os dados fictícios da captura da wiki, mais o que a página Kanban
 * semeia (`captura-wiki/roteiros/kanban.mjs`): o projeto "Portal do produtor" e o documento
 * de escopo fictício da Pesagem. O kanban e as tarefas são gravados só na pasta de dados
 * temporária da gravação.
 *
 * Nenhuma IA roda e nada chega ao Trello:
 *   - a geração por IA é a simulação da wiki (`simularRotas`): o pedido de análise não
 *     chega ao HUB SNK, a tela recebe "Analisando com a IA…" e `concluirAnalise` grava as
 *     tarefas fictícias pela API;
 *   - a conta e a publicação no Trello respondem por `simularTrello`, já conectada;
 *   - a autorização do Trello e o "Publicar agora" ficam bloqueados, e o link do board
 *     publicado não é clicado.
 */
import {
  caminhos,
  chamarApi,
  concluirAnalise,
  idDoCliente,
  simularRotas,
  simularTrello,
} from '../../captura-wiki/roteiros/kanban.mjs';

export { semear } from '../../captura-wiki/roteiros/kanban.mjs';

export const titulo = 'Projetos e Kanban';
export const texto = 'Do escopo do cliente ao quadro de tarefas, com a IA.';
export const topicos = [
  'Projetos do cliente',
  'Kanban de cada projeto',
  'Tarefas geradas por IA a partir do escopo',
  'Publicar no Trello para o cliente acompanhar',
];

const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5000;
const PAUSA_DA_JANELA_MS = 800;
/** A tela relê a análise a cada 4 s (`kanban.js`): folga para ver "Tarefas geradas". */
const ESPERA_DAS_TAREFAS_MS = 15_000;
const CLIENTE = 'Fazenda Boa Vista';
const PROJETO = 'Pesagem de rebanho';

const cardDoProjeto = (painel) => painel.locator('.card-projeto', { hasText: PROJETO });
const linhaDoKanban = (painel) => cardDoProjeto(painel).locator('.linha-kanban');

/** O que publicaria no Trello fora do que `simularTrello` responde. */
const ehPublicacaoNoTrello = (url) =>
  url.pathname === '/api/trello/autorizar' || url.pathname.endsWith('/trello/publicar');

export async function preparar({ painel, pausa }) {
  await simularRotas(painel);
  const trello = await simularTrello(painel);
  trello.conectado = true;
  await painel.route(ehPublicacaoNoTrello, (rota) => rota.abort());

  await painel.click('#btn-visualizacao-clientes');
  await painel.locator('.item-cliente', { hasText: CLIENTE }).click();
  await painel.waitForSelector('.detalhe-abas');
  await painel.mouse.move(0, 0);
  await pausa(1000);
}

async function mostrarProjeto(cena) {
  const { painel, legenda, pausa } = cena;
  await legenda(
    painel,
    'Projetos do cliente',
    'Cada entrega do cliente num cartão, com anotações, links e o kanban.',
    { lado: 'direita' },
  );
  await cena.clicar(painel, painel.locator('.detalhe-abas button', { hasText: 'Projetos' }));
  await cena.apontar(painel, cardDoProjeto(painel));
  await pausa(LEITURA_CURTA_MS);
  await cena.clicar(
    painel,
    cardDoProjeto(painel).locator('[aria-label="Exibir informações do projeto"]'),
  );
  await cena.apontar(painel, cardDoProjeto(painel).locator('textarea'));
  await pausa(LEITURA_MS);
}

async function enviarEscopo(cena) {
  const { painel, legenda, pausa } = cena;
  await cena.clicar(painel, cardDoProjeto(painel).locator('[aria-label="Novo kanban"]'), {
    pausaDepois: PAUSA_DA_JANELA_MS,
  });
  await painel.waitForSelector('#modal-kanban-novo[open]');
  await legenda(
    painel,
    'Kanban a partir do escopo',
    'Envie o documento de escopo: .docx, .pdf, .md ou .txt.',
    { lado: 'direita' },
  );
  await cena.clicar(painel, '#campo-kanban-modo-documento');
  await cena.apontar(painel, '#campo-kanban-arquivo');
  // O seletor de arquivos é janela do sistema, que não sai na gravação: o arquivo entra direto.
  await painel.setInputFiles('#campo-kanban-arquivo', caminhos.documentoDaPesagem());
  await pausa(LEITURA_CURTA_MS);
  await legenda(
    painel,
    'Tarefas geradas por IA',
    'O assistente de IA instalado na máquina, como o Claude Code ou o Codex, lê o escopo.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, '#bloco-kanban-analisar');
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#btn-salvar-kanban-novo');
}

async function esperarTarefasGeradas(cena) {
  const { painel, legenda, pausa } = cena;
  await linhaDoKanban(painel).getByText('Analisando com a IA…').waitFor();
  await legenda(
    painel,
    'Analisando com a IA…',
    'Roda em segundo plano: o HUB continua livre e a tela se atualiza sozinha.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, linhaDoKanban(painel).locator('.selo-situacao').first());
  await pausa(LEITURA_MS);

  const cliente = await idDoCliente(painel, CLIENTE);
  const { demandas } = await chamarApi(painel, `/api/clientes/${cliente.id}/kanbans`);
  await concluirAnalise(painel, demandas.find((demanda) => demanda.nome === PROJETO).id);
  await linhaDoKanban(painel)
    .getByText('Tarefas geradas')
    .waitFor({ timeout: ESPERA_DAS_TAREFAS_MS });
  await legenda(
    painel,
    'Tarefas geradas',
    'Com tipo, prioridade, estimativa, grupo e critérios de aceite.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, linhaDoKanban(painel));
  await pausa(LEITURA_MS);
}

async function mostrarQuadro(cena) {
  const { painel, legenda, pausa } = cena;
  await cena.clicar(painel, linhaDoKanban(painel).locator('[aria-label="Abrir o quadro"]'), {
    pausaDepois: PAUSA_DA_JANELA_MS,
  });
  await painel.waitForSelector('#modal-kanban[open] .cartao-kanban');
  await legenda(
    painel,
    'Kanban do projeto',
    'As tarefas entram na primeira coluna; o topo mostra o progresso e quem as gerou.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, painel.locator('#colunas-kanban .cartao-kanban').first());
  cena.poster();
  await pausa(LEITURA_LONGA_MS);
  await cena.clicar(painel, '#resumo-kanban summary');
  await legenda(
    painel,
    'Resumo da IA',
    'O resumo do escopo e os pontos a esclarecer com o cliente.',
    { lado: 'direita' },
  );
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#resumo-kanban summary');
}

async function publicarNoTrello(cena) {
  const { painel, legenda, pausa } = cena;
  await painel.waitForSelector('#btn-kanban-trello:not([hidden])');
  await legenda(
    painel,
    'Publicar no Trello',
    'O cliente acompanha o projeto num board do Trello, sem acesso ao HUB.',
    { lado: 'direita' },
  );
  await cena.clicar(painel, '#btn-kanban-trello');
  await painel.waitForSelector('.situacao-trello-kanban a');
  await cena.apontar(painel, '.situacao-trello-kanban');
  await legenda(
    painel,
    'Só de ida',
    'Cada mudança no quadro chega ao Trello cerca de um minuto depois.',
    { lado: 'direita' },
  );
  await pausa(LEITURA_LONGA_MS);
  await cena.clicar(painel, '#btn-fechar-kanban');
}

export async function roteiro(cena) {
  await mostrarProjeto(cena);
  await enviarEscopo(cena);
  await esperarTarefasGeradas(cena);
  await mostrarQuadro(cena);
  await publicarNoTrello(cena);
}

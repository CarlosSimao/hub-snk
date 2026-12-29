/**
 * Vídeo da aba "Navegação e atalhos" do site (`site/videos/navegacao-e-atalhos.mp4`).
 *
 * O HUB SNK roda sobre os dados fictícios da captura da wiki, com os seis atalhos de
 * programas da página Buscas e atalhos (`captura-wiki/roteiros/buscas-e-atalhos.mjs`), de
 * caminhos fictícios. Nenhum programa é iniciado: os atalhos só aparecem, e as rotas que
 * abrem programa, pasta ou IDE ficam simuladas mesmo assim. Os botões Wiki e Ajuda da barra
 * só são apontados: abririam o site de verdade numa guia.
 *
 * O atalho global (Ctrl+Shift+Espaço) é do Windows e não chega pelo teclado do Playwright:
 * a legenda mostra a combinação e a busca abre pela mesma função do painel que ele chama.
 */
import { simularAcoesDoSistema } from '../../captura-wiki/roteiros/buscas-e-atalhos.mjs';
import { abrirMenuDoHub, itemDoMenu } from './inspetor.mjs';

export { semear } from '../../captura-wiki/roteiros/buscas-e-atalhos.mjs';

export const titulo = 'Navegação e atalhos';
export const texto = 'O menu ☰, a busca rápida e os seus programas a um clique.';
export const topicos = [
  'Menu ☰ e os atalhos Wiki e Ajuda na barra',
  'Busca rápida (Ctrl+K) e atalho global (Ctrl+Shift+Espaço)',
  'Atalhos de programas pelo raio',
];

const BUSCA_DO_CLIENTE = 'boa vista';
const ATALHO_PROCURADO = 'data';
const LIMITE_DE_RESULTADOS_DA_BUSCA = 30;
/** Entre um toque de seta e outro, para a seleção andar à vista na lista. */
const INTERVALO_DAS_SETAS_MS = 350;
const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5500;

export async function preparar({ painel, pausa }) {
  // Sem sessão do Experience, o Resumo abriria com o erro das OS não concluídas.
  await painel.route(/\/api\/os\/consultar$/, (rota) => rota.fulfill({ json: { itens: [] } }));
  await simularAcoesDoSistema(painel);
  await painel.reload();
  await painel.waitForSelector('#indicador-git-global:not([hidden])');
  await painel.click('#btn-visualizacao-resumo').catch(() => {});
  await painel.mouse.move(0, 0);
  await pausa(1000);
}

/** Desce na lista da busca até a linha do tipo pedido, uma seta por vez. */
async function selecionarTipo(painel, tipo) {
  const selecionada = painel.locator('.busca-rapida-item.selecionado .busca-rapida-tipo');
  for (let passo = 0; passo < LIMITE_DE_RESULTADOS_DA_BUSCA; passo++) {
    if ((await selecionada.textContent()) === tipo) return;
    await painel.keyboard.press('ArrowDown');
    await painel.waitForTimeout(INTERVALO_DAS_SETAS_MS);
  }
  throw new Error(`Nenhum resultado do tipo ${tipo} na busca.`);
}

async function mostrarMenu(cena) {
  const { painel, legenda, pausa } = cena;
  const menu = await abrirMenuDoHub(cena);
  await legenda(
    painel,
    'Menu ☰',
    'Hub, Guias, Janela e Ajuda, cada item com a sua tecla de atalho.',
    { lado: 'direita' },
  );
  await cena.apontar(menu, itemDoMenu(menu, 'Busca rápida'));
  await pausa(LEITURA_CURTA_MS);
  await cena.apontar(menu, itemDoMenu(menu, 'Nova guia'));
  await pausa(LEITURA_CURTA_MS);
  await cena.apontar(menu, itemDoMenu(menu, /^Atalhos$/));
  await legenda(painel, 'Ajuda › Atalhos', 'A lista de todas as teclas de atalho do aplicativo.', {
    lado: 'direita',
  });
  await pausa(LEITURA_MS);
  await menu.keyboard.press('Escape');
}

async function mostrarWikiEAjuda(cena) {
  const { painel, moldura, legenda, pausa } = cena;
  await cena.apontar(moldura, '#wiki');
  await legenda(painel, 'Wiki e Ajuda na barra', 'O livro abre esta wiki numa guia do HUB.');
  await pausa(LEITURA_CURTA_MS);
  await cena.apontar(moldura, '#ajuda');
  await legenda(painel, 'Wiki e Ajuda na barra', 'O ? abre o Reportar problema ou sugerir.');
  await pausa(LEITURA_CURTA_MS);
}

async function mostrarBuscaRapida(cena) {
  const { painel, legenda, pausa } = cena;
  await cena.apontar(painel, '#btn-busca-rapida');
  await legenda(
    painel,
    'Busca rápida: Ctrl+K',
    'Em qualquer guia: clientes, bases, projetos, repositórios, contatos e atalhos.',
  );
  await pausa(LEITURA_MS);
  await painel.keyboard.press('Control+KeyK');
  await painel.waitForSelector('#modal-busca-rapida[open]');
  await cena.digitar(painel, '#campo-busca-rapida', BUSCA_DO_CLIENTE);
  await legenda(
    painel,
    'Busca rápida: Ctrl+K',
    'Procura no nome, na URL, no usuário e no e-mail; acento e maiúscula não contam.',
  );
  cena.poster();
  await pausa(LEITURA_MS);
  await legenda(
    painel,
    'Setas e Enter',
    'Enter abre o item; Ctrl+Enter abre o cliente dono dele, na aba certa.',
  );
  await selecionarTipo(painel, 'Cliente');
  await pausa(LEITURA_MS);
  await painel.keyboard.press('Enter');
  await painel.waitForSelector('.detalhe-abas');
  await pausa(LEITURA_CURTA_MS);
}

async function mostrarAtalhoGlobal(cena) {
  const { painel, legenda, pausa } = cena;
  await legenda(
    painel,
    'Atalho global: Ctrl+Shift+Espaço',
    'De qualquer programa, até com o HUB na bandeja: o Painel vem com a busca aberta.',
  );
  await pausa(LEITURA_LONGA_MS);
  await painel.evaluate(() => window.buscaRapidaDoHub.abrir());
  await painel.waitForSelector('#modal-busca-rapida[open]');
  await legenda(
    painel,
    'Usados por último',
    'Sem nada digitado, a busca mostra os itens que você abriu por ela.',
  );
  await pausa(LEITURA_MS);
  await painel.keyboard.press('Escape');
}

async function mostrarAtalhosDeProgramas(cena) {
  const { painel, legenda, pausa } = cena;
  await cena.clicar(painel, '#btn-atalhos');
  await painel.waitForSelector('#lista-atalhos:not([hidden])');
  await legenda(
    painel,
    'Atalhos de programas',
    'O raio lista os seus programas e inicia cada um com um clique.',
  );
  await cena.digitar(painel, '.busca-atalhos', ATALHO_PROCURADO);
  await cena.apontar(painel, painel.locator('.item-atalho', { hasText: 'DataGrip' }));
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#btn-atalhos');

  await cena.clicar(painel, '#btn-configuracao');
  await cena.clicar(painel, '#aba-configuracao-atalhos');
  await legenda(
    painel,
    'Configurações › Atalhos',
    'Nome e caminho: .exe, .lnk, .bat ou qualquer arquivo com programa associado.',
  );
  await cena.apontar(painel, painel.locator('.linha-atalho-config').first());
  await pausa(LEITURA_LONGA_MS);
  await cena.clicar(painel, '#btn-cancelar-configuracao');
}

export async function roteiro(cena) {
  const { painel, legenda, pausa } = cena;

  await legenda(painel, titulo, 'O menu ☰, a busca rápida e os seus programas a um clique.');
  await pausa(LEITURA_MS);
  await mostrarMenu(cena);
  await mostrarWikiEAjuda(cena);
  await mostrarBuscaRapida(cena);
  await mostrarAtalhoGlobal(cena);
  await mostrarAtalhosDeProgramas(cena);
  await legenda(painel, null);
  await pausa(LEITURA_CURTA_MS);
}

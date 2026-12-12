/**
 * Vídeo da aba "Inspetor de campos" do site (`site/videos/inspetor.mp4`).
 *
 * Roda no SankhyaOm da base local da máquina (WildFly na 8080), com o login automático
 * que o HUB SNK instalado já tem para ela: `semear` copia só essa base do `local.json` real
 * para a pasta de dados da gravação. Os dados da base são de verdade, e por isso a tela do
 * SankhyaOm sai inteira borrada (`borrao.mjs`); o painel do Inspetor, que só mostra o
 * dicionário de dados, fica legível. Nada é gravado na base: o roteiro só abre telas e
 * consulta. Os botões de copiar não são clicados, para não mexer na área de transferência
 * de quem está na máquina.
 *
 * O clique direito é o do Inspetor (`contextmenu` + `inspecionar()`), com o menu desenhado
 * na página: o menu nativo do Windows não sai na gravação.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const titulo = 'Inspetor de campos do Sankhya';
export const texto = 'Clique direito em qualquer campo e veja de onde ele vem.';
export const topicos = [
  'Tabela, coluna, tipo e opções do campo',
  'Raio-x: o nome da coluna em cada campo da tela',
  'Objetos do banco: triggers e dependentes da tabela',
  'Telas Flex: a lista dos campos que a tela usa',
];

/**
 * Do Raio-x (a marca do pôster) até o fim o vídeo toca mais depressa: com a tela Flex, o
 * vídeo passaria dos 90 s.
 */
export const aceleracoes = [{ marca: 'poster', fator: 1.3 }];

const LOCAL_JSON_REAL =
  process.env['VIDEOS_LOCAL_JSON'] ??
  join(process.env['LOCALAPPDATA'] ?? '', 'HubSnk', 'dados', 'local.json');
export const PORTA_DA_BASE_LOCAL = Number(process.env['VIDEOS_PORTA_DA_BASE_LOCAL'] ?? 8080);
const NOME_DA_BASE = 'Base local';
const ESPERA_DA_TELA_MS = 60_000;
const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5500;
const TELA_FLEX = 'Ordens de Produção';
const ESPERA_DA_TELA_FLEX_MS = 120_000;
/** O Ruffle termina de desenhar a tela alguns segundos depois de pedir os campos. */
const DESENHO_DA_TELA_FLEX_MS = 6000;
const PEDIDO_DOS_METADADOS = /serviceName=CRUDServiceProvider\.getMetadados/;
const SELETOR_DO_RUFFLE = 'ruffle-embed, ruffle-object, ruffle-player';

/**
 * A base local da máquina, com o login gravado no HUB SNK instalado. Lida só na hora de
 * gravar: usuário e senha nunca vão para o repositório.
 */
export function lerBaseLocalReal() {
  const real = JSON.parse(readFileSync(LOCAL_JSON_REAL, 'utf8'));
  const base = real.local?.bases?.find((b) => b.porta === PORTA_DA_BASE_LOCAL);
  if (!base?.usuario || !base?.senha) {
    throw new Error(
      `Sem base local na porta ${PORTA_DA_BASE_LOCAL} com login gravado em ${LOCAL_JSON_REAL}.`,
    );
  }
  return base;
}

export function semear(pastaDeDados) {
  const base = lerBaseLocalReal();
  writeFileSync(
    join(pastaDeDados, 'local.json'),
    JSON.stringify({
      versaoDoEsquema: 1,
      local: { bases: [{ ...base, nome: NOME_DA_BASE }], bancos: [] },
    }),
  );
  // O Inspetor já ligado: o vídeo mostra onde ligar, mas não precisa esperar por isso.
  const perfil = join(pastaDeDados, '..', 'perfil');
  mkdirSync(perfil, { recursive: true });
  writeFileSync(join(perfil, 'inspetor.json'), JSON.stringify({ ligado: true }));
}

/** Guia da base local e o frame da tela de Parceiros dentro dela. */
let sankhya;
const telaDeParceiros = () => sankhya.frames().find((f) => f.url().includes('/Parceiro.xhtml5'));

async function esperarTelaDeParceiros() {
  const limite = Date.now() + ESPERA_DA_TELA_MS;
  while (!telaDeParceiros()) {
    if (Date.now() > limite) throw new Error('A tela de Parceiros não abriu.');
    await sankhya.waitForTimeout(250);
  }
  return telaDeParceiros();
}

export async function preparar({ painel, moldura, pagina, pausa }) {
  // Sem sessão do Experience, o Resumo abriria com o erro das OS não concluídas.
  await painel.route(/\/api\/os\/consultar$/, (rota) => rota.fulfill({ json: { itens: [] } }));
  await painel.reload();
  await painel.waitForSelector('#indicador-git-global:not([hidden])');
  await painel.click('#btn-visualizacao-local');
  await painel.locator('[aria-label="Abrir SankhyaOm"]').first().click();
  sankhya = await pagina((url) => url.includes(`localhost:${PORTA_DA_BASE_LOCAL}/mge`));
  // Até a busca do menu aceitar o clique: antes há a carga e, para administrador, um aviso.
  const busca = sankhya.locator('input[placeholder="Pesquisar"]').first();
  const aviso = sankhya.getByText('Cancelar', { exact: true });
  const limite = Date.now() + ESPERA_DA_TELA_MS;
  for (;;) {
    if (await aviso.isVisible().catch(() => false)) await aviso.click();
    const clicou = await busca
      .click({ timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    if (clicou) break;
    if (Date.now() > limite) throw new Error('O SankhyaOm da base local não ficou pronto.');
  }
  await sankhya.getByText('Parceiros', { exact: true }).first().click();
  const tela = await esperarTelaDeParceiros();
  await tela.getByText('Mostrar grade').click({ timeout: ESPERA_DA_TELA_MS });
  const atualizar = tela.locator('button:has(span.glyphicons-refresh)');
  for (let i = 0; i < (await atualizar.count()); i++) {
    if (await atualizar.nth(i).isVisible()) await atualizar.nth(i).click();
  }
  await tela
    .locator('.ag-center-cols-container .ag-row')
    .nth(4)
    .waitFor({ timeout: ESPERA_DA_TELA_MS });
  await sankhya.mouse.move(0, 0);

  await painel.click('#btn-visualizacao-resumo').catch(() => {});
  await moldura.locator('#abas button[data-id="hub"]').click();
  await pausa(1500);
}

/** O clique direito do Inspetor no campo: o `contextmenu` da página e a inspeção. */
async function inspecionar(cena, tela, campo) {
  await cena.apontar(sankhya, campo);
  await cena.pausa(400);
  await cena.menuDeContexto(sankhya, ['Sankhya: tabela/campo'], 0);
  await cena.pausa(1300);
  await cena.menuDeContexto(sankhya, null);
  await campo.evaluate((elemento) => {
    const caixa = elemento.getBoundingClientRect();
    elemento.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        composed: true,
        cancelable: true,
        button: 2,
        clientX: caixa.x + caixa.width / 2,
        clientY: caixa.y + caixa.height / 2,
      }),
    );
  });
  await tela.evaluate(() => window.__hubSnkInspetor.inspecionar());
  await tela.locator('hub-snk-inspetor .barra, hub-snk-inspetor button').first().waitFor();
}

export async function abrirMenuDoHub(cena) {
  await cena.clicar(cena.moldura, '#menu');
  const menu = await cena.pagina(
    (url) => url.startsWith('file:') && url.split('?')[0].endsWith('/menu.html'),
  );
  await menu.locator('#menu:not([hidden])').waitFor();
  await cena.soAAreaDe(menu, '#menu');
  return menu;
}

export const itemDoMenu = (menu, rotulo) => menu.locator('#menu button.item', { hasText: rotulo });

export async function roteiro(cena) {
  const { painel, moldura, legenda, pausa } = cena;

  await legenda(painel, titulo, 'De qual tabela e coluna vem cada campo das telas do SankhyaOm.');
  await pausa(LEITURA_MS);

  // Onde ligar
  const menu = await abrirMenuDoHub(cena);
  await cena.apontar(menu, itemDoMenu(menu, 'Inspetor de campos do Sankhya'));
  await legenda(
    painel,
    'Ligue no menu ☰',
    'Inspetor de campos do Sankhya. Vale na hora, sem reiniciar.',
    {
      lado: 'direita',
    },
  );
  await pausa(LEITURA_MS);
  await menu.keyboard.press('Escape');
  await legenda(painel, null);

  // Na tela do SankhyaOm
  await cena.clicar(
    moldura,
    moldura.locator(`#guias .guia[data-id*="localhost:${PORTA_DA_BASE_LOCAL}"]`),
  );
  const tela = telaDeParceiros();
  await legenda(
    sankhya,
    'Numa tela do SankhyaOm',
    'Aqui, Parceiros na base local. Os dados aparecem borrados no vídeo.',
    {
      lado: 'direita',
    },
  );
  await pausa(LEITURA_CURTA_MS);
  await cena.clicar(
    sankhya,
    tela.locator('.ag-center-cols-container .ag-row').nth(2).locator('.ag-cell').nth(1),
    {
      duplo: true,
      pausaDepois: 2500,
    },
  );

  // Clique direito no campo
  const campo = (rotulo, seletor) =>
    tela.locator('sk-form-item', { hasText: rotulo }).locator(seletor).first();
  await legenda(
    sankhya,
    'Clique direito no campo',
    'Sankhya: tabela/campo abre o painel do Inspetor.',
  );
  await inspecionar(cena, tela, campo('Tipo de pessoa', 'sk-combobox'));
  await legenda(
    sankhya,
    'Tabela, coluna, tipo e opções',
    'Para campo de lista, as opções com o valor gravado no banco.',
  );
  await pausa(LEITURA_LONGA_MS);
  await cena.apontar(sankhya, tela.locator('hub-snk-inspetor button', { hasText: /^Case$/ }));
  await legenda(
    sankhya,
    'Botões para copiar',
    'Tabela.Campo, só a tabela, as opções ou um CASE pronto para o SQL.',
  );
  await pausa(LEITURA_MS);
  await cena.clicar(sankhya, tela.locator('hub-snk-inspetor button[aria-label="Fechar"]'));
  await legenda(sankhya, null);

  // Raio-x
  const menuDoRaioX = await abrirMenuDoHub(cena);
  await cena.clicar(menuDoRaioX, itemDoMenu(menuDoRaioX, 'Raio-x dos campos'));
  await menuDoRaioX.keyboard.press('Escape').catch(() => {});
  await tela.locator('hub-snk-raio-x').waitFor({ state: 'attached' });
  await cena.apontar(sankhya, campo('Nome Parceiro', 'input'));
  await legenda(
    sankhya,
    'Raio-x dos campos',
    'Cada campo da tela ganha a etiqueta com o nome da coluna.',
    {
      lado: 'direita',
    },
  );
  cena.poster();
  await pausa(LEITURA_LONGA_MS);

  // Objetos do banco
  const menuDosObjetos = await abrirMenuDoHub(cena);
  await cena.clicar(menuDosObjetos, itemDoMenu(menuDosObjetos, 'Objetos do banco no Inspetor'));
  await menuDosObjetos.keyboard.press('Escape').catch(() => {});
  await legenda(sankhya, null);
  await inspecionar(cena, tela, campo('Nome Parceiro', 'input'));
  await tela.locator('hub-snk-inspetor').getByText('Triggers').first().waitFor();
  await legenda(
    sankhya,
    'Objetos do banco',
    'Triggers e dependentes da tabela, direto do banco da base.',
    {
      lado: 'direita',
    },
  );
  await pausa(LEITURA_LONGA_MS);
  await cena.clicar(sankhya, tela.locator('hub-snk-inspetor button[aria-label="Fechar"]'));
  await legenda(sankhya, null);

  await mostrarNaTelaFlex(cena);
}

/**
 * A tela Flex abre vazia (nenhum registro é carregado) e sem borrão: o Ruffle só desenha a
 * estrutura. O Inspetor lista os campos que ela pediu ao Sankhya.
 */
async function mostrarNaTelaFlex(cena) {
  const { legenda, pausa } = cena;
  const menu = await abrirMenuDoHub(cena);
  await cena.clicar(menu, itemDoMenu(menu, 'Compatibilidade com Flash'));
  await menu.keyboard.press('Escape').catch(() => {});
  await cena.clicar(sankhya, 'input[placeholder="Pesquisar"]', { cortarEspera: true });
  const metadados = sankhya.waitForResponse(
    (resposta) => PEDIDO_DOS_METADADOS.test(resposta.url()),
    {
      timeout: ESPERA_DA_TELA_FLEX_MS,
    },
  );
  await cena.clicar(sankhya, sankhya.getByText(TELA_FLEX, { exact: true }).first(), {
    cortarEspera: true,
  });
  let telaFlex;
  await cena.semEspera(async () => {
    await metadados;
    await pausa(DESENHO_DA_TELA_FLEX_MS);
    telaFlex = sankhya.frames().find((frame) => /\.flex(\?|$)/i.test(frame.url()));
    if (!telaFlex) throw new Error('A tela Flex não abriu.');
  });
  await legenda(sankhya, 'Também na tela Flex', 'Aberta vazia: nenhum registro é carregado.', {
    lado: 'direita',
  });
  await pausa(LEITURA_CURTA_MS);
  await inspecionar(cena, telaFlex, telaFlex.locator(SELETOR_DO_RUFFLE).first());
  await telaFlex.locator('hub-snk-inspetor .campo-flex').first().waitFor();
  await legenda(
    sankhya,
    'Os campos que a tela usa',
    'Tabela e coluna de cada um, com busca pelo nome que aparece na tela.',
    { lado: 'direita' },
  );
  await pausa(LEITURA_LONGA_MS);
}

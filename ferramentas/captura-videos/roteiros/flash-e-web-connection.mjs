/**
 * Vídeo da aba "Flash e Web Connection" do site (`site/videos/flash-e-web-connection.mp4`).
 *
 * A tela Flex é do SankhyaOm da base local da máquina (WildFly na 8080), com o login
 * automático que o HUB SNK instalado já tem para ela, como no vídeo do Inspetor: `semear`
 * copia só essa base do `local.json` real para a pasta de dados da gravação. A tela sai
 * borrada (`borrao.mjs`), e o canvas do Ruffle inteiro com ela. Nada é gravado na base: o
 * roteiro só abre a tela "Ordens de Produção".
 *
 * O Ruffle começa desligado, como vem no aplicativo, e é ligado no menu ☰ diante da câmera.
 * O motor dele (`.wasm`) vem do próprio pacote, pelo protocolo `hub-ruffle://`: não há
 * download da internet a esperar.
 *
 * O Web Connection é simulado por rota: a situação começa desligada e o "iniciar" só vira a
 * resposta para ligada, sem abrir programa nenhum na máquina.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirMenuDoHub, itemDoMenu } from './inspetor.mjs';

export const titulo = 'Flash e Web Connection';
export const texto = 'As telas Flex do SankhyaOm sem o Flash Player, e o Web Connection à vista.';
export const topicos = [
  'Telas Flex legadas pelo Ruffle',
  'Liga em ☰ › Hub, vem desligado',
  'Web Connection: ligado ou parado, e iniciar com um clique',
];

const LOCAL_JSON_REAL =
  process.env['VIDEOS_LOCAL_JSON'] ??
  join(process.env['LOCALAPPDATA'] ?? '', 'HubSnk', 'dados', 'local.json');
const PORTA_DA_BASE_LOCAL = Number(process.env['VIDEOS_PORTA_DA_BASE_LOCAL'] ?? 8080);
const NOME_DA_BASE = 'Base local';
const TELA_FLEX = 'Ordens de Produção';
const ITEM_DO_RUFFLE = 'Compatibilidade com Flash (Ruffle)';
/** O polyfill do Ruffle troca o `<object>`/`<embed>` do Flash por um destes elementos. */
const SELETOR_DO_RUFFLE = 'ruffle-object, ruffle-embed, ruffle-player';
/** Situação fictícia do Web Connection, no formato que `webConnection.ts` devolve. */
const WEB_CONNECTION_LIGADO = { ligado: true, versao: '2.0b725', tempoLigado: '0:00:04' };
const ESPERA_DA_TELA_MS = 60_000;
const INTERVALO_DE_PROCURA_MS = 250;
/**
 * A tela Flex está montada quando pede ao servidor os metadados das entidades (o mesmo sinal
 * que o Inspetor usa); depois disso, um tempo para o Ruffle desenhar. A carga leva de 25 s a
 * mais de um minuto na base local, e a espera inteira sai do vídeo (`semEspera`).
 */
const PEDIDO_DOS_METADADOS = /serviceName=CRUDServiceProvider\.getMetadados/;
const ESPERA_DA_TELA_FLEX_MS = 120_000;
const DESENHO_DA_TELA_FLEX_MS = 6000;
const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5500;

export function semear(pastaDeDados) {
  const real = JSON.parse(readFileSync(LOCAL_JSON_REAL, 'utf8'));
  const base = real.local?.bases?.find((b) => b.porta === PORTA_DA_BASE_LOCAL);
  if (!base?.usuario || !base?.senha) {
    throw new Error(
      `Sem base local na porta ${PORTA_DA_BASE_LOCAL} com login gravado em ${LOCAL_JSON_REAL}.`,
    );
  }
  writeFileSync(
    join(pastaDeDados, 'local.json'),
    JSON.stringify({
      versaoDoEsquema: 1,
      local: { bases: [{ ...base, nome: NOME_DA_BASE }], bancos: [] },
    }),
  );
}

/** Guia da base local (o `system.jsp` do SankhyaOm). */
let sankhya;

/** Começa parado; o "iniciar" só troca a resposta, para nenhum programa abrir de verdade. */
async function simularWebConnection(painel) {
  let ligado = false;
  await painel.route('**/api/web-connection/situacao', (rota) =>
    rota.fulfill({ json: ligado ? WEB_CONNECTION_LIGADO : { ligado: false } }),
  );
  await painel.route('**/api/web-connection/iniciar', (rota) => {
    ligado = true;
    return rota.fulfill({ status: 204 });
  });
  await painel.route('**/api/web-connection/localizar', (rota) => rota.abort());
}

/**
 * Até a busca do menu do SankhyaOm aceitar o clique: antes há a carga e, para
 * administrador, um aviso. O clique de teste (`trial`) confere sem abrir a busca.
 */
async function esperarSankhyaPronto() {
  const busca = sankhya.locator('input[placeholder="Pesquisar"]').first();
  const aviso = sankhya.getByText('Cancelar', { exact: true });
  const limite = Date.now() + ESPERA_DA_TELA_MS;
  for (;;) {
    if (await aviso.isVisible().catch(() => false)) await aviso.click();
    const pronta = await busca
      .click({ trial: true, timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    if (pronta) return;
    if (Date.now() > limite) throw new Error('O SankhyaOm da base local não ficou pronto.');
  }
}

export async function preparar({ painel, moldura, pagina, pausa }) {
  // Sem sessão do Experience, o Resumo abriria com o erro das OS não concluídas.
  await painel.route(/\/api\/os\/consultar$/, (rota) => rota.fulfill({ json: { itens: [] } }));
  await simularWebConnection(painel);
  await painel.reload();
  await painel.waitForSelector('#indicador-git-global:not([hidden])');
  await painel.locator('#indicador-web-connection.desligado').waitFor();
  await painel.click('#btn-visualizacao-local');
  await painel.locator('[aria-label="Abrir SankhyaOm"]').first().click();
  sankhya = await pagina((url) => url.includes(`localhost:${PORTA_DA_BASE_LOCAL}/mge`));
  await esperarSankhyaPronto();
  await sankhya.mouse.move(0, 0);

  await painel.click('#btn-visualizacao-resumo').catch(() => {});
  await moldura.locator('#abas button[data-id="hub"]').click();
  await pausa(1500);
}

/** O frame da tela Flex (`/mgeprod/OrdemProducao.flex`) já com o Ruffle no lugar do Flash. */
async function esperarTelaFlexNoRuffle() {
  const telaFlex = () => sankhya.frames().find((f) => /\.flex(?:[?#]|$)/i.test(f.url()));
  const limite = Date.now() + ESPERA_DA_TELA_MS;
  while (!telaFlex()) {
    if (Date.now() > limite) throw new Error(`A tela ${TELA_FLEX} não abriu.`);
    await sankhya.waitForTimeout(INTERVALO_DE_PROCURA_MS);
  }
  // O `ruffle.ts` recarrega a tela uma vez quando a primeira carga sai sem o Ruffle.
  await telaFlex()
    .locator(SELETOR_DO_RUFFLE)
    .first()
    .waitFor({ state: 'attached', timeout: ESPERA_DA_TELA_MS });
}

async function ligarRuffle(cena) {
  const { painel, legenda, pausa } = cena;
  const menu = await abrirMenuDoHub(cena);
  await cena.apontar(menu, itemDoMenu(menu, ITEM_DO_RUFFLE));
  await legenda(
    painel,
    'Compatibilidade com Flash (Ruffle)',
    'Vem desligada. Ligue em ☰ › Hub; vale para as telas abertas depois.',
    { lado: 'direita' },
  );
  await pausa(LEITURA_MS);
  await cena.clicar(menu, itemDoMenu(menu, ITEM_DO_RUFFLE));
  await menu.locator('#menu button.item.marcado', { hasText: ITEM_DO_RUFFLE }).waitFor();
  await pausa(LEITURA_CURTA_MS);
  await menu.keyboard.press('Escape');
  await legenda(painel, null);
}

async function abrirTelaFlex(cena) {
  const { moldura, legenda, pausa } = cena;
  await cena.clicar(
    moldura,
    moldura.locator(`#guias .guia[data-id*="localhost:${PORTA_DA_BASE_LOCAL}"]`),
  );
  await legenda(
    sankhya,
    'Abra a tela Flex',
    `Aqui, ${TELA_FLEX}, na base local, aberta vazia: nenhum registro é carregado.`,
    { lado: 'direita' },
  );
  // A busca se redesenha ao receber o foco: digitar nela perde o campo. A lista de telas
  // recentes, que abre junto, já traz a tela Flex.
  await cena.clicar(sankhya, 'input[placeholder="Pesquisar"]');
  await pausa(LEITURA_CURTA_MS);
  // Antes do clique: o pedido pode sair logo que a tela começa a carregar.
  const metadados = sankhya.waitForResponse(
    (resposta) => PEDIDO_DOS_METADADOS.test(resposta.url()),
    {
      timeout: ESPERA_DA_TELA_FLEX_MS,
    },
  );
  await cena.clicar(sankhya, sankhya.getByText(TELA_FLEX, { exact: true }).first());
  await legenda(
    sankhya,
    'Sem o Flash Player',
    'O Ruffle, um emulador de Flash, desenha a tela Flex dentro do HUB.',
    { lado: 'direita' },
  );
  await cena.semEspera(async () => {
    await esperarTelaFlexNoRuffle();
    await metadados;
    await pausa(DESENHO_DA_TELA_FLEX_MS);
  });
  cena.poster();
  await pausa(LEITURA_MS);
  await legenda(
    sankhya,
    'Nas guias SankhyaOm e de base',
    'E nas janelas abertas por elas. Tela já aberta ao ligar: recarregue a guia.',
    { lado: 'direita' },
  );
  await pausa(LEITURA_LONGA_MS);
}

async function iniciarWebConnection(cena) {
  const { painel, moldura, legenda, pausa } = cena;
  await cena.clicar(moldura, '#abas button[data-id="hub"]');
  await cena.apontar(painel, '#indicador-web-connection');
  await legenda(
    painel,
    'Sankhya Web Connection',
    'O W no topo do Painel: verde está ligado, cinza está parado.',
  );
  await pausa(LEITURA_MS);
  await legenda(
    painel,
    'Parado? Um clique inicia',
    'O W pisca enquanto o programa sobe e fica verde quando ele responde.',
  );
  await cena.clicar(painel, '#indicador-web-connection');
  await painel.locator('#indicador-web-connection.ligado').waitFor({ timeout: ESPERA_DA_TELA_MS });
  await pausa(LEITURA_CURTA_MS);
  await legenda(
    painel,
    'Continua separado do HUB',
    'O programa que imprime, lê o certificado e os arquivos; o HUB mostra e inicia.',
  );
  await pausa(LEITURA_MS);
}

export async function roteiro(cena) {
  const { painel, legenda, pausa } = cena;

  await legenda(
    painel,
    titulo,
    'As telas Flex legadas do SankhyaOm abrem dentro do HUB, sem o Flash Player.',
  );
  await pausa(LEITURA_MS);
  await ligarRuffle(cena);
  await abrirTelaFlex(cena);
  await iniciarWebConnection(cena);
}

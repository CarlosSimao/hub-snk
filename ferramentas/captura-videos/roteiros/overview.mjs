/**
 * Vídeo principal do site (`site/videos/overview.mp4`), gravado de verdade: as principais
 * funcionalidades em sequência, começando com calma e acelerando até o "e muito mais". Tem
 * trilha sonora (`trilhaSonora`, gerada por síntese em `trilha.mjs`) que acelera junto,
 * presa às marcas do roteiro.
 *
 * O HUB SNK roda com os dados fictícios da captura da wiki. O SankhyaOm é o da base local
 * da máquina (WildFly na 8080), borrado: a base cadastrada no vídeo aponta para ele, com o
 * usuário e a senha lidos do HUB SNK instalado na hora de gravar (a senha entra sem ser
 * digitada na tela). A tela Flex abre vazia e sem borrão. Tudo o que sairia da máquina é
 * simulado ou bloqueado, como nos vídeos das abas: IA e Trello, Git AutoSync, Docker,
 * programas, WhatsApp e Google (telas fictícias). Nada é gravado em sistema real.
 */
import {
  HOSTS_DA_COMUNICACAO_FICTICIA,
  servirComunicacaoFicticia,
} from '../../captura-wiki/comunicacao-ficticia.mjs';
import { simularAgenda } from '../../captura-wiki/roteiros/agenda-de-recursos.mjs';
import { simularCriacaoEmContainer } from '../../captura-wiki/roteiros/ambiente-local.mjs';
import {
  semear as semearAtalhos,
  simularAcoesDoSistema,
} from '../../captura-wiki/roteiros/buscas-e-atalhos.mjs';
import {
  mostrarRepositoriosEmCWorkspace,
  simularAutosync,
} from '../../captura-wiki/roteiros/git-autosync.mjs';
import {
  caminhos,
  chamarApi,
  concluirAnalise,
  idDoCliente,
  semear as semearKanban,
  simularRotas as simularIa,
  simularTrello,
} from '../../captura-wiki/roteiros/kanban.mjs';
import { semear as semearDiretorios } from './diretorios-e-git.mjs';
import {
  abrirMenuDoHub,
  itemDoMenu,
  lerBaseLocalReal,
  PORTA_DA_BASE_LOCAL,
  semear as semearBaseLocal,
} from './inspetor.mjs';

export const titulo = 'HUB SNK';
export const texto = 'O dia a dia de quem trabalha com a Sankhya, num lugar só.';
export const topicos = [
  'Clientes e bases que abrem já logadas',
  'Diretórios, Git, projetos e kanban com IA',
  'Ambiente local e o Inspetor de campos',
  'Telas Flex, comunicação, atalhos e muito mais',
];
export const encerramento = 'E muito mais';
export const textoDoEncerramento =
  'Grátis, para quem trabalha com a Sankhya. Veja cada funcionalidade passo a passo na wiki.';
export const hostsFicticios = HOSTS_DA_COMUNICACAO_FICTICIA;
/** O vídeo principal é mais longo e tem áudio: teto de 10 MB, e não os 8 MB das abas. */
export const tamanhoMaximoBytes = 10 * 1024 * 1024;

/**
 * A música, presa às marcas do roteiro: calma no começo, ganhando camadas e andamento a
 * cada aceleração, e o acorde final no "e muito mais".
 */
export const trilhaSonora = {
  trechos: [
    { bpm: 84, intensidade: 0 },
    { marca: 'clientes', bpm: 84, intensidade: 1 },
    { marca: 'diretorios', bpm: 96, intensidade: 2 },
    { marca: 'sankhya', bpm: 104, intensidade: 2 },
    { marca: 'rapido', bpm: 116, intensidade: 3 },
    { marca: 'maisRapido', bpm: 126, intensidade: 3 },
  ],
  marcaDoFinal: 'muitoMais',
};

/**
 * Além do ritmo da cena, o próprio vídeo toca mais depressa a partir destas marcas: é o
 * "cada vez mais rápido". As legendas desses trechos são títulos curtos.
 */
export const aceleracoes = [
  { marca: 'clientes', fator: 1.2 },
  { marca: 'diretorios', fator: 1.6 },
  { marca: 'sankhya', fator: 1.9 },
  { marca: 'rapido', fator: 2.3 },
  { marca: 'maisRapido', fator: 2.8 },
  { marca: 'muitoMais', fator: 1 },
];

/** Ritmos (1 é o dos vídeos das abas): começa calmo e acelera. */
const RITMO = {
  calmo: 1,
  cadastro: 0.8,
  andando: 0.6,
  sankhya: 0.6,
  rapido: 0.45,
  maisRapido: 0.32,
};
const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5000;
const PAUSA_DA_JANELA_MS = 800;
const ESPERA_DA_TELA_MS = 90_000;
const ESPERA_DA_TELA_FLEX_MS = 120_000;
const DESENHO_DA_TELA_FLEX_MS = 6000;
const PEDIDO_DOS_METADADOS = /serviceName=CRUDServiceProvider\.getMetadados/;

const CLIENTE_NOVO = 'Agropecuária Santa Clara';
const URL_DA_BASE = `http://localhost:${PORTA_DA_BASE_LOCAL}/mge`;
const CLIENTE_DOS_PROJETOS = 'Fazenda Boa Vista';
const PROJETO = 'Pesagem de rebanho';
const TELA_FLEX = 'Ordens de Produção';
const NOME_DO_CONTAINER = 'dev436';
const PORTA_DO_CONTAINER = 8081;
const PAGINA_VAZIA_DO_WPM = '<title>WPM</title><body style="background:#f4f6f8"></body>';

const itemDaLista = (painel, nome) => painel.locator('.item-cliente', { hasText: nome });
const abaDoCliente = (painel, nome) => painel.locator('.detalhe-abas button', { hasText: nome });
const guiaDoHub = (moldura) => moldura.locator('#abas button[data-id="hub"]');
const guiaDoSankhya = (moldura) =>
  moldura.locator(`#guias .guia[data-id*="localhost:${PORTA_DA_BASE_LOCAL}"]`);
const botaoDoServico = (servico) => `#servicos [data-servico="${servico}"]`;

export function semear(pastaDeDados) {
  semearBaseLocal(pastaDeDados);
  semearDiretorios(pastaDeDados);
  semearKanban(pastaDeDados);
  semearAtalhos(pastaDeDados);
}

/** O que sairia da máquina, simulado ou bloqueado, como nos vídeos das abas. */
async function simularTudo({ aplicativo, painel }) {
  await painel.route(/\/api\/os\/consultar$/, (rota) => rota.fulfill({ json: { itens: [] } }));
  await simularAcoesDoSistema(painel);
  await simularIa(painel);
  (await simularTrello(painel)).conectado = true;
  await painel.route(
    (url) => url.pathname === '/api/trello/autorizar' || url.pathname.endsWith('/trello/publicar'),
    (rota) => rota.abort(),
  );
  await mostrarRepositoriosEmCWorkspace(painel);
  await simularAutosync(painel);
  await painel.route(/\/api\/clientes\/[^/]+\/repositorios\/[^/]+\/abrir-/, (rota) => rota.abort());
  await simularCriacaoEmContainer(painel);
  await simularAgenda(painel, { importadoEm: Date.now() - 20 * 60_000 });
  await painel.route('**/api/email', (rota) => rota.abort());
  await servirComunicacaoFicticia(aplicativo);
}

export async function preparar(cena) {
  const { painel, pausa } = cena;
  await simularTudo(cena);
  // O container é simulado: o WPM que a criação abre numa guia não existe e daria a página
  // de erro de conexão. A guia abre vazia.
  await cena.aplicativo
    .context()
    .route(`http://localhost:${PORTA_DO_CONTAINER}/**`, (rota) =>
      rota.fulfill({ contentType: 'text/html', body: PAGINA_VAZIA_DO_WPM }),
    );
  await painel.reload();
  await painel.waitForSelector('#indicador-git-global:not([hidden])');
  await painel.mouse.move(0, 0);
  await pausa(1000);
}

/** SankhyaOm pronto: a busca do menu aceita o clique (antes há carga e, às vezes, um aviso). */
async function esperarSankhyaPronto(sankhya) {
  const busca = sankhya.locator('input[placeholder="Pesquisar"]').first();
  const aviso = sankhya.getByText('Cancelar', { exact: true });
  const limite = Date.now() + ESPERA_DA_TELA_MS;
  for (;;) {
    if (await aviso.isVisible().catch(() => false)) await aviso.click();
    const pronto = await busca
      .click({ trial: true, timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    if (pronto) return;
    if (Date.now() > limite) throw new Error('O SankhyaOm da base local não ficou pronto.');
  }
}

async function abertura(cena) {
  const { painel, legenda, pausa } = cena;
  cena.ritmo(RITMO.calmo);
  await legenda(painel, titulo, texto);
  await cena.apontar(painel, '#btn-visualizacao-resumo');
  await pausa(LEITURA_MS);
}

async function cadastrarCliente(cena) {
  const { painel, legenda, pausa } = cena;
  cena.ritmo(RITMO.cadastro);
  cena.marcar('clientes');
  await cena.clicar(painel, '#btn-visualizacao-clientes');
  await cena.clicar(painel, '#btn-novo-cliente', { pausaDepois: PAUSA_DA_JANELA_MS });
  await painel.waitForSelector('#modal-cliente[open]');
  await legenda(
    painel,
    'Cadastro de cliente',
    'Bases, diretórios, projetos e contatos de cada cliente.',
    {
      lado: 'direita',
    },
  );
  await cena.digitar(painel, '#campo-nome', CLIENTE_NOVO);
  await pausa(LEITURA_CURTA_MS);
  await cena.clicar(painel, '#btn-salvar', { pausaDepois: PAUSA_DA_JANELA_MS });
  await painel.waitForSelector('.aviso');
  await cena.clicar(painel, itemDaLista(painel, CLIENTE_NOVO));
  await painel.waitForSelector('.detalhe-abas');
}

async function cadastrarBase(cena) {
  const { painel, legenda, pausa } = cena;
  const base = lerBaseLocalReal();
  await cena.clicar(painel, abaDoCliente(painel, 'Bases'));
  await cena.clicar(painel, painel.locator('.detalhe [aria-label="Adicionar base"]'), {
    pausaDepois: PAUSA_DA_JANELA_MS,
  });
  await painel.waitForSelector('#modal-base[open]');
  await legenda(
    painel,
    'Cadastro de base',
    'URL, tipo, usuário e senha, guardados só na sua máquina.',
    {
      lado: 'direita',
    },
  );
  await cena.digitar(painel, '#campo-url', URL_DA_BASE);
  await cena.apontar(painel, '#campo-tipo');
  await painel.selectOption('#campo-tipo', 'producao');
  await cena.digitar(painel, '#campo-usuario', base.usuario);
  // A senha real entra direto no campo (mascarado), sem ser digitada na tela.
  await cena.apontar(painel, '#campo-senha');
  await painel.fill('#campo-senha', base.senha);
  await pausa(LEITURA_CURTA_MS);
  await cena.clicar(painel, '#btn-salvar-base', { pausaDepois: PAUSA_DA_JANELA_MS });
  await painel.locator('.detalhe .linha-recurso', { hasText: URL_DA_BASE }).waitFor();
}

/** Um clique na seta e a base abre numa guia, já logada. */
async function abrirBaseJaLogada(cena) {
  const { painel, legenda, pausa } = cena;
  const linha = painel.locator('.detalhe .linha-recurso', { hasText: URL_DA_BASE });
  await legenda(painel, 'Abrir a base já logada', 'Um clique: usuário e senha entram sozinhos.', {
    lado: 'direita',
  });
  await cena.apontar(painel, linha.locator('[aria-label="Abrir em nova aba"]'));
  await pausa(LEITURA_CURTA_MS);
  await cena.clicar(painel, linha.locator('[aria-label="Abrir em nova aba"]'));
  let sankhya;
  await cena.semEspera(async () => {
    sankhya = await cena.pagina(
      (url) => url.includes(`localhost:${PORTA_DA_BASE_LOCAL}/mge`),
      ESPERA_DA_TELA_MS,
    );
    await esperarSankhyaPronto(sankhya);
  });
  await legenda(
    sankhya,
    'Já logada',
    'O SankhyaOm da base local; os dados dele aparecem borrados.',
    {
      lado: 'direita',
    },
  );
  await pausa(LEITURA_CURTA_MS);
  await legenda(sankhya, null);
}

async function mostrarDiretorios(cena) {
  const { painel, moldura, legenda, pausa } = cena;
  cena.ritmo(RITMO.andando);
  cena.marcar('diretorios');
  await cena.clicar(moldura, guiaDoHub(moldura));
  await cena.clicar(painel, '#btn-visualizacao-clientes');
  await itemDaLista(painel, CLIENTE_DOS_PROJETOS).waitFor({ timeout: ESPERA_DA_TELA_MS });
  await cena.clicar(painel, itemDaLista(painel, CLIENTE_DOS_PROJETOS));
  await cena.clicar(painel, abaDoCliente(painel, 'Diretórios'));
  const selo = painel.locator('.detalhe .situacao-git').filter({ visible: true }).first();
  await selo.waitFor();
  await legenda(
    painel,
    'Diretórios e Git',
    'Branch, pendências e Git AutoSync, conferidos sozinhos.',
    {
      lado: 'direita',
    },
  );
  await cena.apontar(painel, selo);
  await pausa(LEITURA_MS);
  await cena.apontar(painel, '#indicador-git-global');
  await pausa(LEITURA_CURTA_MS);
}

async function gerarKanbanComIa(cena) {
  const { painel, legenda, pausa } = cena;
  const card = painel.locator('.card-projeto', { hasText: PROJETO });
  const linhaDoKanban = card.locator('.linha-kanban');
  await cena.clicar(painel, abaDoCliente(painel, 'Projetos'));
  // O botão do kanban fica nas informações do projeto, que abrem pelo cartão.
  await cena.clicar(painel, card.locator('[aria-label="Exibir informações do projeto"]'));
  await cena.clicar(painel, card.locator('[aria-label="Novo kanban"]'), {
    pausaDepois: PAUSA_DA_JANELA_MS,
  });
  await painel.waitForSelector('#modal-kanban-novo[open]');
  await legenda(
    painel,
    'Kanban gerado por IA',
    'Do documento de escopo às tarefas, com a IA da sua máquina.',
    {
      lado: 'direita',
    },
  );
  await cena.clicar(painel, '#campo-kanban-modo-documento');
  // O seletor de arquivos é janela do sistema, que não sai na gravação: o arquivo entra direto.
  await painel.setInputFiles('#campo-kanban-arquivo', caminhos.documentoDaPesagem());
  await pausa(LEITURA_CURTA_MS);
  await cena.clicar(painel, '#btn-salvar-kanban-novo');
  await cena.semEspera(async () => {
    await linhaDoKanban.getByText('Analisando com a IA…').waitFor();
    const cliente = await idDoCliente(painel, CLIENTE_DOS_PROJETOS);
    const { demandas } = await chamarApi(painel, `/api/clientes/${cliente.id}/kanbans`);
    await concluirAnalise(painel, demandas.find((demanda) => demanda.nome === PROJETO).id);
    await linhaDoKanban.getByText('Tarefas geradas').waitFor({ timeout: ESPERA_DA_TELA_MS });
  });
  await cena.clicar(painel, linhaDoKanban.locator('[aria-label="Abrir o quadro"]'), {
    pausaDepois: PAUSA_DA_JANELA_MS,
  });
  await cena.semEspera(() => painel.waitForSelector('#modal-kanban[open] .cartao-kanban'));
  await cena.apontar(painel, painel.locator('#colunas-kanban .cartao-kanban').first());
  cena.poster();
  await pausa(LEITURA_MS);
  await painel.keyboard.press('Escape');
  await legenda(painel, null);
}

async function criarEmContainer(cena) {
  const { painel, legenda, pausa } = cena;
  await cena.clicar(painel, '#btn-visualizacao-local');
  await cena.clicar(
    painel,
    painel.locator('#secao-bases-locais [aria-label="Criar em container"]'),
    {
      pausaDepois: PAUSA_DA_JANELA_MS,
    },
  );
  await painel.waitForSelector('#modal-container-local[open]');
  await legenda(
    painel,
    'Ambiente local',
    'WildFly e banco no Docker, com a base modelo do Sankhya.',
    {
      lado: 'direita',
    },
  );
  await cena.digitar(painel, '#campo-nome-container', NOME_DO_CONTAINER);
  await cena.clicar(painel, '#btn-criar-container-local');
  await cena.semEspera(async () => {
    await painel
      .locator('#resultado-container-local:not([hidden])')
      .waitFor({ timeout: ESPERA_DA_TELA_MS });
    // Pronto, o HUB abre o WPM numa guia por cima; o vídeo volta ao resultado na janela.
    await cena.moldura
      .locator(`#guias .guia[data-id*="localhost:${PORTA_DO_CONTAINER}"]`)
      .waitFor({ state: 'attached', timeout: ESPERA_DA_TELA_MS });
    await guiaDoHub(cena.moldura).click();
  });
  await cena.apontar(painel, '#resultado-container-local');
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#btn-cancelar-container-local');
  await legenda(painel, null);
}

/** A guia do SankhyaOm que está valendo: a da base, aberta (ou reaberta) por último. */
function paginaDoSankhya(cena) {
  return cena.aplicativo
    .context()
    .pages()
    .filter((pagina) => pagina.url().includes(`localhost:${PORTA_DA_BASE_LOCAL}/mge`))
    .at(-1);
}

/**
 * Abre a base local pela aba Local e, nela, Parceiros com a grade carregada e um registro
 * aberto (tudo borrado). Devolve a guia e o frame da tela.
 */
async function abrirParceiros(cena) {
  cena.ritmo(RITMO.sankhya);
  cena.marcar('sankhya');
  // A base do container é simulada e não abre (daria erro de conexão): volta à guia da base
  // da máquina, aberta já logada no começo.
  await cena.clicar(
    cena.moldura,
    cena.moldura.locator(`#guias .guia[data-id*="localhost:${PORTA_DA_BASE_LOCAL}"]`).first(),
  );
  let sankhya;
  await cena.semEspera(async () => {
    await cena.pausa(PAUSA_DA_JANELA_MS);
    sankhya = paginaDoSankhya(cena);
    await esperarSankhyaPronto(sankhya);
  });
  await cena.clicar(sankhya, 'input[placeholder="Pesquisar"]', { cortarEspera: true });
  await cena.clicar(sankhya, sankhya.getByText('Parceiros', { exact: true }).first(), {
    cortarEspera: true,
  });
  let tela;
  await cena.semEspera(async () => {
    const limite = Date.now() + ESPERA_DA_TELA_MS;
    while (!(tela = sankhya.frames().find((f) => f.url().includes('/Parceiro.xhtml5')))) {
      if (Date.now() > limite) throw new Error('A tela de Parceiros não abriu.');
      await sankhya.waitForTimeout(250);
    }
    await tela.getByText('Mostrar grade').click({ timeout: ESPERA_DA_TELA_MS });
    const atualizar = tela.locator('button:has(span.glyphicons-refresh)');
    for (let i = 0; i < (await atualizar.count()); i++) {
      if (await atualizar.nth(i).isVisible()) await atualizar.nth(i).click();
    }
    await tela
      .locator('.ag-center-cols-container .ag-row')
      .nth(2)
      .waitFor({ timeout: ESPERA_DA_TELA_MS });
  });
  await cena.clicar(
    sankhya,
    tela.locator('.ag-center-cols-container .ag-row').nth(2).locator('.ag-cell').nth(1),
    {
      duplo: true,
      cortarEspera: true,
    },
  );
  await cena.semEspera(() =>
    tela.locator('sk-form-item', { hasText: 'Tipo de pessoa' }).first().waitFor(),
  );
  return { sankhya, tela };
}

/** O clique direito do Inspetor: menu desenhado, `contextmenu` na página e a inspeção. */
async function inspecionarCampo(cena, sankhya, tela) {
  const { legenda, pausa } = cena;
  const campo = tela
    .locator('sk-form-item', { hasText: 'Tipo de pessoa' })
    .locator('sk-combobox')
    .first();
  await legenda(
    sankhya,
    'Inspetor de campos',
    'Clique direito: de qual tabela e coluna vem o campo.',
  );
  await cena.apontar(sankhya, campo);
  await cena.menuDeContexto(sankhya, ['Sankhya: tabela/campo'], 0);
  await pausa(1200);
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
  // A consulta ao dicionário da base pode demorar: a espera sai do vídeo.
  await cena.semEspera(() =>
    tela
      .locator('hub-snk-inspetor button', { hasText: 'Tabela' })
      .first()
      .waitFor({ timeout: ESPERA_DA_TELA_MS }),
  );
  await pausa(LEITURA_LONGA_MS);
  await cena.clicar(sankhya, tela.locator('hub-snk-inspetor button[aria-label="Fechar"]'), {
    cortarEspera: true,
  });
}

async function ligarNoMenu(cena, rotulo) {
  const menu = await abrirMenuDoHub(cena);
  await cena.clicar(menu, itemDoMenu(menu, rotulo));
  await menu.keyboard.press('Escape').catch(() => {});
}

async function mostrarRaioX(cena, sankhya, tela) {
  const { legenda, pausa } = cena;
  await ligarNoMenu(cena, 'Raio-x dos campos');
  await cena.semEspera(() => tela.locator('hub-snk-raio-x').waitFor({ state: 'attached' }));
  await legenda(sankhya, 'Raio-x', 'O nome da coluna em cada campo da tela.', { lado: 'direita' });
  await pausa(LEITURA_MS);
}

async function abrirTelaFlex(cena, sankhya) {
  const { legenda, pausa } = cena;
  cena.ritmo(RITMO.rapido);
  cena.marcar('rapido');
  await ligarNoMenu(cena, 'Compatibilidade com Flash');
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
  await cena.semEspera(async () => {
    await metadados;
    await pausa(DESENHO_DA_TELA_FLEX_MS);
  });
  await legenda(
    sankhya,
    'Telas Flex sem Flash',
    'O Ruffle desenha a tela dentro do HUB (aqui, vazia).',
    {
      lado: 'direita',
    },
  );
  await pausa(LEITURA_MS);
  await legenda(sankhya, null);
}

async function mostrarComunicacao(cena) {
  const { moldura, legenda, pausa } = cena;
  for (const [servico, host] of [
    ['whatsapp', 'web.whatsapp.com'],
    ['gmail', 'mail.google.com'],
  ]) {
    await cena.clicar(moldura, botaoDoServico(servico));
    let pagina;
    await cena.semEspera(async () => {
      pagina = await cena.pagina((url) => URL.canParse(url) && new URL(url).hostname === host);
      await pagina.waitForSelector(`#${servico}.ativa`);
    });
    if (servico === 'whatsapp') {
      await legenda(
        pagina,
        'Barra de comunicação',
        'WhatsApp, Gmail, Chat, Agenda e Meet ao lado (telas fictícias).',
        {
          lado: 'direita',
        },
      );
    }
    await pausa(LEITURA_MS);
  }
  await cena.clicar(moldura, botaoDoServico('gmail'));
}

/** Esc fecha a busca; se o foco não estiver nela, o diálogo é fechado direto. */
async function fecharBuscaRapida(painel) {
  await painel.keyboard.press('Escape');
  await painel.evaluate(() => document.getElementById('modal-busca-rapida')?.close());
  await painel.waitForFunction(() => !document.querySelector('#modal-busca-rapida[open]'));
}

async function mostrarConfiguracoesEAtalhos(cena) {
  const { painel, moldura, legenda, pausa } = cena;
  cena.ritmo(RITMO.maisRapido);
  cena.marcar('maisRapido');
  await cena.clicar(moldura, guiaDoHub(moldura));
  await cena.clicar(painel, '#btn-configuracao');
  await painel.waitForSelector('#modal-configuracao[open]');
  await legenda(
    painel,
    'Configurações',
    'Perfil, acessos, modo Terceiro, tema, backup no Drive...',
    {
      lado: 'direita',
    },
  );
  for (const aba of ['acessos', 'atalhos', 'backup']) {
    await cena.clicar(painel, `#aba-configuracao-${aba}`);
    await pausa(LEITURA_CURTA_MS);
  }
  await cena.clicar(painel, '#btn-cancelar-configuracao');
  await cena.clicar(painel, '#btn-atalhos');
  await legenda(painel, 'Atalhos', 'Os seus programas a um clique.', { lado: 'direita' });
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#btn-atalhos');
  await painel.keyboard.press('Control+KeyK');
  await painel.waitForSelector('#modal-busca-rapida[open]');
  await legenda(painel, 'Busca rápida: Ctrl+K', 'Clientes, bases, projetos e atalhos.', {
    lado: 'direita',
  });
  await cena.digitar(painel, '#campo-busca-rapida', 'boa');
  await pausa(LEITURA_MS);
  await fecharBuscaRapida(painel);
  await cena.clicar(painel, '#btn-visualizacao-agenda');
  await legenda(painel, 'Agenda e OS', 'A Agenda de Recursos, ligada ao Experience.', {
    lado: 'direita',
  });
  await pausa(LEITURA_MS);
}

async function fechar(cena) {
  const { painel, legenda, pausa } = cena;
  cena.ritmo(RITMO.calmo);
  cena.marcar('muitoMais');
  await cena.clicar(painel, '#btn-visualizacao-resumo');
  await legenda(
    painel,
    'E muito mais',
    'Lembretes, OS, cobrança, contatos, Sankhya ID... tudo na wiki.',
  );
  await pausa(LEITURA_MS);
}

export async function roteiro(cena) {
  await abertura(cena);
  await cadastrarCliente(cena);
  await cadastrarBase(cena);
  await abrirBaseJaLogada(cena);
  await mostrarDiretorios(cena);
  await gerarKanbanComIa(cena);
  await criarEmContainer(cena);
  const { sankhya, tela } = await abrirParceiros(cena);
  await inspecionarCampo(cena, sankhya, tela);
  await mostrarRaioX(cena, sankhya, tela);
  await abrirTelaFlex(cena, sankhya);
  await mostrarComunicacao(cena);
  await mostrarConfiguracoesEAtalhos(cena);
  await fechar(cena);
}

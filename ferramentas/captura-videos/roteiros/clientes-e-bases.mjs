/**
 * Vídeo da aba "Clientes e bases" do site (`site/videos/clientes-e-bases.mp4`).
 *
 * O HUB SNK roda sobre os dados fictícios da captura da wiki (`preparar-dados.mjs`), com a
 * situação das bases simulada pelo próprio `capturar.mjs` (os endereços `.example` não
 * respondem). O roteiro segue as páginas Clientes e Bases da wiki (`roteiros/clientes.mjs`
 * e `bases.mjs`): o cliente novo é gravado só na pasta de dados temporária da gravação.
 *
 * Nada sai da máquina nem é aberto: a seta que abre a base já logada só é apontada (a base
 * fictícia não abre, e a guia dela seria tela de terceiro), o banco vinculado é só exibido e
 * cancelado, e no compartilhamento Copiar e Baixar .txt não são clicados, para não mexer na
 * área de transferência nem nos downloads de quem está na máquina.
 */
export const titulo = 'Clientes e bases';
export const texto = 'Cada cliente com as bases, o banco e os acessos num lugar só.';
export const topicos = [
  'Cadastro de clientes',
  'Bases de Produção e Teste',
  'Abrir a base já logada',
  'Banco de dados vinculado',
  'Compartilhar os acessos das bases',
];

const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5000;
const PAUSA_DA_JANELA_MS = 800;
const CLIENTE_NOVO = 'Agropecuária Santa Clara';
const NOME_COMPLETO_DO_CLIENTE_NOVO = 'AGROPECUARIA SANTA CLARA LTDA';
const CLIENTE_DAS_BASES = 'Indústria Alfa';
const URL_DE_PRODUCAO = 'http://alfa-prod.example:8180/mge';

const itemDaLista = (painel, nome) => painel.locator('.item-cliente', { hasText: nome });
const linhaDaBase = (painel, url) => painel.locator('.detalhe .linha-recurso', { hasText: url });
const botaoDaBase = (painel, url, rotulo) =>
  linhaDaBase(painel, url).locator(`[aria-label="${rotulo}"]`);

export async function preparar({ painel, pausa }) {
  await painel.click('#btn-visualizacao-clientes');
  await itemDaLista(painel, CLIENTE_DAS_BASES).waitFor();
  await painel.mouse.move(0, 0);
  await pausa(1000);
}

async function cadastrarCliente(cena) {
  const { painel, legenda, pausa } = cena;
  await cena.clicar(painel, '#btn-novo-cliente', { pausaDepois: PAUSA_DA_JANELA_MS });
  await painel.waitForSelector('#modal-cliente[open]');
  await legenda(
    painel,
    'Cadastrar cliente',
    'O nome e, se quiser, os nomes completos dele no Sankhya.',
    { lado: 'direita' },
  );
  await cena.digitar(painel, '#campo-nome', CLIENTE_NOVO);
  await cena.clicar(painel, '#btn-adicionar-nome-completo');
  await cena.digitar(
    painel,
    painel.locator('#lista-nomes-completos input').last(),
    NOME_COMPLETO_DO_CLIENTE_NOVO,
  );
  await pausa(LEITURA_CURTA_MS);
  await cena.clicar(painel, '#btn-salvar', { pausaDepois: PAUSA_DA_JANELA_MS });
  await painel.waitForSelector('.aviso');
  await cena.apontar(painel, itemDaLista(painel, CLIENTE_NOVO));
  await pausa(LEITURA_CURTA_MS);
}

async function mostrarBases(cena) {
  const { painel, legenda, pausa } = cena;
  await cena.clicar(painel, itemDaLista(painel, CLIENTE_DAS_BASES));
  await cena.clicar(painel, painel.locator('.detalhe-abas button', { hasText: 'Bases' }));
  await linhaDaBase(painel, URL_DE_PRODUCAO).locator('.selo-situacao.ok').waitFor();
  await legenda(
    painel,
    'Bases de Produção e Teste',
    'URL, usuário e senha de cada base, com o selo do tipo.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, linhaDaBase(painel, URL_DE_PRODUCAO).locator('.selo-tipo'));
  await pausa(LEITURA_MS);
  cena.poster();
  await legenda(
    painel,
    'Situação, uptime e versão',
    'O HUB confere se cada base está no ar e guarda o histórico.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, linhaDaBase(painel, URL_DE_PRODUCAO).locator('.situacao-banco-local'));
  await pausa(LEITURA_MS);
}

async function mostrarAberturaJaLogada(cena) {
  const { painel, legenda, pausa } = cena;
  await legenda(
    painel,
    'Abrir a base já logada',
    'A seta abre a base numa guia do HUB, com usuário e senha preenchidos sozinhos.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, botaoDaBase(painel, URL_DE_PRODUCAO, 'Abrir em nova aba'));
  await pausa(LEITURA_LONGA_MS);
}

async function mostrarBancoVinculado(cena) {
  const { painel, legenda, pausa } = cena;
  await legenda(
    painel,
    'Banco de dados vinculado',
    'Com o banco guardado na base, o botão fica verde.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, botaoDaBase(painel, URL_DE_PRODUCAO, 'Editar banco de dados'));
  await pausa(LEITURA_CURTA_MS);
  await cena.clicar(painel, botaoDaBase(painel, URL_DE_PRODUCAO, 'Editar banco de dados'), {
    pausaDepois: PAUSA_DA_JANELA_MS,
  });
  await painel.waitForSelector('#modal-banco[open]');
  await legenda(
    painel,
    'Banco de dados vinculado',
    'Oracle ou SQL Server: host, porta, serviço, usuário e senha.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, '#campo-host');
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#btn-cancelar-banco');
}

async function compartilharBases(cena) {
  const { painel, legenda, pausa } = cena;
  await legenda(painel, null);
  await cena.clicar(
    painel,
    painel.locator('.detalhe [aria-label="Compartilhar informações de bases"]'),
    { pausaDepois: PAUSA_DA_JANELA_MS },
  );
  await painel.waitForSelector('#modal-exportacao[open]');
  await legenda(
    painel,
    'Compartilhar bases',
    'Escolha o que vai de cada base: o acesso ao SankhyaOm e o banco de dados.',
    { lado: 'direita' },
  );
  const linhaDeProducao = painel.locator('#linhas-de-exportacao .linha-de-exportacao', {
    hasText: URL_DE_PRODUCAO,
  });
  await cena.clicar(painel, linhaDeProducao.locator('input[type="checkbox"]').nth(1));
  await pausa(LEITURA_CURTA_MS);
  await legenda(
    painel,
    'Copiar ou baixar .txt',
    'No mesmo formato que a importação de cadastros lê do outro lado.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, '#btn-baixar-exportacao');
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#btn-fechar-exportacao');
}

export async function roteiro(cena) {
  const { painel, legenda, pausa } = cena;

  await legenda(
    painel,
    'Clientes',
    'Cada cliente reúne as bases, os diretórios, os projetos, os links e os contatos.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, '#lista-clientes');
  await pausa(LEITURA_MS);

  await cadastrarCliente(cena);
  await mostrarBases(cena);
  await mostrarAberturaJaLogada(cena);
  await mostrarBancoVinculado(cena);
  await compartilharBases(cena);
}

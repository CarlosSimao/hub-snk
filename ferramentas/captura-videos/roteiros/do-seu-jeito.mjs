/**
 * Vídeo da aba "Do seu jeito" do site (`site/videos/do-seu-jeito.mp4`).
 *
 * O HUB SNK roda sobre os dados fictícios da captura da wiki. O perfil e o Terceiro são
 * salvos de verdade, mas só na pasta de dados fictícia da gravação. O Google Drive e o
 * backup respondem pela mesma simulação da página Backup da wiki
 * (`captura-wiki/roteiros/backup.mjs`): a conta é fictícia e nada é enviado. Os favoritos
 * nascem em memória (`captura-wiki/roteiros/importar-e-exportar.mjs`) e entram direto no
 * campo de arquivo, sem o seletor do sistema, que não sairia na gravação; a importação
 * para na conferência e é cancelada.
 */
import { CONTA, criarSimulacao } from '../../captura-wiki/roteiros/backup.mjs';
import { favoritosDoChrome } from '../../captura-wiki/roteiros/importar-e-exportar.mjs';

export const titulo = 'Do seu jeito';
export const texto = 'O HUB mostra o que serve ao seu trabalho.';
export const topicos = [
  'Acessos por perfil',
  'Modo Terceiro, para quem não é da Sankhya',
  'Tema claro e escuro',
  'Importar favoritos do navegador',
  'Cópia dos dados no Google Drive',
];

const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5000;
const PERFIL_DE_EXEMPLO = 'gerente-de-projeto';
const PERFIL_DOS_DADOS = 'desenvolvedor';

/** As rotas que a simulação do backup responde: Drive, backup e o seletor de pasta. */
const ehRotaDoBackup = (url) =>
  /^\/api\/(drive|backup)(\/|$)|^\/api\/sistema\/selecionar-pasta$/.test(url.pathname);

async function simularGoogleDrive(painel) {
  const simulacao = criarSimulacao();
  // Já conectado: o vídeo mostra a cópia, não a tela de autorização do Google.
  Object.assign(simulacao.estado.drive, { conectado: true, email: CONTA, escopoConcedido: true });
  await painel.route(ehRotaDoBackup, (rota) => {
    const requisicao = rota.request();
    const caminho = new URL(requisicao.url()).pathname;
    rota.fulfill({
      json: simulacao.responder(requisicao.method(), caminho, requisicao.postDataJSON()),
    });
  });
}

export async function preparar({ painel, pausa }) {
  await simularGoogleDrive(painel);
  // O Resumo, sem sessão do Experience, abriria com o erro das OS: a lista de clientes não.
  await painel.click('#btn-visualizacao-clientes');
  await painel.mouse.move(0, 0);
  await pausa(1000);
}

const esperarAviso = (painel, texto) => painel.locator('.aviso', { hasText: texto }).waitFor();

async function abrirConfiguracoes(cena, aba) {
  await cena.clicar(cena.painel, '#btn-configuracao');
  await cena.painel.waitForSelector('#modal-configuracao[open]');
  await cena.clicar(cena.painel, `#aba-configuracao-${aba}`);
  await cena.painel.waitForSelector(`#painel-configuracao-${aba}:not([hidden])`);
}

async function trocarPerfil(cena, perfil) {
  await cena.apontar(cena.painel, '#campo-perfil');
  await cena.painel.selectOption('#campo-perfil', perfil);
}

async function mostrarAcessosPorPerfil(cena) {
  const { painel, legenda, pausa } = cena;
  await abrirConfiguracoes(cena, 'acessos');
  await legenda(
    painel,
    'Acessos por perfil',
    'Consultor, Analista, Gerente de Projetos ou Desenvolvedor: cada um marca o que aparece.',
  );
  await trocarPerfil(cena, PERFIL_DE_EXEMPLO);
  await pausa(LEITURA_MS);
  await cena.apontar(
    painel,
    painel.locator('.grupo-de-acessos legend').filter({ visible: true }).first(),
  );
  await legenda(
    painel,
    'Ajuste caixa por caixa',
    'Desmarcado só fica oculto: nenhum dado é apagado.',
  );
  await pausa(LEITURA_MS);
  // Volta ao perfil dos dados: o que muda depois de salvar é só o Terceiro.
  await trocarPerfil(cena, PERFIL_DOS_DADOS);
  await pausa(1000);
}

async function ligarTerceiro(cena) {
  const { painel, moldura, legenda, pausa } = cena;
  await cena.clicar(painel, '#campo-terceiro');
  await legenda(
    painel,
    'Modo Terceiro',
    'Para quem não é da Sankhya: some o que depende do SankhyaOm e do Experience.',
  );
  await cena.apontar(
    painel,
    painel.locator('label.campo-checkbox', {
      has: painel.locator('[data-funcionalidade="agenda"]'),
    }),
  );
  cena.poster();
  await pausa(LEITURA_MS);

  // Salvar acessos recarrega o Painel, e a moldura relê o Terceiro na carga.
  const recarga = painel.waitForEvent('load');
  await cena.clicar(painel, '#btn-salvar-configuracao');
  await recarga;
  await painel.waitForSelector('#btn-visualizacao-clientes');
  await moldura.locator('#abas button[data-id="erp"]').waitFor({ state: 'hidden' });
  await cena.apontar(moldura, '#abas');
  await legenda(
    painel,
    'Modo Terceiro',
    'Sem Agenda, OS e as guias SankhyaOm e Experience. O resto do HUB continua igual.',
  );
  await pausa(LEITURA_LONGA_MS);
}

async function trocarTema(cena) {
  const { painel, legenda } = cena;
  await abrirConfiguracoes(cena, 'geral');
  await legenda(painel, 'Tema claro ou escuro', 'Um clique no botão do tema, e muda na hora.');
  await cena.clicar(painel, '#btn-tema', { pausaDepois: LEITURA_MS });
}

async function ligarCopiaNoDrive(cena) {
  const { painel, legenda, pausa } = cena;
  const corpoDoBackup = painel.locator('#corpo-backup');
  await cena.clicar(painel, '#aba-configuracao-backup');
  await legenda(
    painel,
    'Cópia no Google Drive',
    'Uma cópia sempre atual dos dados do HUB, na sua conta do Google.',
  );
  await cena.clicar(
    painel,
    corpoDoBackup.locator('label.campo-checkbox', { hasText: 'Manter no Google Drive' }),
  );
  await esperarAviso(painel, 'Cópia no Google Drive ligada.');
  await pausa(LEITURA_CURTA_MS);
  await cena.clicar(
    painel,
    corpoDoBackup.getByRole('button', { name: 'Enviar agora', exact: true }),
  );
  await esperarAviso(painel, 'Cópia enviada ao Google Drive.');
  await legenda(
    painel,
    'Só os arquivos do HUB',
    'Ele só enxerga e altera o que ele mesmo criou no seu Drive.',
  );
  await pausa(LEITURA_MS);
  // Senão, a legenda velha volta junto com a próxima janela aberta.
  await legenda(painel, null);
  await cena.clicar(painel, '#btn-cancelar-configuracao');
}

async function importarFavoritos(cena) {
  const { painel, legenda, pausa } = cena;
  await cena.clicar(painel, '#btn-visualizacao-clientes');
  await cena.clicar(painel, painel.locator('.acoes-da-lista button', { hasText: 'Importar' }));
  await cena.clicar(
    painel,
    painel.locator('.opcao-de-importacao', { hasText: 'favoritos do navegador' }),
  );
  await cena.clicar(painel, '#btn-avancar-importacao');
  await cena.apontar(painel, '#area-de-arquivo');
  await legenda(
    painel,
    'Importar favoritos',
    'Arraste o arquivo de favoritos do navegador: ele é lido na própria tela.',
  );
  await pausa(LEITURA_CURTA_MS);
  await painel.setInputFiles('#campo-arquivo-de-favoritos', favoritosDoChrome());
  await painel.waitForSelector('#etapa-importacao-arvore:not([hidden])');
  await cena.clicar(
    painel,
    painel.locator('.no-de-pasta-cabecalho', { hasText: 'Clientes' }).locator('input'),
  );
  await cena.clicar(painel, '#btn-avancar-importacao');
  await painel.waitForSelector('#etapa-importacao-formulario:not([hidden])');
  await cena.apontar(
    painel,
    painel.locator('.linha-de-importacao').first().getByLabel('Tipo de base'),
  );
  await legenda(
    painel,
    'Cada favorito vira uma base',
    'O cliente e o tipo saem do nome: "Santa Clara - PROD" é a base de Produção.',
  );
  await pausa(LEITURA_LONGA_MS);
  await cena.clicar(painel, '#btn-cancelar-importacao');
}

export async function roteiro(cena) {
  const { painel, legenda, pausa } = cena;
  await legenda(painel, titulo, 'Escolha o que aparece, o tema e onde ficam os seus dados.');
  await pausa(LEITURA_CURTA_MS);
  await mostrarAcessosPorPerfil(cena);
  await ligarTerceiro(cena);
  await trocarTema(cena);
  await ligarCopiaNoDrive(cena);
  await importarFavoritos(cena);
  await legenda(
    painel,
    'Importar e exportar',
    'Também os repositórios Git da máquina e os cadastros de outro HUB.',
  );
  await pausa(LEITURA_MS);
}

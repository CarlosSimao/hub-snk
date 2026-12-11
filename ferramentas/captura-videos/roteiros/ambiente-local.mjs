/**
 * Vídeo da aba "Ambiente local" do site (`site/videos/ambiente-local.mp4`).
 *
 * Bases, bancos e log vêm da página Ambiente local da wiki
 * (`captura-wiki/roteiros/ambiente-local.mjs`): o `semear` de lá cria a pasta de WildFly de
 * mentira, com um `server.log` de verdade, e as rotas de lá respondem a situação, o Iniciar
 * e a criação em container. Nenhum WildFly, container ou banco é iniciado, parado ou criado:
 * o Iniciar só muda o estado da simulação, e a criação em container é respondida inteira
 * por rota, já terminada.
 *
 * O log ao vivo abre, no HUB, numa janela própria, que a gravação não compõe (ela só junta
 * as guias da janela principal). Aqui o `window.open` do painel mostra a mesma página
 * `log.html`, no mesmo tamanho, num quadro por cima do painel.
 */
import {
  BANCO_ALFA,
  BASE_HOMOLOGACAO,
  BASE_SUPORTE,
  semear,
  simularCriacaoEmContainer,
  simularRotas,
} from '../../captura-wiki/roteiros/ambiente-local.mjs';

export { semear };
export const titulo = 'Ambiente local';
export const texto = 'As bases e os bancos da sua máquina, num lugar só.';
export const topicos = [
  'Bases locais do WildFly: situação, iniciar e parar',
  'Bancos de dados no Docker',
  'Criar base e banco em container',
  'Log da base ao vivo',
];

const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5000;
const NOME_DO_CONTAINER = 'dev436';
/** O que a janela do log mostra quando terminou de ler o `server.log` semeado. */
const FIM_DO_LOG = 'WFLYSRV0025';
/** O tamanho que o painel pede para a janela do log (`abrirJanelaDeLogDaBase`). */
const JANELA_DO_LOG = { largura: 960, altura: 640 };

const secaoDasBases = (painel) => painel.locator('#secao-bases-locais');
const secaoDosBancos = (painel) => painel.locator('#secao-bancos-locais');
const linhaDaBase = (painel, base) =>
  secaoDasBases(painel).locator('.linha-recurso', { hasText: base.nome });
const linhaDoBanco = (painel, banco) =>
  secaoDosBancos(painel).locator('.linha-recurso', { hasText: banco.container });
const botao = (local, rotulo) => local.locator(`[aria-label="${rotulo}"]`).first();
const selo = (linha) => linha.locator('.selo-situacao');
/** O selo já na situação `estado` (`ok` ou `erro`), para esperar a troca. */
const seloEm = (linha, estado) => linha.locator(`.selo-situacao.${estado}`);

/**
 * Troca o `window.open` do painel: a página do log abre num `<dialog>` com a `log.html`
 * num iframe; o resto (o WPM do fim da criação em container) não abre nada.
 */
async function abrirJanelasNoPainel(painel) {
  await painel.evaluate(({ largura, altura }) => {
    window.open = (endereco) => {
      if (!String(endereco).startsWith('/log.html')) return null;
      const janela = document.createElement('dialog');
      janela.className = 'janela-do-log-no-video';
      janela.style.cssText = `padding:0;border:1px solid #3a4660;border-radius:8px;overflow:hidden;
        width:min(${largura}px,94vw);height:min(${altura}px,88vh);background:#0b1220;`;
      const quadro = document.createElement('iframe');
      quadro.src = endereco;
      quadro.style.cssText = 'width:100%;height:100%;border:0;display:block;';
      janela.append(quadro);
      document.body.append(janela);
      janela.showModal();
      return null;
    };
  }, JANELA_DO_LOG);
}

export async function preparar({ painel, pausa }) {
  await simularRotas(painel);
  await simularCriacaoEmContainer(painel);
  await abrirJanelasNoPainel(painel);
  await painel.click('#btn-visualizacao-local');
  await seloEm(linhaDaBase(painel, BASE_HOMOLOGACAO), 'ok').waitFor();
  await seloEm(linhaDoBanco(painel, BANCO_ALFA), 'erro').waitFor();
  await painel.mouse.move(0, 0);
  await pausa(1000);
}

async function mostrarBases(cena) {
  const { painel, legenda, pausa } = cena;
  const homologacao = linhaDaBase(painel, BASE_HOMOLOGACAO);
  const suporte = linhaDaBase(painel, BASE_SUPORTE);

  await legenda(
    painel,
    'Bases locais (WildFly)',
    'Cada SankhyaOm da máquina, com a versão, a situação e o uptime.',
  );
  await cena.apontar(painel, selo(homologacao));
  await pausa(LEITURA_MS);
  cena.poster();

  await cena.apontar(painel, botao(suporte, 'Iniciar'));
  await legenda(
    painel,
    'Iniciar, reiniciar e parar',
    'Sobe o WildFly pelo script da pasta e desliga de forma limpa.',
  );
  await pausa(LEITURA_CURTA_MS);
  await cena.clicar(painel, botao(suporte, 'Iniciar'));
  await seloEm(suporte, 'ok').waitFor();
  await cena.apontar(painel, selo(suporte));
  await pausa(LEITURA_MS);
}

async function mostrarBancos(cena) {
  const { painel, legenda, pausa } = cena;
  const bancoAlfa = linhaDoBanco(painel, BANCO_ALFA);

  await cena.apontar(painel, selo(bancoAlfa));
  await legenda(
    painel,
    'Bancos de dados no Docker',
    'Os containers dos bancos, com a situação conferida pelo login no banco.',
  );
  await pausa(LEITURA_MS);
  await cena.clicar(painel, botao(bancoAlfa, 'Iniciar'));
  await seloEm(bancoAlfa, 'ok').waitFor();
  await legenda(painel, 'Ligar e parar o container', 'Sem abrir o terminal do Docker.');
  await cena.apontar(painel, selo(bancoAlfa));
  await pausa(LEITURA_CURTA_MS);
}

async function criarEmContainer(cena) {
  const { painel, legenda, pausa } = cena;

  await cena.clicar(painel, botao(secaoDasBases(painel), 'Criar em container'), {
    pausaDepois: 800,
  });
  await painel.waitForSelector('#modal-container-local[open]');
  await legenda(
    painel,
    'Criar em container',
    'WildFly, banco ou os dois no Docker, já com a base modelo do Sankhya.',
    { lado: 'direita' },
  );
  await cena.digitar(painel, '#campo-nome-container', NOME_DO_CONTAINER);
  await cena.apontar(painel, '#campo-sgbd-container');
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#btn-criar-container-local');
  await painel.locator('#resultado-container-local:not([hidden])').waitFor();
  await legenda(
    painel,
    'Pronto para o WPM',
    'O andamento na tela e, no fim, os dados do banco para instalar o Sankhya.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, '#resultado-container-local');
  await pausa(LEITURA_LONGA_MS);
  await cena.clicar(painel, '#btn-cancelar-container-local');
  await legenda(painel, null);
}

async function mostrarLog(cena) {
  const { painel, legenda, pausa } = cena;
  const homologacao = linhaDaBase(painel, BASE_HOMOLOGACAO);

  await cena.clicar(painel, botao(homologacao, 'Abrir log'), { pausaDepois: 800 });
  const log = painel.frameLocator('.janela-do-log-no-video iframe');
  await log.locator('#log-corpo', { hasText: FIM_DO_LOG }).waitFor();
  await legenda(
    painel,
    'Log ao vivo',
    'O server.log da base numa janela própria, acompanhando o que é escrito.',
    { lado: 'direita' },
  );
  await pausa(LEITURA_LONGA_MS);
  // Fechar a janela do log: fora de cena, como o `fechar` da janela de verdade.
  await painel.evaluate(() => document.querySelector('.janela-do-log-no-video').close());
  await legenda(painel, 'Ambiente local', 'Tudo o que roda na sua máquina, sem sair do HUB.');
  await pausa(LEITURA_MS);
}

export async function roteiro(cena) {
  await mostrarBases(cena);
  await mostrarBancos(cena);
  await criarEmContainer(cena);
  await mostrarLog(cena);
}

/**
 * Vídeo da aba "Sankhya no HUB" do site (`site/videos/sankhya-no-hub.mp4`).
 *
 * Grava com o Experience de verdade, logado pela sessão do `node gravar.mjs --entrar`
 * (`usaSessaoDoExperience`), e a guia sai inteira borrada (`borrao.mjs`): o roteiro só clica
 * na guia e mostra a tela inicial. A guia SankhyaOm não tem sessão e fica no login do
 * Sankhya Pass, também borrado menos a estrutura: o roteiro aponta o campo de e-mail e não
 * clica em nada lá. O "Entrar com Google" é o botão do HUB, na aba Sankhya.
 *
 * Do lado do HUB, tudo é fictício: o cartão do Sankhya ID responde pelo cofre simulado da
 * página Sankhya ID da wiki (`captura-wiki/roteiros/sankhya-id.mjs`), e o sino, por uma
 * rota com o aviso de sessão vencida. O cofre copiado com a sessão sai do perfil da
 * gravação (`semear`): sem Sankhya ID salvo, o login automático não digita nada no
 * Sankhya Pass. As OS do Resumo respondem vazias, para nenhum dado do Experience aparecer
 * legível no Painel.
 */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  EMAIL_FICTICIO,
  SENHA_FICTICIA,
  simularCofre,
} from '../../captura-wiki/roteiros/sankhya-id.mjs';

export const titulo = 'Sankhya no HUB';
export const texto = 'SankhyaOm e Experience em guias, com login automático.';
export const topicos = [
  'Guias SankhyaOm e Experience',
  'Login automático com o Sankhya ID',
  'Entrar com Google pelo Sankhya Pass',
  'Sessão vencida: o sino avisa, o código é seu',
];
export const usaSessaoDoExperience = true;

const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5500;
const ESPERA_DA_GUIA_MS = 60_000;
const INTERVALO_DE_PROCURA_MS = 500;
const ESPERA_DA_MARCA_MS = 1500;
/** O Experience é uma SPA: depois do `load`, o tempo de desenhar a tela inicial. */
const DESENHO_DO_EXPERIENCE_MS = 5000;
const MINUTO_MS = 60_000;
/** O `EventSource` do sino só reconecta depois disto: as notificações ficam as da rota. */
const RECONEXAO_DO_FLUXO_MS = 10 * MINUTO_MS;
const HOSTS_DO_SANKHYA_OM = ['pass.snk.services', 'skw.sankhya.com.br'];
const HOSTS_DO_EXPERIENCE = ['experience.sankhya.com.br'];
const guiaDaMoldura = (id) => `#abas button[data-id="${id}"]`;

/** Mesmo título, mensagem e chave do pedido de login de `src/rotas/rotasSistema.ts`. */
function avisoDeSessaoVencida() {
  const desde = new Date(Date.now() - 12 * MINUTO_MS).toISOString();
  return {
    id: 'b7d1e2f3-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
    origem: 'sistema',
    tag: 'padrão',
    chave: `sankhya-precisa-do-usuario:sankhya-erp:${desde}`,
    titulo: 'A sessão do SankhyaOm venceu',
    mensagem:
      'Clique em Entrar: na janela que abrir, faça o login do Google e digite o código do app ' +
      'autenticador. Até lá, a Agenda, as ocorrências e as solicitações não são consultadas.',
    criadaEm: desde,
    lida: false,
    erroDoEmail: '',
  };
}

/**
 * Sem o cofre copiado com a sessão, o login automático das guias não tem o que digitar.
 * A sessão do Experience fica nos cookies da guia, e não no cofre.
 */
export function semear(pastaDeDados) {
  rmSync(join(pastaDeDados, '..', 'perfil', 'credenciais.json'), { force: true });
}

/** O sino só com o aviso fictício: nada que o aplicativo emitir de verdade chega à tela. */
async function simularSino(painel) {
  const aviso = avisoDeSessaoVencida();
  await painel.route(
    (url) => url.pathname === '/api/notificacoes',
    (rota) =>
      rota.request().method() === 'GET'
        ? rota.fulfill({ json: { notificacoes: [aviso], naoLidas: 1 } })
        : rota.abort(),
  );
  await painel.route(
    (url) => url.pathname === '/api/notificacoes/fluxo',
    (rota) =>
      rota.fulfill({
        contentType: 'text/event-stream',
        body: `retry: ${RECONEXAO_DO_FLUXO_MS}\n\n`,
      }),
  );
}

/**
 * Marca, pelo processo principal, a guia da janela num dos hosts. Só as guias da janela
 * contam: a janela oculta do HUB também abre o Experience.
 */
function marcarGuia(aplicativo, hosts) {
  return aplicativo.evaluate(async ({ BrowserWindow }, aceitos) => {
    const janela = BrowserWindow.getAllWindows().find((j) => j.isVisible());
    const hostDe = (url) => (URL.canParse(url) ? new URL(url).hostname : '');
    const guia = janela.contentView.children.find((g) =>
      aceitos.includes(hostDe(g.webContents.getURL())),
    );
    if (!guia) return null;
    const marca = `guia-${Math.random().toString(36).slice(2)}`;
    const marcou = await guia.webContents
      .executeJavaScript(`window.__hubSnkGuiaDoRoteiro = ${JSON.stringify(marca)}`)
      .then(
        () => true,
        () => false,
      );
    return marcou ? marca : null;
  }, hosts);
}

/** A página do Playwright com a marca; página escondida pode não responder, daí o prazo. */
async function paginaComMarca(aplicativo, marca, pausa) {
  for (const pagina of aplicativo.context().pages()) {
    const lida = await Promise.race([
      pagina.evaluate(() => window.__hubSnkGuiaDoRoteiro).catch(() => null),
      pausa(ESPERA_DA_MARCA_MS),
    ]);
    if (lida === marca) return pagina;
  }
  return null;
}

async function paginaDaGuia({ aplicativo, pausa }, hosts) {
  const limite = Date.now() + ESPERA_DA_GUIA_MS;
  while (Date.now() < limite) {
    const marca = await marcarGuia(aplicativo, hosts);
    const pagina = marca && (await paginaComMarca(aplicativo, marca, pausa));
    if (pagina) return pagina;
    await pausa(INTERVALO_DE_PROCURA_MS);
  }
  throw new Error(`Nenhuma guia em ${hosts.join(' ou ')}: confira a sessão do --entrar.`);
}

/** A primeira tela do Sankhya Pass só pede o e-mail; o Google vem depois, conforme a conta. */
const campoDoEmail = (pagina) => pagina.getByPlaceholder(/e-mail/i).first();

/** Guias dos dois sistemas, achadas no `preparar` e usadas no roteiro. */
let sankhyaOm;
let experience;

export async function preparar(cena) {
  const { painel, pausa } = cena;
  await simularCofre(painel, {
    email: EMAIL_FICTICIO,
    senha: SENHA_FICTICIA,
    sessoes: { 'sankhya-erp': true, 'sankhya-experience': true },
  });
  await simularSino(painel);
  await painel.route(/\/api\/os\/consultar$/, (rota) => rota.fulfill({ json: { itens: [] } }));
  await painel.reload();
  await painel.waitForSelector('#indicador-git-global:not([hidden])');
  await painel.click('#btn-visualizacao-clientes');

  experience = await paginaDaGuia(cena, HOSTS_DO_EXPERIENCE);
  await experience.waitForLoadState('load', { timeout: ESPERA_DA_GUIA_MS });
  await pausa(DESENHO_DO_EXPERIENCE_MS);
  sankhyaOm = await paginaDaGuia(cena, HOSTS_DO_SANKHYA_OM);
  await campoDoEmail(sankhyaOm).waitFor({ timeout: ESPERA_DA_GUIA_MS });
  await painel.mouse.move(0, 0);
  await pausa(1000);
}

async function mostrarGuias(cena) {
  const { painel, moldura, legenda, pausa } = cena;
  await cena.apontar(moldura, '#abas');
  await legenda(painel, titulo, 'SankhyaOm e Experience em guias, ao lado do Painel.');
  await pausa(LEITURA_MS);
  // Senão, a legenda velha reaparece quando o Painel voltar à tela.
  await legenda(painel, null);

  await cena.clicar(moldura, guiaDaMoldura('experience'), { pausaDepois: 1000 });
  await legenda(
    experience,
    'Experience já logado',
    'Com a sessão válida, a guia chega pronta. Os dados aparecem borrados no vídeo.',
  );
  await pausa(LEITURA_LONGA_MS);
}

async function mostrarSankhyaPass(cena) {
  const { moldura, legenda, pausa } = cena;
  await cena.clicar(moldura, guiaDaMoldura('erp'), { pausaDepois: 1000 });
  await legenda(
    sankhyaOm,
    'SankhyaOm pelo Sankhya Pass',
    'Sem sessão, a guia abre no login: a entrada é com a sua conta Google.',
  );
  // Só apontado: nada é digitado no login de verdade.
  await cena.apontar(sankhyaOm, campoDoEmail(sankhyaOm));
  await pausa(LEITURA_LONGA_MS);
}

async function mostrarLoginAutomatico(cena) {
  const { painel, moldura, legenda, pausa } = cena;
  const cartao = (papel) => painel.locator(`#cartao-sankhya-id [data-papel="${papel}"]`);
  await cena.clicar(moldura, guiaDaMoldura('hub'));
  await cena.clicar(painel, '#btn-configuracao');
  await cena.clicar(painel, '#aba-configuracao-sankhya-id');
  await painel.waitForSelector('#cartao-sankhya-id [data-papel="status-sankhya-experience"].ok');
  await cena.apontar(painel, cartao('usuario'));
  await legenda(
    painel,
    'Login automático',
    'Informe o e-mail uma vez: o HUB entra sozinho ao abrir e quando a sessão expira.',
  );
  await pausa(LEITURA_MS);
  await cena.apontar(painel, cartao('entrar-com-google'));
  await legenda(
    painel,
    'Entrar com Google',
    'O HUB digita o seu e-mail no Sankhya Pass e escolhe a conta; o Google e o código ficam com você.',
  );
  await pausa(LEITURA_LONGA_MS);
  await cena.apontar(painel, cartao('status-sankhya-erp'));
  await legenda(
    painel,
    'Uma linha por sistema',
    'O selo mostra o estado real da sessão, o mesmo do sino.',
  );
  cena.poster();
  await pausa(LEITURA_MS);
  await legenda(painel, null);
  await cena.clicar(painel, '#btn-cancelar-configuracao');
}

async function mostrarSessaoVencida(cena) {
  const { painel, legenda, pausa } = cena;
  await cena.clicar(painel, '#btn-notificacoes');
  const entrar = painel
    .locator('.notificacao-com-acao')
    .getByRole('button', { name: 'Entrar', exact: true });
  await entrar.waitFor();
  await legenda(painel, 'Quando a sessão vence', 'O sino avisa, e o login espera por você.');
  await cena.apontar(painel, entrar);
  await pausa(LEITURA_MS);
  // Só apontado: o Entrar abriria a janela de login de verdade.
  await legenda(
    painel,
    'O código é sempre seu',
    'Em Entrar, a janela de login abre e você digita o código do app autenticador.',
  );
  await pausa(LEITURA_LONGA_MS);
}

export async function roteiro(cena) {
  await mostrarGuias(cena);
  await mostrarSankhyaPass(cena);
  await mostrarLoginAutomatico(cena);
  await mostrarSessaoVencida(cena);
}

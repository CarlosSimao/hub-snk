/**
 * Vídeo da aba "Contatos e comunicação" do site (`site/videos/contatos-e-comunicacao.mp4`).
 *
 * O HUB SNK roda sobre os dados fictícios da captura da wiki, e o painel da barra de
 * comunicação mostra as telas fictícias de `captura-wiki/comunicacao-ficticia.mjs` no lugar
 * do WhatsApp Web e do Google: nenhuma conta real, nada sai para a rede. O e-mail vai só até
 * o formulário preenchido e é descartado; mesmo assim, o envio e qualquer gravação de
 * contato ficam bloqueados aqui. O Salvar contato da conversa só é apontado: a tela
 * fictícia não tem o perfil que o botão lê.
 */
import {
  servirComunicacaoFicticia,
  HOSTS_DA_COMUNICACAO_FICTICIA,
} from '../../captura-wiki/comunicacao-ficticia.mjs';
import { itemDoMenu } from './inspetor.mjs';

export const titulo = 'Contatos e comunicação';
export const texto = 'As pessoas dos clientes e o WhatsApp, o Gmail e o Google ao lado.';
export const topicos = [
  'Contatos de todos os clientes, com filtros',
  'WhatsApp e e-mail direto do contato',
  'Barra de comunicação: WhatsApp, Gmail, Chat, Agenda e Meet',
];

/** As telas do WhatsApp e do Google são as fictícias da wiki: não levam borrão. */
export const hostsFicticios = HOSTS_DA_COMUNICACAO_FICTICIA;

const CONTATO = 'Marina Duarte';
const FILTRO_DO_CONTATO = 'mar';
/** O `ENDERECO_DE_CONVERSA_DO_WHATSAPP` do painel (`public/js/app.js`). */
const ENDERECO_DA_CONVERSA = /^https:\/\/web\.whatsapp\.com\/send\b/;
const HOST_DO_SERVICO = {
  whatsapp: 'web.whatsapp.com',
  gmail: 'mail.google.com',
  chat: 'chat.google.com',
  agenda: 'calendar.google.com',
  meet: 'meet.google.com',
};
/** Carregados antes da gravação: os contadores de não lidas já aparecem acesos. */
const SERVICOS_COM_AVISO = ['whatsapp', 'gmail', 'chat'];
const SERVICOS_DO_GOOGLE = [
  {
    servico: 'gmail',
    titulo: 'Gmail',
    texto: 'A caixa de entrada no painel; o login do Google vale para os outros três.',
  },
  { servico: 'chat', titulo: 'Google Chat', texto: 'As conversas e os espaços do Chat.' },
];
/** Só apontados: abrir cada um deixaria o vídeo acima dos 90 s. */
const SERVICOS_SO_APONTADOS = ['agenda', 'meet'];
const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5500;

const botaoDoServico = (servico) => `#servicos [data-servico="${servico}"]`;
const linhaDoContato = (painel) => painel.locator('.linha-recurso', { hasText: CONTATO });
const botaoDoContato = (painel, rotulo) =>
  linhaDoContato(painel).locator(`[aria-label="${rotulo}"]`);

/** A tela fictícia do serviço no painel da barra, já desenhada. `esperarPagina` é o `cena.pagina`. */
async function paginaDoServico(esperarPagina, servico) {
  const host = HOST_DO_SERVICO[servico];
  const pagina = await esperarPagina((url) => URL.canParse(url) && new URL(url).hostname === host);
  await pagina.waitForSelector(`#${servico}.ativa`);
  return pagina;
}

/** Nada sai do HUB: o envio de e-mail e as gravações de contato são recusados. */
async function bloquearGravacoes(painel) {
  await painel.route('**/api/email', (rota) => rota.abort());
  await painel.route('**/api/contatos**', (rota) =>
    rota.request().method() === 'GET' ? rota.fallback() : rota.abort(),
  );
}

export async function preparar({ aplicativo, painel, moldura, pausa, pagina }) {
  await servirComunicacaoFicticia(aplicativo);
  // Sem sessão do Experience, o Resumo abriria com o erro das OS não concluídas.
  await painel.route(/\/api\/os\/consultar$/, (rota) => rota.fulfill({ json: { itens: [] } }));
  await bloquearGravacoes(painel);
  await painel.reload();
  await painel.waitForSelector('#indicador-git-global:not([hidden])');
  for (const servico of SERVICOS_COM_AVISO) {
    await moldura.click(botaoDoServico(servico));
    await paginaDoServico(pagina, servico);
  }
  await moldura.click(botaoDoServico(SERVICOS_COM_AVISO.at(-1)));
  await moldura.waitForFunction(
    (quantidade) =>
      document.querySelectorAll('#servicos .contador:not([hidden])').length === quantidade,
    SERVICOS_COM_AVISO.length,
  );
  await painel.click('#btn-visualizacao-resumo').catch(() => {});
  await painel.mouse.move(0, 0);
  await pausa(1000);
}

async function mostrarContatos(cena) {
  const { painel, legenda, pausa } = cena;
  await cena.clicar(painel, '#btn-visualizacao-contatos');
  await painel.waitForSelector('#mount-contatos .linha-recurso');
  await legenda(
    painel,
    'Contatos',
    'De todos os clientes: cargo, cliente, gestor, telefone e e-mail.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, linhaDoContato(painel));
  await pausa(LEITURA_MS);
  await legenda(painel, 'Filtros que se somam', 'Por nome, por cliente ou só os gerentes.', {
    lado: 'direita',
  });
  await cena.digitar(painel, '#campo-filtro-nome-contato', FILTRO_DO_CONTATO);
  await pausa(LEITURA_CURTA_MS);
}

async function conversarNoWhatsapp(cena) {
  const { painel, moldura, legenda, pausa } = cena;
  await legenda(
    painel,
    'Conversar no WhatsApp',
    'O balão abre a conversa com o telefone do contato.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, botaoDoContato(painel, 'Conversar no WhatsApp'));
  await pausa(LEITURA_CURTA_MS);
  await cena.clicar(painel, botaoDoContato(painel, 'Conversar no WhatsApp'));
  // O painel do WhatsApp já carregado navega para a conversa: a carga sai do vídeo.
  let whatsapp;
  await cena.semEspera(async () => {
    whatsapp = await paginaDoServico(cena.pagina, 'whatsapp');
    await whatsapp.waitForURL(ENDERECO_DA_CONVERSA);
    await whatsapp.waitForSelector('#whatsapp.ativa');
  });
  await legenda(
    whatsapp,
    'No painel da barra lateral',
    'Por cima das guias, sem trocar de tela. As telas aqui são fictícias.',
    { lado: 'direita' },
  );
  cena.poster();
  await pausa(LEITURA_MS);
  await cena.apontar(moldura, '#salvarContato');
  await legenda(
    whatsapp,
    'Salvar contato da conversa',
    'Nome e telefone da conversa vão para os Contatos; nada grava sem o Salvar.',
    { lado: 'direita' },
  );
  await pausa(LEITURA_LONGA_MS);
}

async function mostrarServicosDoGoogle(cena) {
  const { painel, moldura, legenda, pausa } = cena;
  for (const { servico, titulo: nome, texto: explicacao } of SERVICOS_DO_GOOGLE) {
    await cena.clicar(moldura, botaoDoServico(servico));
    let pagina;
    await cena.semEspera(async () => {
      pagina = await paginaDoServico(cena.pagina, servico);
    });
    await legenda(pagina, nome, explicacao, { lado: 'direita' });
    await pausa(LEITURA_MS);
  }
  // Clicar de novo no serviço aberto fecha o painel.
  await cena.clicar(moldura, botaoDoServico(SERVICOS_DO_GOOGLE.at(-1).servico));
  await legenda(
    painel,
    'Google Agenda e Meet',
    'Também na barra; a reunião do Meet abre numa janela própria, do tamanho da chamada.',
  );
  for (const servico of SERVICOS_SO_APONTADOS) {
    await cena.apontar(moldura, botaoDoServico(servico));
    await pausa(LEITURA_CURTA_MS);
  }
}

async function mostrarAvisos(cena) {
  const { painel, moldura, legenda, pausa } = cena;
  await cena.apontar(moldura, botaoDoServico('whatsapp'));
  await legenda(
    painel,
    'Avisos de mensagem nova',
    'Contagem no botão, som e aviso do Windows: WhatsApp, Gmail e Chat.',
  );
  await pausa(LEITURA_MS);
}

export async function roteiro(cena) {
  const { painel, legenda, pausa } = cena;

  await mostrarContatos(cena);
  await conversarNoWhatsapp(cena);
  await mostrarServicosDoGoogle(cena);
  await mostrarAvisos(cena);
  await legenda(painel, null);
  await pausa(LEITURA_CURTA_MS);
}

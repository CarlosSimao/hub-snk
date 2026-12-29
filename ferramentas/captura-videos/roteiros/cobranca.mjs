/**
 * Vídeo da aba "Cobrança" do site (`site/videos/cobranca.mp4`).
 *
 * O HUB SNK roda sobre os dados fictícios da captura da wiki. `semear` grava no sino dois
 * alertas da agenda no formato do verificador (`src/notificacoes/verificadorDaAgendaDoDia.ts`):
 * um de hoje e um de dias atrás, já com o e-mail pausado à espera da decisão. A agenda do
 * Resumo vem das rotas da página Agenda de Recursos (`captura-wiki/roteiros/agenda-de-recursos.mjs`),
 * e o gestor do solicitante da DS, de uma rota com os contatos fictícios.
 *
 * Nenhum e-mail sai: a cobrança por e-mail vai só até o formulário preenchido e é cancelada,
 * e o envio fica bloqueado por rota durante a gravação inteira. A configuração do alerta é
 * mostrada e cancelada, e a decisão "com o gestor em cópia" é respondida por rota, sem gravar.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { id } from '../../captura-wiki/preparar-dados.mjs';
import {
  DIA_DE_HOJE,
  dia,
  simularAgenda,
} from '../../captura-wiki/roteiros/agenda-de-recursos.mjs';

export const titulo = 'Cobrança';
export const texto = 'Evento sem tarefa no Experience não passa batido.';
export const topicos = [
  'Alerta da agenda sem tarefa nem OS',
  'Cobrar a tarefa por e-mail',
  'Envolver a gerência no atraso',
  'O gestor só vai em cópia com a sua confirmação',
];

const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5500;
const MINUTO_MS = 60_000;
const DIAS_DE_ATRASO = 3;
const DIAS_UTEIS_RETROATIVOS = '5';
const DIAS_PARA_GERENCIA = '2';
const OBSERVACAO = 'Preciso da tarefa aberta para lançar a OS de hoje.';

/** Eventos de `agenda-de-recursos.mjs`: o de hoje é o do Alfa; o atrasado cita a DS 4102. */
const EVENTO_DE_HOJE = { nuevento: 9002, nomeparc: 'INDUSTRIA ALFA DE EMBALAGENS S.A.' };
const EVENTO_ATRASADO = {
  nuevento: 9010,
  nomeparc: 'FAZENDA BOA VISTA AGROPECUARIA LTDA',
  codigoDaDs: 4102,
};
const TITULO_DE_HOJE = 'Agenda sem tarefa no Experience';
const TITULO_DO_ATRASADO = 'Tarefa não lançada no Experience';

/** Contatos de `preparar-dados.mjs`: a Marina responde ao Paulo, o gerente. */
const MARINA = {
  id: id('ct-marina'),
  nome: 'Marina Duarte',
  email: 'marina.duarte@boavista.example',
};
const PAULO = {
  id: id('ct-paulo'),
  nome: 'Paulo Henrique Lima',
  email: 'paulo.lima@boavista.example',
};

/** `YYYY-MM-DD` local de `dias` atrás. */
function diaAtras(dias) {
  const data = new Date();
  data.setDate(data.getDate() - dias);
  const doisDigitos = (numero) => String(numero).padStart(2, '0');
  return `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`;
}

const emBr = (diaIso) => diaIso.split('-').reverse().join('/');
const instanteAtras = (minutos) => new Date(Date.now() - minutos * MINUTO_MS).toISOString();

function alertaDaAgenda(dados) {
  return {
    id: id(dados.chave),
    origem: 'agenda',
    tag: 'OS',
    lida: false,
    erroDoEmail: '',
    ...dados,
  };
}

/** Os dois alertas, com a mensagem montada como o verificador monta. */
function alertas() {
  const hoje = dia(DIA_DE_HOJE);
  const atrasado = diaAtras(DIAS_DE_ATRASO);
  return [
    alertaDaAgenda({
      chave: `agenda:${hoje}:${EVENTO_DE_HOJE.nuevento}#${hoje}`,
      titulo: TITULO_DE_HOJE,
      mensagem: `${EVENTO_DE_HOJE.nomeparc} (hoje, 13:00–18:00): nenhuma tarefa nem OS no dia.`,
      criadaEm: instanteAtras(40),
      contatoIdsEmCopia: [id('ct-renata')],
    }),
    alertaDaAgenda({
      chave: `agenda:${atrasado}:${EVENTO_ATRASADO.nuevento}#${hoje}`,
      titulo: TITULO_DO_ATRASADO,
      mensagem:
        `${EVENTO_ATRASADO.nomeparc} (${emBr(atrasado)}, 08:00–12:00): nenhuma tarefa nem OS ` +
        `no dia, há ${DIAS_DE_ATRASO} dias. E-mail pausado após ${DIAS_PARA_GERENCIA} dias ` +
        'úteis: decida a cobrança.',
      criadaEm: instanteAtras(120),
      contatoIdsEmCopia: [MARINA.id],
      cobranca: {
        identificacao: String(EVENTO_ATRASADO.nuevento),
        dia: atrasado,
        codigoDaDs: EVENTO_ATRASADO.codigoDaDs,
      },
    }),
  ];
}

export function semear(pastaDeDados) {
  writeFileSync(
    join(pastaDeDados, 'notificacoes.json'),
    JSON.stringify({ versaoDoEsquema: 1, notificacoes: { lista: alertas(), chavesEmitidas: {} } }),
  );
}

/** Nada sai da máquina: o envio da cobrança é bloqueado e a decisão não é gravada. */
async function simularCobranca(painel) {
  await painel.route(/\/api\/notificacoes\/[^/]+\/cobranca$/, (rota) => rota.abort());
  await painel.route(/\/api\/agenda\/solicitacoes\/\d+\/gestor$/, (rota) =>
    rota.fulfill({
      json: {
        codigoDaDs: EVENTO_ATRASADO.codigoDaDs,
        solicitante: MARINA,
        gestor: PAULO,
        motivo: '',
      },
    }),
  );
  await painel.route(
    (url) => url.pathname === '/api/agenda/cobranca',
    (rota) => (rota.request().method() === 'PUT' ? rota.fulfill({ status: 204 }) : rota.fallback()),
  );
}

export async function preparar({ painel, pausa }) {
  await simularAgenda(painel, { importadoEm: Date.now() - 20 * MINUTO_MS });
  // Sem sessão do Experience, o Resumo atrás do sino abriria com o erro das OS.
  await painel.route(/\/api\/os\/consultar$/, (rota) => rota.fulfill({ json: { itens: [] } }));
  await simularCobranca(painel);
  await painel.reload();
  await painel.waitForSelector('#indicador-git-global:not([hidden])');
  await painel.click('#btn-visualizacao-resumo');
  await painel.locator('#mount-resumo .selo-situacao.erro').first().waitFor();
  await painel.waitForSelector('#contador-notificacoes:not([hidden])');
  await painel.mouse.move(0, 0);
  await pausa(1000);
}

/** O rótulo da caixa de marcar: a caixa em si é pequena demais para o cursor. */
const rotuloDa = (painel, caixa) => painel.locator('label', { has: painel.locator(caixa) });

/** Apaga o número do campo e digita o novo, com o cursor. */
async function trocarNumero(cena, seletor, valor) {
  await cena.painel.fill(seletor, '');
  await cena.digitar(cena.painel, seletor, valor);
}

async function mostrarConfiguracao(cena) {
  const { painel, legenda, pausa } = cena;
  const lado = { lado: 'direita' };

  await cena.clicar(painel, '#btn-configuracao', { pausaDepois: 800 });
  await painel.waitForSelector('#modal-configuracao[open]');
  await cena.clicar(painel, '#aba-configuracao-avisos');
  await legenda(
    painel,
    'Alerta da agenda',
    'Evento de cliente sem tarefa nem OS no Experience vira notificação e e-mail.',
    lado,
  );
  await cena.clicar(painel, rotuloDa(painel, '#campo-alerta-agenda-ativo'));
  await cena.clicar(painel, rotuloDa(painel, '#campo-alerta-agenda-email'));
  await trocarNumero(cena, '#campo-alerta-agenda-retroativos', DIAS_UTEIS_RETROATIVOS);
  await pausa(LEITURA_CURTA_MS);
  await painel.waitForSelector('#campo-alerta-agenda-gerencia:not([disabled])');
  await trocarNumero(cena, '#campo-alerta-agenda-gerencia', DIAS_PARA_GERENCIA);
  await legenda(
    painel,
    'Envolver a gerência',
    'No dia útil escolhido, o e-mail do evento para e o HUB pede a sua decisão.',
    lado,
  );
  await pausa(LEITURA_LONGA_MS);
  await cena.clicar(painel, '#btn-cancelar-configuracao');
  await legenda(painel, null);
}

const cartaoDaNotificacao = (painel, tituloDoAlerta) =>
  painel.locator('.notificacao-com-acao', { hasText: tituloDoAlerta }).first();

/** O clique num modal ou no seletor, fora do painel de notificações, o fecha: reabre. */
async function abrirSino(cena) {
  if (await cena.painel.locator('#painel-notificacoes').isVisible()) return;
  await cena.clicar(cena.painel, '#btn-notificacoes', { pausaDepois: 800 });
}

async function cobrarPorEmail(cena) {
  const { painel, legenda, pausa } = cena;
  const envelope = cartaoDaNotificacao(painel, TITULO_DE_HOJE).locator(
    '[aria-label="Cobrar por e-mail"]',
  );

  await abrirSino(cena);
  await cena.apontar(painel, cartaoDaNotificacao(painel, TITULO_DE_HOJE));
  await legenda(
    painel,
    'Agenda sem tarefa no Experience',
    'O alerta chega ao sino com o parceiro e o horário do evento.',
  );
  await pausa(LEITURA_MS);
  cena.poster();
  await legenda(
    painel,
    'Cobrar a tarefa por e-mail',
    'O envelope manda o alerta por e-mail, pedindo a abertura da tarefa.',
  );
  await cena.clicar(painel, envelope, { pausaDepois: 800 });
  await painel.waitForSelector('#modal-cobranca-agenda[open]');
  await legenda(
    painel,
    'Contatos em cópia',
    'Já vêm os do alerta. Quem responder fala com você, pelo bloco Cobrado por.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, '#linha-contatos-cobranca-agenda');
  await pausa(LEITURA_CURTA_MS);
  await cena.digitar(painel, '#campo-observacao-cobranca-agenda', OBSERVACAO);
  await cena.apontar(painel, '#btn-enviar-cobranca-agenda');
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#btn-cancelar-cobranca-agenda');
  await legenda(painel, null);
}

async function decidirComAGerencia(cena) {
  const { painel, legenda, pausa } = cena;
  const atrasado = cartaoDaNotificacao(painel, TITULO_DO_ATRASADO);

  await abrirSino(cena);
  await cena.apontar(painel, atrasado);
  await legenda(
    painel,
    'Atraso que pede a gerência',
    'Passado o dia útil escolhido, o e-mail para e a notificação pede a decisão.',
  );
  await pausa(LEITURA_LONGA_MS);
  await cena.clicar(painel, atrasado.getByRole('button', { name: 'Decidir cobrança' }), {
    pausaDepois: 800,
  });
  const comGestor = painel
    .locator('.painel-cobranca .painel-vinculo-opcao')
    .filter({ hasText: 'E-mail com o gestor em cópia' });
  await comGestor.waitFor();
  await legenda(
    painel,
    'Decidir a cobrança',
    'Só no HUB, e-mail sem o gestor ou com o gestor do solicitante em cópia.',
  );
  await cena.apontar(painel, comGestor);
  await pausa(LEITURA_MS);
  await cena.clicar(painel, comGestor, { pausaDepois: 800 });
  await painel.waitForSelector('#modal-cobranca-gestor[open]');
  await legenda(
    painel,
    'O gestor só com a sua confirmação',
    'O HUB mostra o solicitante da DS e o gestor dele antes de valer.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, '#texto-cobranca-gestor');
  await pausa(LEITURA_LONGA_MS);
  await cena.clicar(painel, '#modal-cobranca-gestor button[value="confirmar"]');
  await legenda(
    painel,
    'Também na Agenda',
    'O sino riscado ao lado do parceiro, no card do evento, decide a cobrança dele.',
  );
  await pausa(LEITURA_MS);
}

export async function roteiro(cena) {
  await mostrarConfiguracao(cena);
  await cobrarPorEmail(cena);
  await decidirComAGerencia(cena);
}

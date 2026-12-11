/**
 * Vídeo da aba "Seu dia" do site (`site/videos/seu-dia.mp4`), no modo Terceiro: quem não é
 * da Sankhya não tem Agenda nem OS, e o sino não traz aviso de login do SankhyaOm nem do
 * Experience.
 *
 * Lembretes e notificações são os da página Lembretes e notificações da wiki
 * (`captura-wiki/roteiros/lembretes-e-notificacoes.mjs`): o lembrete atrasado dispara ao
 * abrir, e o SMTP fica vazio, então nenhum e-mail sai. `semear` liga o Terceiro no
 * `configuracao.json` da pasta de dados fictícia, e a versão nova do Resumo vem da rota da
 * página Resumo do dia (`captura-wiki/roteiros/resumo-do-dia.mjs`). O lembrete novo vai só
 * até o formulário preenchido e é cancelado.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { semear as semearLembretes } from '../../captura-wiki/roteiros/lembretes-e-notificacoes.mjs';
import { proximaVersao } from '../../captura-wiki/roteiros/resumo-do-dia.mjs';

export const titulo = 'Seu dia';
export const texto = 'O que pede atenção hoje, num lugar só.';
export const topicos = [
  'Resumo do dia',
  'Lembretes de uma vez ou recorrentes',
  'Notificações no sino',
];

const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5000;
/**
 * O fluxo do sino termina logo, e o `EventSource` reconecta neste intervalo: a cada
 * conexão o painel relê a lista pela rota filtrada, em vez de receber a notificação crua.
 */
const RECONEXAO_DO_SINO_MS = 15_000;
const LEMBRETE_DISPARADO = 'Emitir a NF de serviço';
const LEMBRETE_NOVO = 'Apontar as horas';
const MODELO_DIAS_UTEIS = '0 9 * * 1-5';

export function semear(pastaDeDados) {
  semearLembretes(pastaDeDados);
  const arquivo = join(pastaDeDados, 'configuracao.json');
  const dados = JSON.parse(readFileSync(arquivo, 'utf8'));
  dados.configuracao.terceiro = true;
  writeFileSync(arquivo, JSON.stringify(dados, null, 2));
}

/**
 * Só as notificações de lembrete chegam ao sino. Os alertas da agenda não valem no
 * Terceiro, e os avisos do sistema incluem os de login e sessão do SankhyaOm e do
 * Experience, que não existem para quem não é da Sankhya.
 */
async function deixarSoOsLembretesNoSino(painel) {
  await painel.route(/\/api\/notificacoes(\/lidas)?$/, async (rota) => {
    if (rota.request().method() === 'DELETE') return rota.fallback();
    const resposta = await rota.fetch();
    const notificacoes = (await resposta.json()).notificacoes.filter(
      (notificacao) => notificacao.origem === 'lembrete',
    );
    const naoLidas = notificacoes.filter((notificacao) => !notificacao.lida).length;
    return rota.fulfill({ response: resposta, json: { notificacoes, naoLidas } });
  });
  await painel.route(/\/api\/notificacoes\/fluxo$/, (rota) =>
    rota.fulfill({
      headers: { 'content-type': 'text/event-stream' },
      body: `retry: ${RECONEXAO_DO_SINO_MS}\n\n`,
    }),
  );
}

async function anunciarVersaoNova(painel) {
  const versao = proximaVersao();
  await painel.route(/\/api\/sistema\/atualizacao$/, (rota) =>
    rota.fulfill({
      json: {
        versaoInstalada: '',
        ultimaVersao: versao,
        atualizacaoDisponivel: true,
        url: `https://github.com/CarlosSimao/hub-snk/releases/tag/v${versao}`,
      },
    }),
  );
}

const secaoDoResumo = (painel, tituloDaSecao) =>
  painel.locator('#mount-resumo .secao-recursos', {
    has: painel.locator('h3', { hasText: tituloDaSecao }),
  });

export async function preparar({ painel, pausa }) {
  await deixarSoOsLembretesNoSino(painel);
  await anunciarVersaoNova(painel);
  await painel.reload();
  await painel.waitForSelector('#indicador-git-global:not([hidden])');
  await painel.click('#btn-visualizacao-resumo');
  await secaoDoResumo(painel, 'Lembretes de hoje').locator('.linha-recurso').first().waitFor();
  await secaoDoResumo(painel, 'Repositórios com pendência')
    .locator('.linha-recurso')
    .first()
    .waitFor();
  await secaoDoResumo(painel, 'HUB SNK').waitFor();
  await painel.waitForSelector('#contador-notificacoes:not([hidden])');
  await painel.mouse.move(0, 0);
  await pausa(1000);
}

async function mostrarResumo(cena) {
  const { painel, legenda, pausa } = cena;

  await legenda(
    painel,
    'Resumo do dia',
    'Sem login no Sankhya, o Resumo fica com o que é seu: lembretes, Git e o HUB.',
  );
  await cena.apontar(painel, secaoDoResumo(painel, 'Lembretes de hoje'));
  await pausa(LEITURA_MS);
  cena.poster();
  await cena.apontar(painel, secaoDoResumo(painel, 'Repositórios com pendência'));
  await legenda(
    painel,
    'Repositórios com pendência',
    'O que o diagnóstico do Git achou, os mais graves primeiro.',
  );
  await pausa(LEITURA_MS);
  await cena.apontar(painel, secaoDoResumo(painel, 'HUB SNK'));
  await legenda(
    painel,
    'Versão nova',
    'No aplicativo, ela é baixada sozinha e instalada ao reiniciar.',
  );
  await pausa(LEITURA_CURTA_MS);
}

async function criarLembreteRecorrente(cena) {
  const { painel, legenda, pausa } = cena;

  await cena.clicar(painel, '#btn-visualizacao-lembretes', { pausaDepois: 800 });
  await painel.locator('#mount-lembretes .linha-recurso').first().waitFor();
  await legenda(
    painel,
    'Lembretes',
    'De uma vez ou recorrentes, ligados ao cliente e ao projeto, com e-mail se quiser.',
  );
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#mount-lembretes [aria-label="Novo lembrete"]', { pausaDepois: 800 });
  await painel.waitForSelector('#modal-lembrete[open]');
  await cena.digitar(painel, '#campo-resumo-lembrete', LEMBRETE_NOVO);
  await cena.clicar(
    painel,
    painel.locator('label', {
      has: painel.locator('input[name="tipo-lembrete"][value="recorrente"]'),
    }),
  );
  await cena.apontar(painel, '#campo-modelo-recorrencia');
  await painel.selectOption('#campo-modelo-recorrencia', MODELO_DIAS_UTEIS);
  await painel.locator('#previa-cron', { hasText: 'Próximas:' }).waitFor();
  await legenda(
    painel,
    'Lembrete recorrente',
    'Um modelo pronto ou a expressão cron, com a prévia das próximas vezes.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, '#previa-cron');
  await pausa(LEITURA_LONGA_MS);
  await cena.clicar(painel, '#btn-cancelar-lembrete');
  await legenda(painel, null);
}

async function mostrarSino(cena) {
  const { painel, legenda, pausa } = cena;
  const disparado = painel.locator('.item-notificacao', { hasText: LEMBRETE_DISPARADO });

  await cena.clicar(painel, '#btn-notificacoes', { pausaDepois: 800 });
  await disparado.waitFor();
  await legenda(
    painel,
    'Notificações no sino',
    'Cada lembrete que dispara chega aqui e no aviso do Windows.',
  );
  await cena.apontar(painel, disparado);
  await pausa(LEITURA_LONGA_MS);
  await cena.clicar(painel, disparado);
  await legenda(
    painel,
    'Marcar como lida',
    'Um clique na notificação, ou todas de uma vez; Limpar apaga a lista.',
  );
  await cena.apontar(painel, '#btn-marcar-notificacoes-lidas');
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#btn-fechar-notificacoes');
  await legenda(painel, 'Seu dia', 'Lembretes, pendências e avisos, sem depender do Sankhya.');
  await pausa(LEITURA_MS);
}

export async function roteiro(cena) {
  await mostrarResumo(cena);
  await criarLembreteRecorrente(cena);
  await mostrarSino(cena);
}

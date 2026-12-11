/**
 * Atualização automática do aplicativo, pelas releases do GitHub (`electron-updater`).
 *
 * Consulta pouco depois de abrir e a cada 6 h, baixa em segundo plano e oferece
 * "Reiniciar para atualizar" (notificação e menu Ajuda). Quem sai sem reiniciar recebe
 * a versão nova na saída, em silêncio. Nos dois casos uma notificação avisa que a
 * instalação está em andamento. Desligada no menu Ajuda, nada é consultado nem
 * baixado: fica só o aviso de versão nova do Painel, que vem do backend.
 *
 * Só no aplicativo empacotado: em desenvolvimento não há instalador para trocar.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Notification, app, dialog } from 'electron';
import { autoUpdater } from 'electron-updater';
import { ICONE } from './config';
import { logEvento } from './log';
import {
  motivoDaFalhaDaAtualizacao,
  porcentagemInteira,
  type EstadoDaAtualizacao,
} from './situacaoDaAtualizacao';

/** Sem disputar rede e processador com o Painel e o login automático. */
const ESPERA_PARA_A_PRIMEIRA_CONSULTA_MS = 30_000;
const INTERVALO_ENTRE_CONSULTAS_MS = 6 * 60 * 60 * 1000;

/**
 * No Mac o Squirrel confere a assinatura da versão nova contra a da instalada, e sem
 * Developer ID (assinatura ad-hoc) a conferência sempre falha. Lá a atualização é manual,
 * pelo aviso de versão nova do Painel.
 */
export const ATUALIZACAO_AUTOMATICA_SUPORTADA = process.platform !== 'darwin';

let ligada: boolean | null = null;
let versaoPronta: string | null = null;
let temporizadores: NodeJS.Timeout[] = [];
let aoMudar: () => void = () => {};
/** O "Atualizar agora" do Painel pediu antes de a versão terminar de baixar. */
let instalarAoBaixar = false;
/** Referência forte: sem ela o coletor de lixo pode levar a notificação e o clique nela. */
let notificacao: Notification | null = null;
/** O `before-quit` do `main.ts` segura a saída e a repete depois de parar o backend. */
let instalacaoAvisada = false;
/** O que o menu Ajuda mostra: verificando, baixando, pronta ou falhou. */
let estado: EstadoDaAtualizacao = { fase: 'parada' };

function mudarEstado(novo: EstadoDaAtualizacao): void {
  estado = novo;
  aoMudar();
}

export function estadoDaAtualizacao(): EstadoDaAtualizacao {
  return estado;
}

function arquivoDaPreferencia(): string {
  return join(app.getPath('userData'), 'atualizacao.json');
}

function lerPreferencia(): boolean {
  try {
    const dados = JSON.parse(readFileSync(arquivoDaPreferencia(), 'utf8')) as {
      automatica?: unknown;
    };
    return dados.automatica !== false;
  } catch {
    // Primeira execução, ou arquivo corrompido: ligada, que é o padrão.
    return true;
  }
}

function gravarPreferencia(valor: boolean): void {
  try {
    writeFileSync(arquivoDaPreferencia(), JSON.stringify({ automatica: valor }, null, 2), 'utf8');
  } catch (err) {
    // A sessão atual respeita a escolha; a próxima abre com o padrão.
    logEvento('atualizacao-preferencia-nao-gravada', { erro: (err as Error).message });
  }
}

export function atualizacaoAutomaticaLigada(): boolean {
  ligada ??= lerPreferencia();
  return ligada;
}

/** Versão já baixada e pronta para instalar, ou `null`. */
export function versaoProntaParaInstalar(): string | null {
  return atualizacaoAutomaticaLigada() ? versaoPronta : null;
}

function consultar(): void {
  autoUpdater.checkForUpdates().catch((err: Error) => {
    logEvento('atualizacao-consulta-falhou', { erro: err.message });
  });
}

/** O "Tentar atualizar de novo" do menu Ajuda, depois de uma falha. */
export function tentarAtualizarDeNovo(): void {
  logEvento('atualizacao-tentar-de-novo');
  consultar();
}

function iniciarConsultas(): void {
  temporizadores = [
    setTimeout(consultar, ESPERA_PARA_A_PRIMEIRA_CONSULTA_MS),
    setInterval(consultar, INTERVALO_ENTRE_CONSULTAS_MS),
  ];
}

function pararConsultas(): void {
  for (const temporizador of temporizadores) clearTimeout(temporizador);
  temporizadores = [];
}

function avisarVersaoPronta(versao: string): void {
  if (!Notification.isSupported()) return;
  notificacao = new Notification({
    title: `Versão ${versao} pronta`,
    body: 'Clique para reiniciar o HUB SNK e atualizar.',
    icon: ICONE,
  });
  notificacao.on('click', () => reiniciarParaAtualizar());
  notificacao.on('close', () => (notificacao = null));
  notificacao.show();
}

/**
 * O instalador roda em silêncio depois que o HUB fecha, e sem aviso a saída parece
 * travamento: quem reabre no meio atrapalha a troca dos arquivos. A notificação é do
 * sistema, então continua na tela depois que o processo sai.
 */
function avisarInstalacao(reabreSozinho: boolean): void {
  if (instalacaoAvisada || !versaoPronta || !Notification.isSupported()) return;
  instalacaoAvisada = true;
  notificacao = new Notification({
    title: `Atualizando o HUB SNK para a versão ${versaoPronta}`,
    body: reabreSozinho
      ? 'Ele abre sozinho em instantes.'
      : 'Aguarde alguns segundos antes de abrir de novo.',
    icon: ICONE,
  });
  notificacao.show();
}

/**
 * Silencioso e abrindo o programa de novo no fim. O fechamento normal (`before-quit` do
 * `main.ts`) para o backend antes, o que o instalador precisa para trocar os arquivos.
 */
export function reiniciarParaAtualizar(): void {
  if (!versaoProntaParaInstalar()) return;
  instalarAgora();
}

function instalarAgora(): void {
  logEvento('atualizacao-reiniciar', { versao: versaoPronta });
  avisarInstalacao(true);
  autoUpdater.quitAndInstall(true, true);
}

export type SituacaoDoAtualizarAgora = 'reiniciando' | 'baixando' | 'indisponivel';

/**
 * O "Atualizar agora" do Painel. É pedido explícito: vale também com a atualização
 * automática desligada. Versão já baixada reinicia na hora; senão baixa e reinicia ao
 * terminar. No Mac e em desenvolvimento não há instalador para trocar.
 */
export function atualizarAgora(): SituacaoDoAtualizarAgora {
  if (!app.isPackaged || !ATUALIZACAO_AUTOMATICA_SUPORTADA) return 'indisponivel';
  logEvento('atualizacao-agora-pedida', { versaoPronta });
  if (versaoPronta) {
    // Depois da resposta à ponte: a saída derruba o servidor que a responderia.
    setImmediate(instalarAgora);
    return 'reiniciando';
  }
  instalarAoBaixar = true;
  consultar();
  return 'baixando';
}

/**
 * O "Procurar atualizações" do menu Ajuda. Pedido explícito: vale também com a atualização
 * automática desligada. Responde com uma janela em todos os desfechos, porque quem clica
 * espera ver o resultado. A versão nova baixa em segundo plano e o aviso "pronta" é o de sempre.
 */
export async function procurarAtualizacoes(): Promise<void> {
  if (!app.isPackaged || !ATUALIZACAO_AUTOMATICA_SUPORTADA) {
    await dialog.showMessageBox({
      type: 'info',
      title: 'Procurar atualizações',
      message: 'A atualização pelo menu não está disponível nesta instalação.',
      detail: 'No Mac, atualize pelo aviso de versão nova do Painel.',
    });
    return;
  }
  logEvento('atualizacao-procura-pedida', { versaoPronta });
  if (versaoPronta) {
    const { response } = await dialog.showMessageBox({
      type: 'info',
      title: 'Procurar atualizações',
      message: `A versão ${versaoPronta} já foi baixada.`,
      buttons: ['Reiniciar agora', 'Depois'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) instalarAgora();
    return;
  }
  try {
    const resultado = await autoUpdater.checkForUpdates();
    const novaVersao = resultado?.isUpdateAvailable ? resultado.updateInfo.version : null;
    await dialog.showMessageBox({
      type: 'info',
      title: 'Procurar atualizações',
      message: novaVersao
        ? `Versão ${novaVersao} encontrada.`
        : `Você já está na versão mais recente (${app.getVersion()}).`,
      detail: novaVersao
        ? 'Ela está sendo baixada em segundo plano. Você será avisado quando estiver pronta.'
        : undefined,
    });
  } catch (err) {
    logEvento('atualizacao-consulta-falhou', { erro: (err as Error).message });
    await dialog.showMessageBox({
      type: 'error',
      title: 'Procurar atualizações',
      message: 'Não foi possível consultar as atualizações.',
      detail: (err as Error).message,
    });
  }
}

/**
 * Estado do menu a cada passo. Com uma versão já baixada, a consulta seguinte (a cada 6 h) não
 * apaga o "pronta": quem manda no menu é a versão que já pode ser instalada.
 */
function registrarEventos(): void {
  autoUpdater.on('checking-for-update', () => {
    if (!versaoPronta) mudarEstado({ fase: 'verificando' });
  });
  autoUpdater.on('update-available', ({ version }) => {
    logEvento('atualizacao-disponivel', { versao: version });
    if (!versaoPronta) mudarEstado({ fase: 'baixando', versao: version, porcentagem: 0 });
  });
  autoUpdater.on('download-progress', ({ percent }) => {
    if (estado.fase !== 'baixando') return;
    const porcentagem = porcentagemInteira(percent);
    // O evento chega várias vezes por segundo: o menu só é refeito quando o número muda.
    if (porcentagem !== estado.porcentagem) mudarEstado({ ...estado, porcentagem });
  });
  autoUpdater.on('update-not-available', () => {
    instalarAoBaixar = false;
    if (!versaoPronta) mudarEstado({ fase: 'parada' });
  });
  autoUpdater.on('update-downloaded', ({ version }) => {
    logEvento('atualizacao-baixada', { versao: version });
    versaoPronta = version;
    mudarEstado({ fase: 'pronta', versao: version });
    if (instalarAoBaixar) {
      instalarAgora();
      return;
    }
    avisarVersaoPronta(version);
  });
  autoUpdater.on('error', (err) => {
    instalarAoBaixar = false;
    logEvento('atualizacao-falhou', { erro: err.message });
    if (!versaoPronta)
      mudarEstado({ fase: 'falhou', motivo: motivoDaFalhaDaAtualizacao(err.message) });
  });
  // Saída comum com versão baixada: o `electron-updater` instala na saída, sem reabrir.
  app.on('before-quit', () => {
    if (autoUpdater.autoInstallOnAppQuit) avisarInstalacao(false);
  });
}

/** @param quandoMudar Chamado quando uma versão fica pronta: o menu passa a oferecê-la. */
export function iniciarAtualizacaoAutomatica(quandoMudar: () => void): void {
  if (!app.isPackaged || !ATUALIZACAO_AUTOMATICA_SUPORTADA) return;
  aoMudar = quandoMudar;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = atualizacaoAutomaticaLigada();
  registrarEventos();
  if (atualizacaoAutomaticaLigada()) iniciarConsultas();
}

/**
 * Desligar também cancela a instalação na saída de uma versão já baixada: quem
 * desligou não quer ser atualizado.
 */
export function alternarAtualizacaoAutomatica(): void {
  ligada = !atualizacaoAutomaticaLigada();
  gravarPreferencia(ligada);
  logEvento(ligada ? 'atualizacao-ligada' : 'atualizacao-desligada');
  if (!app.isPackaged) return;
  autoUpdater.autoInstallOnAppQuit = ligada;
  if (ligada) {
    iniciarConsultas();
  } else {
    pararConsultas();
  }
  aoMudar();
}

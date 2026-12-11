/**
 * Tema (claro ou escuro) das telas do shell — barra de guias, menu, camada, barra de busca e
 * página de falha —, o mesmo que o Painel está usando. Quem lê o tema do Painel é o
 * `TabManager`; aqui ele é guardado, gravado (para a barra já abrir no tema certo, antes de o
 * Painel carregar) e entregue às telas locais.
 *
 * Só as páginas locais (`file:`) recebem a troca: o tema não muda o que as páginas de fora
 * enxergam do sistema (`prefers-color-scheme`), como mudaria o `nativeTheme`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, webContents } from 'electron';
import { logEvento } from '../log';

export type Tema = 'dark' | 'light';

/** O padrão do Painel, que não tem `data-theme` até alguém escolher o claro. */
const TEMA_PADRAO: Tema = 'dark';

export const CANAL_DA_TROCA_DE_TEMA = 'tema:mudou';

let atual: Tema | null = null;

function arquivoDoTema(): string {
  return join(app.getPath('userData'), 'tema.json');
}

function lerTemaGravado(): Tema {
  try {
    const { tema } = JSON.parse(readFileSync(arquivoDoTema(), 'utf8')) as { tema?: unknown };
    return tema === 'light' ? 'light' : TEMA_PADRAO;
  } catch {
    // Primeira execução, ou arquivo corrompido: o padrão do Painel.
    return TEMA_PADRAO;
  }
}

export function temaDasTelas(): Tema {
  atual ??= lerTemaGravado();
  return atual;
}

export function definirTemaDasTelas(tema: Tema): void {
  if (tema === temaDasTelas()) return;
  atual = tema;
  try {
    writeFileSync(arquivoDoTema(), JSON.stringify({ tema }), 'utf8');
  } catch (erro) {
    // A sessão atual segue o tema; a próxima abre no padrão até o Painel carregar.
    logEvento('tema-nao-gravado', { erro: String(erro) });
  }
  for (const conteudo of webContents.getAllWebContents()) {
    if (conteudo.getURL().startsWith('file:')) conteudo.send(CANAL_DA_TROCA_DE_TEMA, tema);
  }
  logEvento('tema-das-telas', { tema });
}

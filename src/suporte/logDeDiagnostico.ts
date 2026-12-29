import { open, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { mascararTexto } from './mascaramento.ts';

const ARQUIVOS_DE_LOG = ['desktop.log', 'backend.log'] as const;
/** O shell gira cada log em até três anteriores (`.1` a `.3`) na abertura do aplicativo. */
const ARQUIVOS_GIRADOS = 3;
/**
 * Teto de texto por log (desktop e backend), ~1,5 MB compactado cada. Cobre os quatro
 * arquivos de 5 MB de cada log; passou disso, o mais antigo é cortado do início.
 */
export const BYTES_POR_LOG = 20 * 1024 * 1024;

/**
 * Lê o final de um arquivo. Ausente ou ilegível devolve vazio: o relato segue sem
 * aquele trecho em vez de falhar por causa do log.
 */
export async function lerFinalDoArquivo(caminho: string, bytes: number): Promise<string> {
  try {
    const { size } = await stat(caminho);
    const inicio = Math.max(0, size - bytes);
    const arquivo = await open(caminho, 'r');
    try {
      const buffer = Buffer.alloc(size - inicio);
      await arquivo.read(buffer, 0, buffer.length, inicio);
      const texto = buffer.toString('utf8');
      // O corte cai no meio de uma linha; a primeira, incompleta, é descartada.
      return inicio > 0 ? texto.slice(texto.indexOf('\n') + 1) : texto;
    } finally {
      await arquivo.close();
    }
  } catch {
    return '';
  }
}

/**
 * Os arquivos de um log, do mais novo (o atual) ao mais antigo, até `bytesPorLog`. Devolve
 * em ordem cronológica, cada um com o nome no cabeçalho.
 */
async function lerArquivosDoLog(
  pastaDeLog: string,
  nome: string,
  bytesPorLog: number,
): Promise<string[]> {
  const nomes = [nome, ...Array.from({ length: ARQUIVOS_GIRADOS }, (_, i) => `${nome}.${i + 1}`)];
  const trechos: string[] = [];
  let restante = bytesPorLog;
  for (const arquivo of nomes) {
    if (restante <= 0) break;
    const conteudo = await lerFinalDoArquivo(join(pastaDeLog, arquivo), restante);
    restante -= Buffer.byteLength(conteudo);
    if (!conteudo.trim()) continue;
    trechos.unshift(`===== ${arquivo} =====\n${mascararTexto(conteudo).trimEnd()}`);
  }
  return trechos;
}

/**
 * Monta o texto de log que acompanha um relato: os arquivos do `desktop.log` e do
 * `backend.log`, inclusive os girados — onde fica o que veio antes de reiniciar o aplicativo
 * ou o computador —, já mascarados, com um cabeçalho dizendo de qual arquivo veio cada trecho.
 *
 * É este texto, exatamente, que a tela mostra em "ver o que será enviado".
 */
export async function montarLogDeDiagnostico(
  pastaDeLog: string,
  bytesPorLog = BYTES_POR_LOG,
): Promise<string> {
  const trechos: string[] = [];
  for (const nome of ARQUIVOS_DE_LOG) {
    trechos.push(...(await lerArquivosDoLog(pastaDeLog, nome, bytesPorLog)));
  }
  return trechos.join('\n\n');
}

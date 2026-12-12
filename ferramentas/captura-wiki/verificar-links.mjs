/**
 * Confere os links internos da wiki (`site/wiki`): página que não existe, âncora que a
 * página não tem e print ou arquivo que não foi gerado. Vale também para os links `../`,
 * que saem da wiki para a página inicial (`../#baixar`) e para os arquivos do site. Sai
 * com código 1 se achar algum.
 *
 *   node verificar-links.mjs
 *
 * Links para outros sites (`http`, `mailto`) não são conferidos.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PASTA_DA_WIKI = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'site', 'wiki');
// As abas da página inicial têm `id="aba-<slug>"`, e o endereço delas é `#<slug>`.
const PREFIXO_DA_ABA = 'aba-';

const idsPorArquivo = new Map();
function idsDe(arquivo) {
  if (!idsPorArquivo.has(arquivo)) {
    const ids = [...readFileSync(arquivo, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    const slugsDasAbas = ids
      .filter((id) => id.startsWith(PREFIXO_DA_ABA))
      .map((id) => id.slice(PREFIXO_DA_ABA.length));
    idsPorArquivo.set(arquivo, new Set([...ids, ...slugsDasAbas]));
  }
  return idsPorArquivo.get(arquivo);
}

function ehDeOutroSite(endereco) {
  return /^(https?:|mailto:|data:)/.test(endereco);
}

/** Caminho do arquivo que o endereço abre, a partir da página; pasta abre o `index.html`. */
function arquivoDe(pagina, caminho) {
  const destino = resolve(PASTA_DA_WIKI, caminho || pagina);
  const ehPasta = caminho.endsWith('/') || (existsSync(destino) && statSync(destino).isDirectory());
  return ehPasta ? join(destino, 'index.html') : destino;
}

function problemaDo(pagina, endereco) {
  const [caminho, ancora] = endereco.split('#');
  const arquivo = arquivoDe(pagina, caminho);
  if (!existsSync(arquivo)) return `${pagina}: arquivo inexistente ${endereco}`;
  if (ancora && arquivo.endsWith('.html') && !idsDe(arquivo).has(ancora))
    return `${pagina}: âncora inexistente ${endereco}`;
  return null;
}

const paginas = readdirSync(PASTA_DA_WIKI).filter((arquivo) => arquivo.endsWith('.html'));
const problemas = [];
for (const pagina of paginas) {
  const html = readFileSync(join(PASTA_DA_WIKI, pagina), 'utf8');
  for (const [, endereco] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    if (ehDeOutroSite(endereco)) continue;
    const problema = problemaDo(pagina, endereco);
    if (problema) problemas.push(problema);
  }
}

for (const problema of problemas) console.log(problema);
console.log(`${problemas.length} problema(s) em ${paginas.length} página(s).`);
process.exitCode = problemas.length ? 1 : 0;

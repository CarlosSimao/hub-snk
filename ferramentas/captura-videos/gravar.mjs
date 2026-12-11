/**
 * Grava os vídeos das abas do site (`site/videos/<slug>.mp4` e o pôster `<slug>.jpg`)
 * rodando o HUB SNK desktop de verdade, do mesmo jeito que a captura da wiki
 * (`ferramentas/captura-wiki`): mesmo aplicativo isolado, mesmos dados fictícios.
 *
 *   node gravar.mjs <slug...>
 *   node gravar.mjs --so-compor <slug...>   (refaz só o ffmpeg da última gravação)
 *
 * Cada slug é um roteiro em `roteiros/<slug>.mjs`, que exporta:
 *   - `titulo`, `texto` e `topicos` do cartão de abertura;
 *   - `semear(pastaDeDados)`, opcional, como na wiki;
 *   - `preparar(cena)`, opcional: o que roda antes de a gravação valer (login, carga);
 *   - `roteiro(cena)`, que atua na tela com o cursor e as legendas de `cena.mjs`.
 *
 * Como funciona: o Playwright grava cada página do aplicativo (`recordVideo`), enquanto
 * uma amostragem no processo principal anota quais guias estão visíveis e onde. O
 * `compor.mjs` junta tudo com o ffmpeg num quadro 1920x1080 (janela de 1280x720 com
 * escala 1,5), põe os cartões e codifica o mp4. As telas do SankhyaOm e do Experience
 * saem borradas pelo `borrao.mjs`, aplicado na própria página.
 *
 * A janela fica fora da tela (não atrapalha quem usa a máquina) e o Chromium continua
 * desenhando: a detecção de janela encoberta fica desligada. A pasta de trabalho fica no
 * temporário; a folha de contato de cada vídeo vai para `PASTA_DAS_FOLHAS` (fora do repo),
 * para conferir o borrão.
 *
 * Pré-requisitos: os mesmos da captura da wiki (docs/wiki.md), mais o ffmpeg no PATH e o
 * ffmpeg do Playwright (`npx playwright-core install ffmpeg` em ferramentas/captura-wiki).
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { borrarTerceiros } from './borrao.mjs';
import { criarCena } from './cena.mjs';
import {
  comporGravacao,
  extrairPoster,
  folhaDeContato,
  montarVideoFinal,
  duracao,
} from './compor.mjs';

// Instância própria da captura (portas e pastas), para não brigar com a captura da wiki.
process.env['CAPTURA_INSTANCIA'] ??= '5';
const { abrirAplicativo } = await import('../captura-wiki/capturar.mjs');

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ_DO_REPOSITORIO = resolve(AQUI, '..', '..');
const PASTA_DOS_VIDEOS = join(RAIZ_DO_REPOSITORIO, 'site', 'videos');
const PASTA_DAS_FOLHAS =
  process.env['VIDEOS_PASTA_DAS_FOLHAS'] ?? 'C:\\Workspace\\hub-snk-selecao\\videos-piloto';
const PASTA_DE_TRABALHO = join(tmpdir(), `hub-snk-videos-${process.env['CAPTURA_INSTANCIA']}`);
/** A pasta de `abrirAplicativo` (`capturar.mjs`): dados, perfil e IPC do aplicativo gravado. */
const PASTA_DA_CAPTURA = join(tmpdir(), `hub-snk-captura-${process.env['CAPTURA_INSTANCIA']}`);
const ICONE = join(RAIZ_DO_REPOSITORIO, 'desktop', 'assets', 'hub-snk.png');

const LARGURA_DA_JANELA = 1280;
const ALTURA_DA_JANELA = 720;
const ARGUMENTOS_DO_ELECTRON = [
  `--force-device-scale-factor=1.5`,
  // Fora da tela a janela conta como encoberta, e o Chromium pararia de desenhar.
  '--disable-features=CalculateNativeWinOcclusion',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
];
const POSICAO_FORA_DA_TELA = { x: -4000, y: 100 };
const AMOSTRAGEM_DAS_GUIAS_MS = 40;
const ESPERA_DA_MARCA_MS = 1500;
const CARTAO_S = 4;
const TRANSICAO_S = 0.8;
const TAMANHO_MAXIMO_BYTES = 8 * 1024 * 1024;
const ARQUIVO_DA_GRAVACAO = 'gravacao.json';
const RODAPE_DO_ENCERRAMENTO = 'carlossimao.github.io/hub-snk';

/** Anota, no processo principal, cada mudança nas guias visíveis da janela. */
async function iniciarLinhaDoTempo(aplicativo, intervaloMs) {
  await aplicativo.evaluate(({ BrowserWindow }, intervalo) => {
    const janela = BrowserWindow.getAllWindows().find((j) => j.isVisible());
    const linha = [];
    let anterior = '';
    const amostrar = () => {
      const guias = janela.contentView.children
        .filter((guia) => guia.getVisible() && guia.getBounds().width > 0)
        .map((guia) => {
          const { x, y, width, height } = guia.getBounds();
          return { id: guia.webContents.id, x, y, largura: width, altura: height };
        });
      const assinatura = JSON.stringify(guias);
      if (assinatura === anterior) return;
      anterior = assinatura;
      linha.push({ em: Date.now(), guias });
    };
    amostrar();
    globalThis.__linhaDoTempoDaGravacao = { linha, relogio: setInterval(amostrar, intervalo) };
  }, intervaloMs);
}

async function encerrarLinhaDoTempo(aplicativo) {
  return aplicativo.evaluate(() => {
    const { linha, relogio } = globalThis.__linhaDoTempoDaGravacao;
    clearInterval(relogio);
    return linha;
  });
}

/**
 * Liga cada página do Playwright ao `webContents` dela: uma marca na página, procurada pelo
 * processo principal. Devolve o id e o canto da guia na janela.
 */
function criarLocalizador(aplicativo) {
  const conhecidas = new Map();
  return async function localizar(pagina) {
    if (!conhecidas.has(pagina)) {
      const marca = `gravacao-${Math.random().toString(36).slice(2)}`;
      await pagina.evaluate((valor) => (window.__hubSnkMarcaDaGravacao = valor), marca);
      const id = await aplicativo.evaluate(
        async ({ webContents }, [valor, esperaMs]) => {
          // Página escondida ou ainda sem carga pode nunca responder: cada uma tem um prazo.
          const lerMarca = (conteudo) =>
            Promise.race([
              conteudo.executeJavaScript('window.__hubSnkMarcaDaGravacao').catch(() => null),
              new Promise((pronto) => setTimeout(() => pronto(null), esperaMs)),
            ]);
          const todos = webContents.getAllWebContents();
          const lidas = await Promise.all(todos.map(lerMarca));
          return todos[lidas.indexOf(valor)]?.id ?? null;
        },
        [marca, ESPERA_DA_MARCA_MS],
      );
      if (id === null) throw new Error(`Página sem webContents: ${pagina.url()}`);
      conhecidas.set(pagina, id);
    }
    const id = conhecidas.get(pagina);
    const canto = await aplicativo.evaluate(({ BrowserWindow }, idDoConteudo) => {
      const janela = BrowserWindow.getAllWindows().find((j) => j.isVisible());
      const guia = janela.contentView.children.find((g) => g.webContents.id === idDoConteudo);
      const { x, y } = guia?.getBounds() ?? { x: 0, y: 0 };
      return { x, y };
    }, id);
    return { id, ...canto };
  };
}

/** Renderiza o cartão (`cartao.html`) numa janela escondida e grava o PNG 1920x1080. */
async function renderizarCartao(aplicativo, parametros, arquivo) {
  const url = new URL(pathToFileURL(join(AQUI, 'cartao.html')));
  url.searchParams.set('icone', pathToFileURL(ICONE).href);
  for (const [chave, valor] of Object.entries(parametros)) url.searchParams.set(chave, valor);
  const png = await aplicativo.evaluate(
    async ({ BrowserWindow }, [endereco, largura, altura]) => {
      const janela = new BrowserWindow({ show: false, width: largura, height: altura });
      janela.setContentSize(largura, altura);
      try {
        await janela.loadURL(endereco);
        await janela.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
        const imagem = await janela.webContents.capturePage();
        return imagem.toPNG().toString('base64');
      } finally {
        janela.destroy();
      }
    },
    [url.href, LARGURA_DA_JANELA, ALTURA_DA_JANELA],
  );
  writeFileSync(arquivo, Buffer.from(png, 'base64'));
}

async function gravar(slug) {
  const modulo = await import(`./roteiros/${slug}.mjs`);
  const pasta = join(PASTA_DE_TRABALHO, slug);
  rmSync(pasta, { recursive: true, force: true });
  mkdirSync(join(pasta, 'paginas'), { recursive: true });

  console.log(`${slug}: gravando`);
  const { aplicativo, painel, moldura } = await abrirAplicativo('dark', [modulo], {
    argumentos: ARGUMENTOS_DO_ELECTRON,
    recordVideo: {
      dir: join(pasta, 'paginas'),
      size: { width: LARGURA_DA_JANELA * 1.5, height: ALTURA_DA_JANELA * 1.5 },
    },
    largura: LARGURA_DA_JANELA,
    altura: ALTURA_DA_JANELA,
  });

  const marcas = {};
  const recortes = new Map();
  let linhaDoTempo;
  let inicioMs;
  let fimMs;
  const gravacoes = new Map();
  let idDaMoldura;
  try {
    await aplicativo.evaluate(({ BrowserWindow }, { x, y }) => {
      BrowserWindow.getAllWindows()
        .find((j) => j.isVisible())
        .setPosition(x, y);
    }, POSICAO_FORA_DA_TELA);
    await borrarTerceiros(aplicativo.context());
    await renderizarCartao(
      aplicativo,
      {
        titulo: modulo.titulo,
        texto: modulo.texto ?? '',
        topicos: (modulo.topicos ?? []).join('|'),
      },
      join(pasta, 'abertura.png'),
    );
    await renderizarCartao(
      aplicativo,
      {
        titulo: modulo.encerramento ?? 'Grátis, para quem trabalha com a Sankhya',
        texto:
          modulo.textoDoEncerramento ??
          'Instale e veja o passo a passo de cada funcionalidade na wiki.',
        rodape: RODAPE_DO_ENCERRAMENTO,
      },
      join(pasta, 'encerramento.png'),
    );

    const localizar = criarLocalizador(aplicativo);
    const cena = criarCena({
      aplicativo,
      painel,
      moldura,
      localizarGuia: localizar,
      marcar: (nome) => (marcas[nome] = Date.now()),
      recortar: async (pagina, retangulo) => recortes.set((await localizar(pagina)).id, retangulo),
    });
    // O que demora e não precisa aparecer (login, carga de telas) fica fora do vídeo.
    await modulo.preparar?.(cena);
    await iniciarLinhaDoTempo(aplicativo, AMOSTRAGEM_DAS_GUIAS_MS);
    inicioMs = Date.now();
    await modulo.roteiro(cena);
    fimMs = Date.now();
    linhaDoTempo = await encerrarLinhaDoTempo(aplicativo);

    // Toda página que apareceu na linha do tempo precisa da gravação dela.
    const idsVistos = new Set(linhaDoTempo.flatMap((amostra) => amostra.guias.map((g) => g.id)));
    for (const pagina of aplicativo.context().pages()) {
      const id = await localizar(pagina)
        .then((guia) => guia.id)
        .catch(() => null);
      if (id === null || !pagina.video()) continue;
      const ehMoldura = pagina === moldura;
      if (ehMoldura) idDaMoldura = id;
      if (ehMoldura || idsVistos.has(id)) gravacoes.set(id, await pagina.video().path());
    }
  } finally {
    await aplicativo.close();
    // A pasta da captura guarda o login copiado da base local e as sessões do perfil.
    rmSync(PASTA_DA_CAPTURA, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
  writeFileSync(
    join(pasta, ARQUIVO_DA_GRAVACAO),
    JSON.stringify({
      gravacoes: [...gravacoes],
      recortes: [...recortes],
      idDaMoldura,
      linhaDoTempo,
      inicioMs,
      fimMs,
      marcas,
    }),
  );
}

/** Do que `gravar` deixou na pasta de trabalho até o mp4, o pôster e a folha de contato. */
function compor(slug) {
  const pasta = join(PASTA_DE_TRABALHO, slug);
  const gravacao = JSON.parse(readFileSync(join(pasta, ARQUIVO_DA_GRAVACAO), 'utf8'));
  const { inicioMs, fimMs, marcas } = gravacao;
  console.log(`${slug}: compondo`);
  const composto = join(pasta, 'composto.mp4');
  comporGravacao({
    ...gravacao,
    gravacoes: new Map(gravacao.gravacoes),
    recortes: new Map(gravacao.recortes),
    pasta,
    saida: composto,
  });
  const video = join(PASTA_DOS_VIDEOS, `${slug}.mp4`);
  const { duracaoS, kbps } = montarVideoFinal({
    composto,
    abertura: join(pasta, 'abertura.png'),
    encerramento: join(pasta, 'encerramento.png'),
    cartaoS: CARTAO_S,
    transicaoS: TRANSICAO_S,
    tamanhoMaximoBytes: TAMANHO_MAXIMO_BYTES,
    pasta,
    saida: video,
  });
  const segundoDoPoster =
    CARTAO_S - TRANSICAO_S + ((marcas.poster ?? (inicioMs + fimMs) / 2) - inicioMs) / 1000;
  extrairPoster(video, segundoDoPoster, join(PASTA_DOS_VIDEOS, `${slug}.jpg`));
  mkdirSync(PASTA_DAS_FOLHAS, { recursive: true });
  folhaDeContato(video, join(PASTA_DAS_FOLHAS, `${slug}-folha-de-contato.jpg`), pasta);
  console.log(
    `${slug}: ${video} (${duracao(video).toFixed(1)} s, ${kbps} kbps; previsto ${duracaoS.toFixed(1)} s)`,
  );
}

// `--so-compor` refaz só o ffmpeg a partir da última gravação (ajuste de corte e codificação).
const soCompor = process.argv.includes('--so-compor');
for (const slug of process.argv.slice(2).filter((argumento) => !argumento.startsWith('--'))) {
  if (!soCompor) await gravar(slug);
  compor(slug);
}

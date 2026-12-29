/**
 * Grava os vídeos das abas do site (`site/videos/<slug>.mp4` e o pôster `<slug>.jpg`)
 * rodando o HUB SNK desktop de verdade, do mesmo jeito que a captura da wiki
 * (`ferramentas/captura-wiki`): mesmo aplicativo isolado, mesmos dados fictícios.
 *
 *   node gravar.mjs <slug...>
 *   node gravar.mjs --so-compor <slug...>   (refaz só o ffmpeg da última gravação)
 *   node gravar.mjs --entrar                 (login no Experience, para os roteiros que o usam)
 *   node gravar.mjs --apagar-sessao          (apaga a sessão guardada pelo --entrar)
 *
 * Sessão do Experience: o login pede um código que só o usuário tem. `--entrar` abre o
 * aplicativo visível, num perfil novo, e espera o usuário entrar na guia Experience; ao
 * fechar, o perfil logado é guardado em `PASTA_DA_SESSAO`. Cada gravação de roteiro que
 * exporta `usaSessaoDoExperience` parte de uma cópia desse perfil, e a sessão serve a
 * quantas gravações couberem na validade dela. O HUB SNK instalado não é tocado. Ao
 * terminar, `--apagar-sessao`.
 *
 * Cada slug é um roteiro em `roteiros/<slug>.mjs`, que exporta:
 *   - `titulo`, `texto` e `topicos` do cartão de abertura;
 *   - `semear(pastaDeDados)`, opcional, como na wiki;
 *   - `usaSessaoDoExperience`, opcional: grava com a sessão do `--entrar`;
 *   - `preparar(cena)`, opcional: o que roda antes de a gravação valer (login, carga);
 *   - `roteiro(cena)`, que atua na tela com o cursor e as legendas de `cena.mjs`;
 *   - `tamanhoMaximoBytes`, opcional: teto do mp4 (8 MB se não vier);
 *   - `aceleracoes`, opcional: `[{ marca, fator }]`, da marca até a próxima o vídeo toca
 *     `fator` vezes mais rápido (1 volta ao normal);
 *   - `trilhaSonora`, opcional (só o vídeo principal): os trechos da música, presos às marcas
 *     do roteiro (`cena.marcar`); ver `trilha.mjs`.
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
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { borrarTerceiros, vigiarBorrao } from './borrao.mjs';
import { criarCena } from './cena.mjs';
import { gerarTrilha } from './trilha.mjs';
import {
  comporGravacao,
  extrairPoster,
  folhaDeContato,
  montarVideoFinal,
  duracao,
  removerTrechos,
  tempoDepoisDosCortes,
  acelerarTrechos,
  tempoDepoisDeAcelerar,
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
/** Perfil do Electron logado no Experience, guardado entre o `--entrar` e as gravações. */
const PASTA_DA_SESSAO =
  process.env['VIDEOS_PASTA_DA_SESSAO'] ?? join(tmpdir(), 'hub-snk-videos-sessao-do-experience');
const HOST_DO_EXPERIENCE = 'experience.sankhya.com.br';
const ESPERA_DO_LOGIN_MS = 20 * 60_000;
const INTERVALO_DO_LOGIN_MS = 2000;
/** Leituras seguidas na guia logada: uma só pode ser a passagem antes do redirecionamento. */
const CONFIRMACOES_DO_LOGIN = 4;
/** Depois do login, para a página terminar de gravar cookies e token antes de fechar. */
const ASSENTAR_DO_LOGIN_MS = 8000;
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
const ESPERA_DO_FECHAMENTO_MS = 60_000;
/** Da espera removida, o que fica de cada lado: o começo e o fim da carga ainda aparecem. */
const FOLGA_DA_ESPERA_S = 0.6;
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

/**
 * Fecha o aplicativo com prazo: com uma janela ou um diálogo preso, o `close` do
 * Playwright não volta, e o processo do Electron é encerrado à força.
 */
async function fecharAplicativo(aplicativo) {
  const fechou = await Promise.race([
    aplicativo.close().then(() => true),
    pausa(ESPERA_DO_FECHAMENTO_MS).then(() => false),
  ]);
  if (!fechou) {
    console.error('  o aplicativo não fechou a tempo: encerrando o Electron');
    // A árvore inteira: os processos filhos do Electron seguram a pasta da captura.
    execFileSync('taskkill', ['/PID', String(aplicativo.process().pid), '/T', '/F'], {
      stdio: 'ignore',
    });
  }
}

/**
 * Apaga a pasta da captura (o login copiado da base local e as sessões do perfil). Logo
 * depois de um encerramento forçado, os processos filhos ainda soltam os arquivos.
 */
function apagarPastaDaCaptura() {
  try {
    rmSync(PASTA_DA_CAPTURA, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
  } catch (erro) {
    console.error(`  não deu para apagar ${PASTA_DA_CAPTURA} (${erro.code}): apague à mão.`);
  }
}

/** Perfil da gravação a partir da sessão guardada: um `semear` que roda antes do do roteiro. */
function semearSessaoDoExperience(pastaDeDados) {
  if (!existsSync(PASTA_DA_SESSAO)) {
    throw new Error('Sem sessão do Experience: rode antes `node gravar.mjs --entrar`.');
  }
  cpSync(PASTA_DA_SESSAO, join(pastaDeDados, '..', 'perfil'), { recursive: true });
}

const pausa = (ms) => new Promise((pronto) => setTimeout(pronto, ms));

/** Abre o aplicativo visível na guia Experience e espera o login de quem está na máquina. */
async function entrar() {
  const { aplicativo, moldura } = await abrirAplicativo('dark', [], {
    largura: LARGURA_DA_JANELA,
    altura: ALTURA_DA_JANELA,
  });
  // Só a guia (filha da janela principal) conta: a janela oculta do HUB também abre o
  // Experience, e a página passa pelo host dele antes de ir ao login.
  const logado = () =>
    aplicativo.evaluate(({ BrowserWindow }, host) => {
      const janela = BrowserWindow.getAllWindows().find((j) => j.isVisible());
      return janela.contentView.children.some((guia) => {
        const url = guia.webContents.getURL();
        return URL.canParse(url) && new URL(url).hostname === host;
      });
    }, HOST_DO_EXPERIENCE);
  try {
    await moldura.locator('#abas button[data-id="experience"]').click();
    console.log('Entre no Experience na janela do HUB SNK que abriu (guia Experience).');
    const limite = Date.now() + ESPERA_DO_LOGIN_MS;
    let seguidas = 0;
    while (seguidas < CONFIRMACOES_DO_LOGIN) {
      if (Date.now() > limite) throw new Error('O login no Experience não terminou a tempo.');
      await pausa(INTERVALO_DO_LOGIN_MS);
      seguidas = (await logado()) ? seguidas + 1 : 0;
    }
    console.log('Login feito: guardando a sessão.');
    await pausa(ASSENTAR_DO_LOGIN_MS);
  } finally {
    await aplicativo.close();
  }
  rmSync(PASTA_DA_SESSAO, { recursive: true, force: true });
  cpSync(join(PASTA_DA_CAPTURA, 'perfil'), PASTA_DA_SESSAO, { recursive: true });
  rmSync(PASTA_DA_CAPTURA, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  console.log(`Sessão guardada em ${PASTA_DA_SESSAO}.`);
}

/** Cartões de abertura e de encerramento do vídeo, em `pasta`. */
async function renderizarCartoes(aplicativo, modulo, pasta) {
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
}

async function gravar(slug) {
  const modulo = await import(`./roteiros/${slug}.mjs`);
  const semeadores = modulo.usaSessaoDoExperience
    ? [{ semear: semearSessaoDoExperience }, modulo]
    : [modulo];
  const pasta = join(PASTA_DE_TRABALHO, slug);
  rmSync(pasta, { recursive: true, force: true });
  mkdirSync(join(pasta, 'paginas'), { recursive: true });

  console.log(`${slug}: gravando`);
  const { aplicativo, painel, moldura } = await abrirAplicativo('dark', semeadores, {
    argumentos: ARGUMENTOS_DO_ELECTRON,
    recordVideo: {
      dir: join(pasta, 'paginas'),
      size: { width: LARGURA_DA_JANELA * 1.5, height: ALTURA_DA_JANELA * 1.5 },
    },
    largura: LARGURA_DA_JANELA,
    altura: ALTURA_DA_JANELA,
  });

  const marcas = {};
  const esperas = [];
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
    // Do HUB é só a origem do Painel (e as páginas `file:` e fictícias): o resto é borrado.
    const configuracaoDoBorrao = await borrarTerceiros(aplicativo.context(), {
      origensDoHub: [new URL(painel.url()).origin],
      hostsFicticios: modulo.hostsFicticios ?? [],
    });
    const vigia = vigiarBorrao(aplicativo.context(), configuracaoDoBorrao);
    await renderizarCartoes(aplicativo, modulo, pasta);

    const localizar = criarLocalizador(aplicativo);
    const cena = criarCena({
      aplicativo,
      painel,
      moldura,
      localizarGuia: localizar,
      marcar: (nome) => (marcas[nome] = Date.now()),
      registrarEspera: (espera) => esperas.push(espera),
      recortar: async (pagina, retangulo) => recortes.set((await localizar(pagina)).id, retangulo),
    });
    // O que demora e não precisa aparecer (login, carga de telas) fica fora do vídeo.
    await modulo.preparar?.(cena);
    if (!(await vigia.conferirTodos())) {
      throw new Error('Página de fora do HUB sem borrão antes da gravação.');
    }
    await iniciarLinhaDoTempo(aplicativo, AMOSTRAGEM_DAS_GUIAS_MS);
    vigia.comecar();
    inicioMs = Date.now();
    await modulo.roteiro(cena);
    fimMs = Date.now();
    // Página de fora do HUB que apareceu sem borrão invalida a gravação: nada é composto.
    // A conferência quadro a quadro continua obrigatória; esta é a rede de baixo.
    const semBorrao = await vigia.encerrar();
    if (semBorrao.length) throw new Error(`Sem borrão durante a gravação: ${semBorrao.join(', ')}`);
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
  } catch (erro) {
    // Antes de fechar: se o fechamento travar, o motivo da falha já ficou no log.
    console.error(`${slug}: falhou: ${erro.message}`);
    throw erro;
  } finally {
    await fecharAplicativo(aplicativo);
    // A pasta da captura guarda o login copiado da base local e as sessões do perfil.
    apagarPastaDaCaptura();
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
      esperas,
    }),
  );
}

/**
 * Copia o mp4 e o pôster para `site/videos`. O vídeo aberto num player fica travado no
 * Windows: o erro diz qual fechar, e o arquivo novo continua na pasta de trabalho.
 */
function publicarNoSite(pasta, slug) {
  for (const arquivo of [`${slug}.mp4`, `${slug}.jpg`]) {
    try {
      copyFileSync(join(pasta, arquivo), join(PASTA_DOS_VIDEOS, arquivo));
    } catch (erro) {
      throw new Error(
        `${arquivo} não foi copiado para site/videos (${erro.code}): feche o player que o abriu e rode \`node gravar.mjs --so-compor ${slug}\`.`,
      );
    }
  }
}

/** Do que `gravar` deixou na pasta de trabalho até o mp4, o pôster e a folha de contato. */
function compor(slug, modulo) {
  const pasta = join(PASTA_DE_TRABALHO, slug);
  const gravacao = JSON.parse(readFileSync(join(pasta, ARQUIVO_DA_GRAVACAO), 'utf8'));
  console.log(`${slug}: compondo`);
  const gravado = join(pasta, 'gravado.mp4');
  comporGravacao({
    ...gravacao,
    gravacoes: new Map(gravacao.gravacoes),
    recortes: new Map(gravacao.recortes),
    pasta,
    saida: gravado,
  });
  const cortado = join(pasta, 'cortado.mp4');
  removerTrechos({
    video: gravado,
    trechos: trechosDasEsperas(gravacao),
    transicaoS: TRANSICAO_S,
    pasta,
    saida: cortado,
  });
  const acelerados = trechosAcelerados(modulo.aceleracoes ?? [], gravacao);
  const composto = join(pasta, 'composto.mp4');
  acelerarTrechos({ video: cortado, trechos: acelerados, pasta, saida: composto });
  const noVideo = (instanteMs) => segundoNoVideo(instanteMs, gravacao, acelerados);
  const trilha =
    modulo.trilhaSonora && gerarTrilhaDoVideo(modulo.trilhaSonora, gravacao, noVideo, pasta);
  const { inicioMs, fimMs, marcas } = gravacao;
  finalizar(slug, pasta, composto, noVideo(marcas.poster ?? (inicioMs + fimMs) / 2), {
    trilha,
    tamanhoMaximoBytes: modulo.tamanhoMaximoBytes ?? TAMANHO_MAXIMO_BYTES,
  });
}

/** Segundo de um instante da gravação depois dos cortes das esperas. */
function segundoDepoisDosCortes(instanteMs, gravacao) {
  return tempoDepoisDosCortes(
    (instanteMs - gravacao.inicioMs) / 1000,
    trechosDasEsperas(gravacao),
    TRANSICAO_S,
  );
}

/**
 * Segundo, no vídeo final, de um instante da gravação: cartão de abertura, cortes das
 * esperas e trechos acelerados contados.
 */
function segundoNoVideo(instanteMs, gravacao, acelerados) {
  return (
    CARTAO_S -
    TRANSICAO_S +
    tempoDepoisDeAcelerar(segundoDepoisDosCortes(instanteMs, gravacao), acelerados)
  );
}

/**
 * `aceleracoes` do roteiro (`{ marca, fator }`: dessa marca até a próxima) em trechos do
 * vídeo já sem as esperas.
 */
function trechosAcelerados(aceleracoes, gravacao) {
  const instante = (marca) => {
    if (!gravacao.marcas[marca]) throw new Error(`Marca da aceleração sem registro: ${marca}`);
    return segundoDepoisDosCortes(gravacao.marcas[marca], gravacao);
  };
  return aceleracoes
    .map(({ marca, fator }, i) => ({
      deS: instante(marca),
      ateS: aceleracoes[i + 1] ? instante(aceleracoes[i + 1].marca) : Infinity,
      fator,
    }))
    .filter(({ fator }) => fator !== 1);
}

/**
 * Gera o WAV da trilha com os trechos presos às marcas do roteiro. O primeiro trecho começa
 * no cartão de abertura; `marcaDoFinal` é onde o ritmo para e entra o acorde final.
 */
function gerarTrilhaDoVideo({ trechos, marcaDoFinal }, gravacao, noVideo, pasta) {
  const instante = (marca) => {
    if (!gravacao.marcas[marca]) throw new Error(`Marca da trilha sem registro: ${marca}`);
    return noVideo(gravacao.marcas[marca]);
  };
  const duracaoDoComposto = duracao(join(pasta, 'composto.mp4'));
  const arquivo = join(pasta, 'trilha.wav');
  gerarTrilha({
    duracaoS: CARTAO_S * 2 + duracaoDoComposto - TRANSICAO_S * 2,
    trechos: trechos.map(({ marca, bpm, intensidade }) => ({
      inicioS: marca ? instante(marca) : 0,
      bpm,
      intensidade,
    })),
    finalS: instante(marcaDoFinal),
    arquivo,
  });
  return arquivo;
}

function trechosDasEsperas({ inicioMs, esperas = [] }) {
  return esperas.map(({ de, ate }) => [
    (de - inicioMs) / 1000 + FOLGA_DA_ESPERA_S,
    (ate - inicioMs) / 1000 - FOLGA_DA_ESPERA_S,
  ]);
}

/** Cartões, codificação do mp4, pôster, folha de contato e cópia para o site. */
function finalizar(slug, pasta, composto, segundoDoPoster, { trilha, tamanhoMaximoBytes }) {
  const video = join(pasta, `${slug}.mp4`);
  const { duracaoS, kbps } = montarVideoFinal({
    composto,
    abertura: join(pasta, 'abertura.png'),
    encerramento: join(pasta, 'encerramento.png'),
    cartaoS: CARTAO_S,
    transicaoS: TRANSICAO_S,
    tamanhoMaximoBytes,
    pasta,
    saida: video,
    trilha,
  });
  extrairPoster(video, segundoDoPoster, join(pasta, `${slug}.jpg`));
  mkdirSync(PASTA_DAS_FOLHAS, { recursive: true });
  folhaDeContato(video, join(PASTA_DAS_FOLHAS, `${slug}-folha-de-contato.jpg`), pasta);
  publicarNoSite(pasta, slug);
  console.log(
    `${slug}: ${video} (${duracao(video).toFixed(1)} s, ${kbps} kbps; previsto ${duracaoS.toFixed(1)} s)`,
  );
}

// `--so-compor` refaz só o ffmpeg a partir da última gravação (ajuste de corte e codificação).
const soCompor = process.argv.includes('--so-compor');
if (process.argv.includes('--entrar')) await entrar();
if (process.argv.includes('--apagar-sessao')) {
  rmSync(PASTA_DA_SESSAO, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  console.log(`Sessão apagada: ${PASTA_DA_SESSAO}`);
}
for (const slug of process.argv.slice(2).filter((argumento) => !argumento.startsWith('--'))) {
  if (!soCompor) await gravar(slug);
  compor(slug, await import(`./roteiros/${slug}.mjs`));
}

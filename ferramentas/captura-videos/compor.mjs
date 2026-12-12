/**
 * A parte do ffmpeg: juntar as gravações das guias num quadro só, pôr os cartões de
 * abertura e encerramento, codificar o mp4 do site, tirar o pôster e a folha de contato.
 *
 * O Playwright grava cada página (a moldura da janela e cada guia, que é uma
 * `WebContentsView`) num vídeo à parte, com o `creation_time` em milissegundos. A linha do
 * tempo da gravação diz, a cada mudança, quais guias estavam visíveis e onde: a composição
 * sobrepõe cada guia à moldura, no lugar e no intervalo em que ela apareceu.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FFMPEG = process.env['FFMPEG'] ?? 'ffmpeg';
const FFPROBE = process.env['FFPROBE'] ?? 'ffprobe';
const QUADROS_POR_SEGUNDO = 25;
const LARGURA = 1920;
const ALTURA = 1080;
/** Densidade da janela gravada: 1280x720 de CSS viram 1920x1080 de pixels. */
export const ESCALA = LARGURA / 1280;
const CRF_DO_INTERMEDIARIO = 12;
const BITRATE_MAXIMO_KBPS = 2500;
/** Folga do alvo de tamanho: nos cartões parados e na tela que muda pouco, o 2-pass passa do alvo (~14% no piloto). */
const FOLGA_DO_TAMANHO = 0.8;
const INTERVALO_DA_FOLHA_S = 2;
const KBPS_DO_AUDIO = 128;
const FADE_DE_ENTRADA_S = 1.5;
const FADE_DE_SAIDA_S = 3;
const COLUNAS_DA_FOLHA = 3;
const LARGURA_DO_QUADRO_NA_FOLHA = 640;

function ffmpeg(argumentos, pasta) {
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...argumentos], {
    cwd: pasta,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
}

/** Instante (ms) em que o Playwright começou a gravar a página. */
export function inicioDaGravacao(arquivo) {
  const saida = execFileSync(FFPROBE, [
    '-v',
    'error',
    '-show_entries',
    'format_tags=creation_time',
    '-of',
    'default=nw=1:nk=1',
    arquivo,
  ]).toString();
  return Date.parse(saida.trim());
}

export function duracao(arquivo) {
  const saida = execFileSync(FFPROBE, [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=nw=1:nk=1',
    arquivo,
  ]).toString();
  return Number(saida.trim());
}

const px = (valor) => Math.round(valor * ESCALA);
const segundos = (ms) => (ms / 1000).toFixed(3);

/**
 * Agrupa a linha do tempo em camadas: cada guia, numa posição, com os intervalos (em
 * segundos desde `inicioMs`) em que esteve visível. A ordem é a de empilhamento: a mais alta
 * posição que a guia ocupou na janela (o menu ☰, camada por cima, fica sempre por último).
 */
function camadasDaLinhaDoTempo(linhaDoTempo, inicioMs, fimMs) {
  const camadas = new Map();
  linhaDoTempo.forEach((amostra, indice) => {
    const de = Math.max(amostra.em, inicioMs);
    const ate = Math.min(linhaDoTempo[indice + 1]?.em ?? fimMs, fimMs);
    if (ate <= de) return;
    amostra.guias.forEach((guia, posicao) => {
      const chave = `${guia.id}|${guia.x},${guia.y},${guia.largura},${guia.altura}`;
      if (!camadas.has(chave)) camadas.set(chave, { ...guia, posicao, intervalos: [] });
      const camada = camadas.get(chave);
      camada.posicao = Math.max(camada.posicao, posicao);
      camada.intervalos.push([(de - inicioMs) / 1000, (ate - inicioMs) / 1000]);
    });
  });
  return [...camadas.values()].sort((a, b) => a.posicao - b.posicao);
}

/**
 * Compõe o vídeo da gravação (sem cartões) em `saida`.
 *
 * - `gravacoes`: `Map<idDaGuia, arquivo>`, com a moldura em `idDaMoldura`;
 * - `recortes`: `Map<idDaGuia, { x, y, largura, altura }>` das guias que são camada
 *   transparente (o menu ☰): só a área recortada entra, o resto da guia é fundo.
 */
export function comporGravacao({
  gravacoes,
  idDaMoldura,
  linhaDoTempo,
  recortes,
  inicioMs,
  fimMs,
  pasta,
  saida,
}) {
  const camadas = camadasDaLinhaDoTempo(linhaDoTempo, inicioMs, fimMs).filter((camada) =>
    gravacoes.has(camada.id),
  );
  const entradas = [idDaMoldura, ...new Set(camadas.map((camada) => camada.id))];
  const indice = new Map(entradas.map((id, i) => [id, i]));
  const filtros = [];

  entradas.forEach((id, i) => {
    const deslocamento = segundos(inicioDaGravacao(gravacoes.get(id)) - inicioMs);
    const usos = id === idDaMoldura ? 1 : camadas.filter((c) => c.id === id).length;
    const rotulos = Array.from({ length: usos }, (_, uso) => `[e${i}u${uso}]`).join('');
    filtros.push(
      `[${i}:v]setpts=PTS+${deslocamento}/TB${usos > 1 ? `,split=${usos}` : ''}${rotulos}`,
    );
  });

  const usosFeitos = new Map();
  let base = `[e0u0]`;
  camadas.forEach((camada, n) => {
    const i = indice.get(camada.id);
    const uso = usosFeitos.get(camada.id) ?? 0;
    usosFeitos.set(camada.id, uso + 1);
    const recorte = recortes.get(camada.id) ?? {
      x: 0,
      y: 0,
      largura: camada.largura,
      altura: camada.altura,
    };
    const largura = Math.min(px(recorte.largura), LARGURA - px(camada.x + recorte.x));
    const altura = Math.min(px(recorte.altura), ALTURA - px(camada.y + recorte.y));
    const quando = camada.intervalos.map(([de, ate]) => `between(t,${de},${ate})`).join('+');
    filtros.push(
      `[e${i}u${uso}]crop=${largura}:${altura}:${px(recorte.x)}:${px(recorte.y)}[c${n}]`,
      `${base}[c${n}]overlay=x=${px(camada.x + recorte.x)}:y=${px(camada.y + recorte.y)}:enable='${quando}'[b${n}]`,
    );
    base = `[b${n}]`;
  });
  filtros.push(
    `${base}trim=start=0:end=${segundos(fimMs - inicioMs)},setpts=PTS-STARTPTS,fps=${QUADROS_POR_SEGUNDO},format=yuv420p[saida]`,
  );

  const roteiroDoFiltro = join(pasta, 'composicao.txt');
  writeFileSync(roteiroDoFiltro, filtros.join(';\n'));
  ffmpeg(
    [
      ...entradas.flatMap((id) => ['-i', gravacoes.get(id)]),
      '-/filter_complex',
      roteiroDoFiltro,
      '-map',
      '[saida]',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      String(CRF_DO_INTERMEDIARIO),
      saida,
    ],
    pasta,
  );
}

/** Trechos mantidos: o vídeo inteiro menos os removidos (ignorando os curtos demais). */
function trechosMantidos(duracaoS, removidos, transicaoS) {
  const mantidos = [];
  let inicio = 0;
  for (const [de, ate] of [...removidos].sort((a, b) => a[0] - b[0])) {
    if (ate - de <= transicaoS) continue;
    mantidos.push([inicio, de]);
    inicio = ate;
  }
  mantidos.push([inicio, duracaoS]);
  return mantidos;
}

/**
 * Tira de `video` os `trechos` (`[de, ate]` em segundos), juntando o que sobra com uma
 * transição suave. Sem trechos, só copia.
 */
export function removerTrechos({ video, trechos, transicaoS, pasta, saida }) {
  const mantidos = trechosMantidos(duracao(video), trechos, transicaoS);
  if (mantidos.length === 1) {
    copyFileSync(video, saida);
    return;
  }
  const filtros = [
    `[0:v]split=${mantidos.length}${mantidos.map((_, i) => `[s${i}]`).join('')}`,
    ...mantidos.map(
      ([de, ate], i) => `[s${i}]trim=start=${de}:end=${ate},setpts=PTS-STARTPTS[t${i}]`,
    ),
  ];
  let anterior = '[t0]';
  let fimDoAnterior = mantidos[0][1] - mantidos[0][0];
  for (let i = 1; i < mantidos.length; i++) {
    const rotulo = i === mantidos.length - 1 ? '[saida]' : `[x${i}]`;
    filtros.push(
      `${anterior}[t${i}]xfade=transition=fade:duration=${transicaoS}:offset=${(fimDoAnterior - transicaoS).toFixed(3)}${rotulo}`,
    );
    fimDoAnterior += mantidos[i][1] - mantidos[i][0] - transicaoS;
    anterior = rotulo;
  }
  const roteiroDoFiltro = join(pasta, 'cortes.txt');
  writeFileSync(roteiroDoFiltro, filtros.join(';\n'));
  ffmpeg(
    [
      '-i',
      video,
      '-/filter_complex',
      roteiroDoFiltro,
      '-map',
      '[saida]',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      String(CRF_DO_INTERMEDIARIO),
      saida,
    ],
    pasta,
  );
}

/**
 * Toca mais depressa os `trechos` (`{ deS, ateS, fator }`, em segundos, sem sobreposição) e
 * o resto em velocidade normal. Sem trechos, só copia.
 */
export function acelerarTrechos({ video, trechos, pasta, saida }) {
  if (!trechos.length) {
    copyFileSync(video, saida);
    return;
  }
  const total = duracao(video);
  const partes = [];
  let inicio = 0;
  for (const { deS, ateS, fator } of [...trechos].sort((a, b) => a.deS - b.deS)) {
    if (deS > inicio) partes.push({ deS: inicio, ateS: deS, fator: 1 });
    partes.push({ deS, ateS: Math.min(ateS, total), fator });
    inicio = Math.min(ateS, total);
  }
  if (inicio < total) partes.push({ deS: inicio, ateS: total, fator: 1 });
  const filtros = [
    `[0:v]split=${partes.length}${partes.map((_, i) => `[s${i}]`).join('')}`,
    ...partes.map(
      ({ deS, ateS, fator }, i) =>
        `[s${i}]trim=start=${deS.toFixed(3)}:end=${ateS.toFixed(3)},setpts=(PTS-STARTPTS)/${fator}[p${i}]`,
    ),
    `${partes.map((_, i) => `[p${i}]`).join('')}concat=n=${partes.length}:v=1:a=0,fps=${QUADROS_POR_SEGUNDO}[saida]`,
  ];
  const roteiroDoFiltro = join(pasta, 'aceleracao.txt');
  writeFileSync(roteiroDoFiltro, filtros.join(';\n'));
  ffmpeg(
    [
      '-i',
      video,
      '-/filter_complex',
      roteiroDoFiltro,
      '-map',
      '[saida]',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      String(CRF_DO_INTERMEDIARIO),
      saida,
    ],
    pasta,
  );
}

/** Onde o segundo `t` cai depois de `acelerarTrechos`. */
export function tempoDepoisDeAcelerar(t, trechos) {
  return trechos.reduce((tempo, { deS, ateS, fator }) => {
    const acelerado = Math.max(0, Math.min(t, ateS) - deS);
    return tempo - acelerado + acelerado / fator;
  }, t);
}

/** Onde o segundo `t` da gravação cai depois de `removerTrechos`. */
export function tempoDepoisDosCortes(t, trechos, transicaoS) {
  return trechos
    .filter(([de, ate]) => ate - de > transicaoS && ate <= t)
    .reduce((tempo, [de, ate]) => tempo - (ate - de) - transicaoS, t);
}

/**
 * Cartão de abertura + gravação + cartão de encerramento, com transição suave entre eles,
 * em H.264 (yuv420p, +faststart) dentro de `tamanhoMaximoBytes` (2-pass).
 */
export function montarVideoFinal({
  composto,
  abertura,
  encerramento,
  cartaoS,
  transicaoS,
  tamanhoMaximoBytes,
  pasta,
  saida,
  trilha,
}) {
  const duracaoDoComposto = duracao(composto);
  const total = cartaoS * 2 + duracaoDoComposto - transicaoS * 2;
  const kbpsDoAudio = trilha ? KBPS_DO_AUDIO : 0;
  const kbps = Math.min(
    BITRATE_MAXIMO_KBPS,
    Math.floor((tamanhoMaximoBytes * 8 * FOLGA_DO_TAMANHO) / total / 1000) - kbpsDoAudio,
  );
  const filtro = [
    `[0:v]scale=${LARGURA}:${ALTURA},fps=${QUADROS_POR_SEGUNDO},format=yuv420p,setsar=1[a]`,
    `[1:v]scale=${LARGURA}:${ALTURA},fps=${QUADROS_POR_SEGUNDO},format=yuv420p,setsar=1[b]`,
    `[2:v]scale=${LARGURA}:${ALTURA},fps=${QUADROS_POR_SEGUNDO},format=yuv420p,setsar=1[c]`,
    `[a][b]xfade=transition=fade:duration=${transicaoS}:offset=${cartaoS - transicaoS}[ab]`,
    `[ab][c]xfade=transition=fade:duration=${transicaoS}:offset=${(cartaoS + duracaoDoComposto - transicaoS * 2).toFixed(3)}[saida]`,
  ].join(';');
  const entradas = [
    ...['-loop', '1', '-t', String(cartaoS), '-i', abertura],
    ...['-i', composto],
    ...['-loop', '1', '-t', String(cartaoS), '-i', encerramento],
  ];
  // Trilha (só o vídeo principal): eco leve, fades e volume normalizado em torno de -16 LUFS.
  const audio = trilha
    ? {
        entrada: ['-i', trilha],
        filtro: `;[3:a]atrim=0:${total.toFixed(3)},lowpass=f=9000,aecho=0.8:0.5:70|140:0.2|0.12,afade=t=in:st=0:d=${FADE_DE_ENTRADA_S},afade=t=out:st=${(total - FADE_DE_SAIDA_S).toFixed(3)}:d=${FADE_DE_SAIDA_S},loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[audio]`,
        mapa: ['-map', '[audio]', '-c:a', 'aac', '-b:a', `${KBPS_DO_AUDIO}k`, '-ac', '2'],
      }
    : { entrada: [], filtro: '', mapa: ['-an'] };
  const codificacao = [
    '-map',
    '[saida]',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-b:v',
    `${kbps}k`,
    '-pix_fmt',
    'yuv420p',
    '-passlogfile',
    join(pasta, 'dois-passos'),
  ];
  ffmpeg(
    [
      ...entradas,
      '-filter_complex',
      filtro,
      ...codificacao,
      '-an',
      '-pass',
      '1',
      '-f',
      'mp4',
      'NUL',
    ],
    pasta,
  );
  ffmpeg(
    [
      ...entradas,
      ...audio.entrada,
      '-filter_complex',
      filtro + audio.filtro,
      ...codificacao,
      ...audio.mapa,
      '-pass',
      '2',
      '-movflags',
      '+faststart',
      saida,
    ],
    pasta,
  );
  return { duracaoS: total, kbps };
}

export function extrairPoster(video, segundo, saida) {
  ffmpeg(['-ss', segundo.toFixed(2), '-i', video, '-frames:v', '1', '-q:v', '2', saida]);
}

/** Um quadro a cada 2 s, em grade, com o tempo de cada um: para conferir o borrão. */
export function folhaDeContato(video, saida, pasta) {
  const quadros = Math.ceil(duracao(video) / INTERVALO_DA_FOLHA_S);
  const linhas = Math.ceil(quadros / COLUNAS_DA_FOLHA);
  const filtro = join(pasta, 'folha.txt');
  writeFileSync(
    filtro,
    [
      `[0:v]fps=1/${INTERVALO_DA_FOLHA_S},scale=${LARGURA_DO_QUADRO_NA_FOLHA}:-2,`,
      `drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='%{pts\\:hms}':`,
      `x=10:y=10:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=6,`,
      `tile=${COLUNAS_DA_FOLHA}x${linhas}:padding=4:color=white[saida]`,
    ].join(''),
  );
  ffmpeg(
    [
      '-i',
      video,
      '-/filter_complex',
      filtro,
      '-map',
      '[saida]',
      '-frames:v',
      '1',
      '-q:v',
      '3',
      saida,
    ],
    pasta,
  );
}

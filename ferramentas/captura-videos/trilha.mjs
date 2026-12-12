/**
 * Trilha sonora do vídeo principal, gerada por síntese: nenhuma faixa de terceiros, nada a
 * licenciar. É sempre a mesma para as mesmas marcas (ruído com semente fixa).
 *
 * A música segue os trechos do roteiro: cada trecho tem um andamento (BPM) e uma
 * intensidade, que liga camadas — 0: só o pad de acordes; 1: + arpejo; 2: + baixo e bumbo;
 * 3: + chimbal e caixa. No `finalS` o ritmo para e fica um acorde soando, que se apaga.
 * A progressão é Lá menor, Fá, Dó, Sol, um acorde por compasso de 4 tempos.
 *
 * Sai um WAV mono de 16 bits; volume, eco e fades ficam com o ffmpeg (`compor.mjs`).
 */
import { writeFileSync } from 'node:fs';

const TAXA = 44_100;
const TEMPOS_POR_COMPASSO = 4;
/** Notas MIDI de cada acorde (voz do meio) e a fundamental do baixo. */
const PROGRESSAO = [
  { notas: [57, 60, 64], baixo: 45 },
  { notas: [57, 60, 65], baixo: 41 },
  { notas: [55, 60, 64], baixo: 48 },
  { notas: [55, 59, 62], baixo: 43 },
];
const ACORDE_FINAL = { notas: [48, 55, 60, 64, 67], baixo: 36 };
const ATAQUE_DO_PAD_S = 0.7;
const SOLTURA_DO_PAD_S = 0.9;
const DURACAO_DO_ACORDE_FINAL_S = 4.5;
const VOLUME = {
  pad: 0.055,
  arpejo: 0.09,
  baixo: 0.16,
  bumbo: 0.32,
  chimbal: 0.05,
  caixa: 0.12,
};

const frequencia = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** Gerador pseudoaleatório com semente fixa (mulberry32): a trilha sai igual sempre. */
function criarRuido(semente) {
  let estado = semente;
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 31 - 1;
  };
}

/** Soma ao `buffer` um som de `duracaoS`, a partir de `inicioS`, dado por amostra. */
function somar(buffer, inicioS, duracaoS, amostra) {
  const primeira = Math.max(0, Math.round(inicioS * TAXA));
  const ultima = Math.min(buffer.length, Math.round((inicioS + duracaoS) * TAXA));
  for (let i = primeira; i < ultima; i++) buffer[i] += amostra((i - primeira) / TAXA);
}

function pad(buffer, inicioS, duracaoS, notas) {
  const total = duracaoS + SOLTURA_DO_PAD_S;
  for (const nota of notas) {
    const f = frequencia(nota);
    somar(buffer, inicioS, total, (t) => {
      const ataque = Math.min(1, t / ATAQUE_DO_PAD_S);
      const soltura = t > duracaoS ? Math.max(0, 1 - (t - duracaoS) / SOLTURA_DO_PAD_S) : 1;
      const onda =
        Math.sin(2 * Math.PI * f * t) +
        0.35 * Math.sin(2 * Math.PI * 2 * f * t) +
        0.12 * Math.sin(2 * Math.PI * 3 * f * t);
      return VOLUME.pad * ataque * soltura * onda;
    });
  }
}

function arpejo(buffer, inicioS, nota) {
  const f = frequencia(nota + 12);
  // Som de marimba: fundamental e harmônicos que somem mais depressa que ela.
  somar(buffer, inicioS, 0.6, (t) => {
    const onda =
      Math.sin(2 * Math.PI * f * t) +
      0.4 * Math.exp(-t / 0.05) * Math.sin(4 * Math.PI * f * t) +
      0.15 * Math.exp(-t / 0.03) * Math.sin(6 * Math.PI * f * t);
    return VOLUME.arpejo * Math.min(1, t / 0.004) * Math.exp(-t / 0.18) * onda;
  });
}

function baixo(buffer, inicioS, duracaoS, nota) {
  const f = frequencia(nota);
  somar(buffer, inicioS, duracaoS, (t) => {
    const envelope = Math.min(1, t / 0.01) * Math.exp(-t / (duracaoS * 0.8));
    return (
      VOLUME.baixo *
      envelope *
      (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t))
    );
  });
}

function bumbo(buffer, inicioS) {
  let fase = 0;
  somar(buffer, inicioS, 0.35, (t) => {
    fase += (45 + 80 * Math.exp(-t / 0.03)) / TAXA;
    return VOLUME.bumbo * Math.exp(-t / 0.11) * Math.sin(2 * Math.PI * fase);
  });
}

function chimbal(buffer, inicioS, ruido) {
  let anterior = 0;
  somar(buffer, inicioS, 0.08, (t) => {
    const atual = ruido();
    const agudo = atual - anterior;
    anterior = atual;
    return VOLUME.chimbal * Math.exp(-t / 0.018) * agudo;
  });
}

function caixa(buffer, inicioS, ruido) {
  somar(buffer, inicioS, 0.25, (t) => {
    const corpo = Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t / 0.05);
    return VOLUME.caixa * (ruido() * Math.exp(-t / 0.07) + 0.6 * corpo);
  });
}

/** O trecho que vale no instante `t`: o último que já começou. */
function trechoEm(trechos, t) {
  return trechos.filter((trecho) => trecho.inicioS <= t).at(-1) ?? trechos[0];
}

/** Um compasso inteiro: acorde, e as camadas que a intensidade do trecho liga. */
function tocarCompasso(buffer, inicioS, tempoS, acorde, intensidade, ruido) {
  pad(buffer, inicioS, tempoS * TEMPOS_POR_COMPASSO, acorde.notas);
  for (let colcheia = 0; colcheia < TEMPOS_POR_COMPASSO * 2; colcheia++) {
    const instante = inicioS + (colcheia * tempoS) / 2;
    const tempoForte = colcheia % 2 === 0;
    if (intensidade >= 1) arpejo(buffer, instante, acorde.notas[colcheia % acorde.notas.length]);
    if (intensidade >= 2 && tempoForte) baixo(buffer, instante, tempoS * 0.9, acorde.baixo);
    if (intensidade >= 2 && colcheia % 4 === 0) bumbo(buffer, instante);
    if (intensidade >= 3 && !tempoForte) chimbal(buffer, instante, ruido);
    if (intensidade >= 3 && colcheia % 4 === 2) caixa(buffer, instante, ruido);
  }
}

/**
 * Gera a trilha em `arquivo` (WAV). `trechos`: `[{ inicioS, bpm, intensidade }]`, em ordem;
 * `finalS`: onde o ritmo para e entra o acorde final; `duracaoS`: o tamanho do vídeo.
 */
export function gerarTrilha({ duracaoS, trechos, finalS, arquivo }) {
  const buffer = new Float32Array(Math.ceil(duracaoS * TAXA));
  const ruido = criarRuido(20_261_211);
  let instante = 0;
  let compasso = 0;
  while (instante < finalS) {
    const { bpm, intensidade } = trechoEm(trechos, instante);
    const tempoS = 60 / bpm;
    const acorde = PROGRESSAO[compasso % PROGRESSAO.length];
    tocarCompasso(buffer, instante, tempoS, acorde, intensidade, ruido);
    instante += tempoS * TEMPOS_POR_COMPASSO;
    compasso++;
  }
  pad(buffer, instante, DURACAO_DO_ACORDE_FINAL_S, ACORDE_FINAL.notas);
  baixo(buffer, instante, DURACAO_DO_ACORDE_FINAL_S, ACORDE_FINAL.baixo);
  bumbo(buffer, instante);
  writeFileSync(arquivo, comoWav(buffer));
}

/** PCM 16 bits mono, com cabeçalho RIFF. */
function comoWav(buffer) {
  const dados = Buffer.alloc(buffer.length * 2);
  const pico = buffer.reduce((maior, valor) => Math.max(maior, Math.abs(valor)), 0) || 1;
  // Folga no pico: o ffmpeg normaliza o volume depois.
  const ganho = 0.8 / pico;
  buffer.forEach((valor, i) => dados.writeInt16LE(Math.round(valor * ganho * 32_767), i * 2));
  const cabecalho = Buffer.alloc(44);
  cabecalho.write('RIFF', 0);
  cabecalho.writeUInt32LE(36 + dados.length, 4);
  cabecalho.write('WAVEfmt ', 8);
  cabecalho.writeUInt32LE(16, 16);
  cabecalho.writeUInt16LE(1, 20);
  cabecalho.writeUInt16LE(1, 22);
  cabecalho.writeUInt32LE(TAXA, 24);
  cabecalho.writeUInt32LE(TAXA * 2, 28);
  cabecalho.writeUInt16LE(2, 32);
  cabecalho.writeUInt16LE(16, 34);
  cabecalho.write('data', 36);
  cabecalho.writeUInt32LE(dados.length, 40);
  return Buffer.concat([cabecalho, dados]);
}

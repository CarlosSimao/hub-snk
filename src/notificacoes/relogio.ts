/**
 * Datas no fuso da máquina. A agenda do Sankhya e os lembretes falam do horário local
 * do usuário, e o backend roda na mesma máquina que ele — não há fuso a converter.
 */

function doisDigitos(valor: number): string {
  return String(valor).padStart(2, '0');
}

/** `YYYY-MM-DD` do dia local. */
export function dataIsoLocal(data: Date): string {
  return `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`;
}

/** `HH:mm` local. */
export function horaLocal(data: Date): string {
  return `${doisDigitos(data.getHours())}:${doisDigitos(data.getMinutes())}`;
}

/** `DD/MM/YYYY HH:mm` local, para mensagens. */
export function dataHoraLocal(data: Date): string {
  const dia = `${doisDigitos(data.getDate())}/${doisDigitos(data.getMonth() + 1)}/${data.getFullYear()}`;
  return `${dia} ${horaLocal(data)}`;
}

/** `YYYY-MM-DD HH:mm:ss` da agenda, lido como horário local. */
export function lerDataHoraDaAgenda(texto: string): Date {
  return new Date(texto.replace(' ', 'T'));
}

const DOMINGO = 0;
const SABADO = 6;

/**
 * Dia útil seguinte a `dia` (`YYYY-MM-DD`): pula só sábado e domingo — o HUB SNK não tem
 * calendário de feriados. Meio-dia local evita que a troca do horário de verão mude a data.
 */
export function proximoDiaUtil(dia: string): string {
  return diaUtilVizinho(dia, 1);
}

/** Dia útil anterior a `dia`, com a mesma regra do `proximoDiaUtil`. */
export function diaUtilAnterior(dia: string): string {
  return diaUtilVizinho(dia, -1);
}

function diaUtilVizinho(dia: string, passo: 1 | -1): string {
  const data = new Date(`${dia}T12:00:00`);
  do {
    data.setDate(data.getDate() + passo);
  } while (data.getDay() === DOMINGO || data.getDay() === SABADO);
  return dataIsoLocal(data);
}

const HORA_QUE_COMECA_A_COBRANCA = 8;
const HORA_QUE_TERMINA_A_COBRANCA = 18;

/** De segunda a sexta, das 08:00 às 17:59: o horário em que sai e-mail de cobrança. */
export function ehHorarioComercial(momento: Date): boolean {
  const diaDaSemana = momento.getDay();
  const hora = momento.getHours();
  return (
    diaDaSemana !== DOMINGO &&
    diaDaSemana !== SABADO &&
    hora >= HORA_QUE_COMECA_A_COBRANCA &&
    hora < HORA_QUE_TERMINA_A_COBRANCA
  );
}

/** Quando acaba o horário comercial do dia de `momento`: 18:00 local. */
export function fimDoHorarioComercial(momento: Date): Date {
  const fim = new Date(momento);
  fim.setHours(HORA_QUE_TERMINA_A_COBRANCA, 0, 0, 0);
  return fim;
}

/**
 * Feriados nacionais de data fixa (Leis 662/1949, 6.802/1980 e 14.759/2023), em `MM-DD`.
 * Carnaval e Corpus Christi não entram: são ponto facultativo.
 */
const FERIADOS_NACIONAIS_FIXOS = new Set([
  '01-01',
  '04-21',
  '05-01',
  '09-07',
  '10-12',
  '11-02',
  '11-15',
  '11-20',
  '12-25',
]);
const DIAS_DA_SEXTA_SANTA_ANTES_DA_PASCOA = 2;

/** Domingo de Páscoa do `ano` (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
function domingoDePascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia, 12);
}

/** Feriado nacional obrigatório em `dia` (`YYYY-MM-DD`): os de data fixa e a Sexta-feira Santa. */
export function ehFeriado(dia: string): boolean {
  if (FERIADOS_NACIONAIS_FIXOS.has(dia.slice('YYYY-'.length))) {
    return true;
  }
  const sextaSanta = domingoDePascoa(Number(dia.slice(0, 4)));
  sextaSanta.setDate(sextaSanta.getDate() - DIAS_DA_SEXTA_SANTA_ANTES_DA_PASCOA);
  return dataIsoLocal(sextaSanta) === dia;
}

/** Dia de calendário seguinte a `dia`, fim de semana incluído. */
export function diaSeguinte(dia: string): string {
  const data = new Date(`${dia}T12:00:00`);
  data.setDate(data.getDate() + 1);
  return dataIsoLocal(data);
}

/** Quantos dias úteis vão de `de` (exclusive) a `ate` (inclusive): sexta → segunda é 1. */
export function diasUteisEntre(de: string, ate: string): number {
  let quantidade = 0;
  for (let dia = proximoDiaUtil(de); dia <= ate; dia = proximoDiaUtil(dia)) {
    quantidade += 1;
  }
  return quantidade;
}

const MILISSEGUNDOS_POR_DIA = 24 * 60 * 60_000;

/** Dias corridos de `de` a `ate`: sexta → segunda são 3. Em UTC, sem horário de verão. */
export function diasEntre(de: string, ate: string): number {
  const emUtc = (dia: string) => Date.parse(`${dia}T00:00:00Z`);
  return Math.round((emUtc(ate) - emUtc(de)) / MILISSEGUNDOS_POR_DIA);
}

/**
 * O que cada tarefa do hub vira no Trello: nome, descrição, posição e etiquetas.
 *
 * O card leva no fim da descrição o marcador `hub:<id da tarefa>`. É ele, e não uma
 * tabela local, que liga card e tarefa: banco restaurado de backup, ou de outra máquina,
 * reencontra os cards em vez de duplicá-los.
 */
import type { ItemDaLista, ItemDoCadastro, TarefaDoKanban } from '../tiposDoKanban.ts';

/** Concluída há mais tempo que isto sai do board (arquivada) e fica só no hub. */
const DIAS_DA_CONCLUIDA_NO_BOARD = 30;
const MS_POR_DIA = 86_400_000;
/* O Trello aceita 16384 caracteres na descrição e recusa o card inteiro acima disso. */
const TAMANHO_MAXIMO_DA_DESCRICAO = 16_000;
/** Espaço entre posições: o Trello ordena por `pos` e aceita qualquer número positivo. */
const PASSO_DA_POSICAO = 1024;
export const NOME_DO_CHECKLIST = 'Checklist';
export const AVISO_DO_BOARD =
  'Espelho do HUB SNK. Cards, listas e etiquetas do HUB SNK são sobrescritos a cada ' +
  'publicação: o que mudar aqui volta ao que está no HUB SNK. Comentários e anexos ficam.';

const MARCADOR = /\bhub:(\d+)\s*$/;

const PRIORIDADES = [
  { chave: 'prioridade:alta', nome: 'Prioridade alta', cor: 'red', valor: 'alta' },
  { chave: 'prioridade:media', nome: 'Prioridade média', cor: 'yellow', valor: 'media' },
  { chave: 'prioridade:baixa', nome: 'Prioridade baixa', cor: 'green', valor: 'baixa' },
] as const;

const COR_DO_TIPO = 'blue';

export interface EtiquetaDesejada {
  chave: string;
  nome: string;
  cor: string;
}

export function nomeDoWorkspace(nomeDoCliente: string): string {
  return `HUB - ${nomeDoCliente}`;
}

export function posicaoNoTrello(indice: number): number {
  return (indice + 1) * PASSO_DA_POSICAO;
}

/** Texto longo demais é cortado antes do rodapé: o marcador nunca pode se perder. */
export function descricaoDoCard(tarefa: TarefaDoKanban): string {
  const rodape = `---\nPublicado pelo HUB SNK · hub:${tarefa.id}`;
  const partes = [tarefa.descricao];
  if (tarefa.criteriosDeAceite) {
    partes.push(`**Critérios de aceite**\n${tarefa.criteriosDeAceite}`);
  }
  const corpo = partes
    .filter(Boolean)
    .join('\n\n')
    .slice(0, TAMANHO_MAXIMO_DA_DESCRICAO - rodape.length - 2);
  return [corpo, rodape].filter(Boolean).join('\n\n');
}

/** A tarefa do card, pelo marcador; `null` em card que não foi o hub que criou. */
export function idDaTarefaNoCard(descricao: string): number | null {
  const achado = MARCADOR.exec(descricao);
  return achado ? Number(achado[1]) : null;
}

/** O Trello devolve a descrição com quebras e espaços do jeito dele: compara-se o conteúdo. */
export function mesmoTexto(um: string, outro: string): boolean {
  const normalizar = (texto: string) => texto.replace(/\r\n/g, '\n').trim();
  return normalizar(um) === normalizar(outro);
}

/** A concluída fica no board até 30 dias depois do último movimento. */
export function saiDoBoard(
  tarefa: TarefaDoKanban,
  colunaDasConcluidas: string,
  agora: Date,
): boolean {
  if (tarefa.estado !== colunaDasConcluidas) {
    return false;
  }
  const idade = agora.getTime() - new Date(tarefa.atualizadaEm).getTime();
  return idade > DIAS_DA_CONCLUIDA_NO_BOARD * MS_POR_DIA;
}

export function chaveDaPrioridade(tarefa: TarefaDoKanban): string {
  return PRIORIDADES.find((prioridade) => prioridade.valor === tarefa.prioridade)!.chave;
}

export function chaveDoTipo(tarefa: TarefaDoKanban): string {
  return tarefa.tipo ? `tipo:${tarefa.tipo}` : '';
}

/** As três prioridades, sempre, e só os tipos que alguma tarefa do board usa. */
export function etiquetasDesejadas(
  tarefas: TarefaDoKanban[],
  tipos: ItemDoCadastro[],
): EtiquetaDesejada[] {
  const usados = new Set(tarefas.map((tarefa) => tarefa.tipo));
  return [
    ...PRIORIDADES.map(({ chave, nome, cor }) => ({ chave, nome, cor })),
    ...tipos
      .filter((tipo) => usados.has(tipo.chave))
      .map((tipo) => ({ chave: `tipo:${tipo.chave}`, nome: tipo.nome, cor: COR_DO_TIPO })),
  ];
}

export function mesmaLista(
  doHub: ItemDaLista[],
  doTrello: { name: string; state: string; pos: number }[],
): boolean {
  const ordenados = [...doTrello].sort((um, outro) => um.pos - outro.pos);
  return (
    doHub.length === ordenados.length &&
    doHub.every(
      (item, indice) =>
        item.texto === ordenados[indice]!.name &&
        item.feito === (ordenados[indice]!.state === 'complete'),
    )
  );
}

/**
 * Peças comuns do padrão de status do painel: o botão que fica ocupado enquanto a ação
 * roda e a atualidade de uma verificação ("verificado às", "desatualizado desde").
 */

function doisDigitos(valor) {
  return String(valor).padStart(2, '0');
}

/** `HH:MM` no horário local. */
export function horaCurta(quando) {
  const data = new Date(quando);
  return `${doisDigitos(data.getHours())}:${doisDigitos(data.getMinutes())}`;
}

/**
 * Roda `acao` com o botão ocupado (`aria-busy` e `aria-disabled`) e, se vier, o rótulo
 * de andamento ("Salvando…"). Restaura o conteúdo original (ícones inclusive) no fim, com
 * sucesso ou erro, e devolve o resultado da ação. Botão ocupado ou desabilitado não roda
 * de novo: é o que impede o clique duplo, inclusive pelo Enter de um formulário.
 *
 * Sem `disabled` de propósito: o Chromium tira o foco do botão desabilitado, e quem usa o
 * teclado perderia o lugar a cada salvar.
 */
export async function comBotaoOcupado(botao, rotuloEmAndamento, acao) {
  if (botao.disabled || botao.getAttribute('aria-busy') === 'true') return undefined;
  botao.setAttribute('aria-busy', 'true');
  botao.setAttribute('aria-disabled', 'true');
  const conteudoOriginal = [...botao.childNodes];
  if (rotuloEmAndamento) botao.textContent = rotuloEmAndamento;
  try {
    return await acao();
  } finally {
    if (rotuloEmAndamento) botao.replaceChildren(...conteudoOriginal);
    botao.removeAttribute('aria-busy');
    botao.removeAttribute('aria-disabled');
  }
}

/**
 * Atualidade de uma verificação feita em `verificadoEm`: `title` com a hora e, passado
 * `validadeMs`, o aviso "desatualizado desde HH:MM" para o selo mostrar junto do último
 * estado conhecido. Sem verificação ainda, tudo vazio.
 */
export function atualidadeDaVerificacao(verificadoEm, validadeMs, agora = Date.now()) {
  if (!verificadoEm) return { desatualizado: false, title: '', aviso: '' };
  const instante = new Date(verificadoEm).getTime();
  const desatualizado = agora - instante > validadeMs;
  return {
    desatualizado,
    title: `Verificado às ${horaCurta(instante)}`,
    aviso: desatualizado ? `desatualizado desde ${horaCurta(instante)}` : '',
  };
}

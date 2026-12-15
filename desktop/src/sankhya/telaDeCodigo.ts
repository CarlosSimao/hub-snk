/**
 * Reconhece a tela que pede o segundo fator: o código enviado por e-mail do Sankhya ID
 * ("Confirme sua identidade") e o do app autenticador do Sankhya Pass. O HUB SNK para
 * nela: o código é sempre do usuário.
 *
 * Pelo texto, e não por seletor: o Sankhya ID monta a tela com componentes cujos campos
 * nem o `document.querySelectorAll('input')` enxerga. O texto é lido também dentro das
 * shadow roots abertas e dos iframes da mesma origem, só o visível, e sem `<script>`, onde
 * a tradução da própria tela poderia estar escrita sem a tela estar à vista.
 */

export const TEXTO_DA_TELA_DE_CODIGO =
  /confirme sua identidade|c[oó]digo de verifica[cç][aã]o|informe o c[oó]digo|reenviar c[oó]digo/i;

/** `true` quando o texto é o da tela do código. Separada do script para os testes. */
export function ehTextoDeTelaDeCodigo(texto: string): boolean {
  return TEXTO_DA_TELA_DE_CODIGO.test(texto);
}

/**
 * Trecho de script que define na página uma função, `true` quando o texto visível casa com o
 * padrão. Vai dentro dos scripts que já leem a tela (o preenchimento do login), para eles
 * pararem na tela do código, e na leitura da senha recusada.
 *
 * Por padrão os textos são lidos juntos, porque a tela do código pode partir a frase em vários
 * elementos. `textoPorTexto` lê cada um sozinho: juntos, um aviso e o rótulo do campo ao lado
 * formariam uma frase que a tela não mostra.
 */
export function trechoTelaMostra(
  nome: string,
  padrao: RegExp = TEXTO_DA_TELA_DE_CODIGO,
  textoPorTexto = false,
): string {
  return `
    const ${nome} = () => {
      const padrao = new RegExp(${JSON.stringify(padrao.source)}, 'i');
      const textos = [];
      const visitar = (raiz) => {
        const caminhante = (raiz.ownerDocument || raiz).createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
        for (let no = caminhante.nextNode(); no; no = caminhante.nextNode()) {
          const pai = no.parentElement;
          if (!pai || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(pai.tagName)) continue;
          if (pai.getClientRects().length) textos.push(no.nodeValue);
        }
        for (const el of raiz.querySelectorAll('*')) {
          for (const atributo of ['placeholder', 'aria-label', 'label']) {
            const valor = el.getAttribute(atributo);
            if (valor && el.getClientRects().length) textos.push(valor);
          }
          if (el.shadowRoot) visitar(el.shadowRoot);
          if (el.tagName === 'IFRAME') {
            try {
              if (el.contentDocument) visitar(el.contentDocument);
            } catch (e) {
              // Iframe de outra origem: não há o que ler dele daqui.
            }
          }
        }
      };
      visitar(document);
      return ${textoPorTexto ? 'textos.some((texto) => padrao.test(texto))' : "padrao.test(textos.join(' '))"};
    };
  `;
}

/** Script completo: `true` quando a página mostra a tela do código. */
export function scriptEhTelaDeCodigo(): string {
  return `(() => {
    try {
      ${trechoTelaMostra('ehTelaDeCodigo')}
      return ehTelaDeCodigo();
    } catch (e) {
      return false;
    }
  })()`;
}

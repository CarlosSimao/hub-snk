/**
 * Borrão das telas de terceiros (SankhyaOm e Experience) nos vídeos do site.
 *
 * O borrão é aplicado na própria página, antes do primeiro quadro: `borrarTerceiros` põe
 * `instalarBorrao` como primeiro script do HTML de todo documento dos hosts de terceiros
 * (por rota), e também nas páginas já abertas. O script de início do Playwright
 * (`addInitScript`) não basta: o iframe em que o SankhyaOm abre cada tela reaproveita a
 * `Window` do `about:blank` inicial, e o Chromium não roda o script de novo nessa navegação. Cada nó de texto marca o elemento que o contém, e o CSS deixa esse texto
 * transparente com uma sombra borrada. Também saem borrados os valores de campo, imagens e
 * canvas. Continua legível o que é estrutura da tela: rótulos, botões, títulos, abas,
 * menus e cabeçalho de grade. Nenhum dado é lido nem trocado: ele só não fica legível.
 *
 * A marca vai no pai direto do texto, e não em todo elemento: o `text-shadow` é herdado, e
 * aplicado em tudo ele borraria também o rótulo dentro de um contêiner. O erro possível é o
 * inverso (um rótulo dentro de um elemento de dado sai borrado), que é o lado seguro.
 *
 * As raízes de shadow DOM recebem o mesmo tratamento, menos as do HUB SNK (o Inspetor e a
 * camada da gravação, `hub-snk-*`), que precisam ficar legíveis.
 */

/** Hosts que recebem o borrão: a base local (`localhost`) e os sistemas da Sankhya. */
export const HOSTS_DE_TERCEIROS = [
  'localhost',
  'experience.sankhya.com.br',
  'login.sankhya.com.br',
  'pass.snk.services',
  'skw.sankhya.com.br',
];

/**
 * O que continua legível. Cuidado ao aumentar: um seletor largo demais deixa dado à
 * mostra. A cada tela nova, conferir na folha de contato.
 */
const ESTRUTURA = [
  'label',
  'button',
  'h1',
  'h2',
  'h3',
  'h4',
  'legend',
  'th',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="columnheader"]',
  '.ag-header-cell-text',
  '.breadcrumbs',
];

/**
 * Página em que só os valores de campo e as imagens saem borrados: o `system.jsp` do
 * SankhyaOm é a moldura (logo, guias das telas, busca do menu), sem dado de cliente. As
 * telas abrem em iframes, que têm o borrão inteiro.
 */
const PAGINAS_SO_DE_ESTRUTURA = [/^\/mge\/system\.jsp$/];

const SOMBRA = '0 0 10px rgba(90, 90, 90, 0.95)';

const CSS_DO_TEXTO_BORRADO = `
[data-hub-borrado] {
  color: transparent !important;
  -webkit-text-fill-color: transparent !important;
  text-shadow: ${SOMBRA} !important;
}
:is(svg, text, tspan)[data-hub-borrado] { filter: blur(6px) !important; }
`;

const CSS_DOS_CAMPOS_E_IMAGENS = `
input:not([type="button"], [type="submit"], [type="reset"], [type="checkbox"], [type="radio"]),
textarea, select, [contenteditable=""], [contenteditable="true"] {
  color: transparent !important;
  -webkit-text-fill-color: transparent !important;
  text-shadow: ${SOMBRA} !important;
  caret-color: transparent !important;
}
::placeholder { text-shadow: none !important; color: #8a8a8a !important; -webkit-text-fill-color: #8a8a8a !important; }
:is(img, canvas, video, picture, object, embed) { filter: blur(14px) !important; }
`;

/**
 * Roda dentro da página (por isso autocontido). Recebe a configuração como argumento,
 * porque `addInitScript` serializa a função.
 */
export function instalarBorrao({ hosts, estrutura, paginasSoDeEstrutura, cssTexto, cssCampos }) {
  // Pode chegar duas vezes ao mesmo documento (rota e página já aberta): uma basta.
  if (!hosts.includes(location.hostname) || document.__hubSnkBorrao) return;
  document.__hubSnkBorrao = true;
  const soEstrutura = paginasSoDeEstrutura.some((padrao) =>
    new RegExp(padrao).test(location.pathname),
  );
  const css = soEstrutura ? cssCampos : cssCampos + cssTexto;
  const ATRIBUTO = 'data-hub-borrado';
  const PREFIXO_DO_HUB = 'HUB-SNK-';
  const seletorLegivel = estrutura.join(', ');

  function aplicarEstilo(raiz) {
    const folha = new CSSStyleSheet();
    folha.replaceSync(css);
    raiz.adoptedStyleSheets = [...raiz.adoptedStyleSheets, folha];
  }

  function marcarTexto(texto) {
    const pai = texto.parentElement;
    if (!pai || pai.hasAttribute(ATRIBUTO) || !texto.data.trim()) return;
    if (pai.closest(seletorLegivel)) return;
    pai.setAttribute(ATRIBUTO, '');
  }

  function marcarArvore(no) {
    if (no.nodeType === Node.TEXT_NODE) {
      marcarTexto(no);
      return;
    }
    if (no.nodeType !== Node.ELEMENT_NODE && no.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    const percurso = document.createTreeWalker(no, NodeFilter.SHOW_TEXT);
    while (percurso.nextNode()) marcarTexto(percurso.currentNode);
  }

  function observar(raiz) {
    new MutationObserver((mudancas) => {
      for (const mudanca of mudancas) {
        if (mudanca.type === 'characterData') marcarTexto(mudanca.target);
        for (const no of mudanca.addedNodes) marcarArvore(no);
      }
    }).observe(raiz, { childList: true, subtree: true, characterData: true });
    marcarArvore(raiz);
  }

  const anexarSombraOriginal = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (...argumentos) {
    const raiz = anexarSombraOriginal.apply(this, argumentos);
    if (!this.tagName.startsWith(PREFIXO_DO_HUB)) {
      aplicarEstilo(raiz);
      if (!soEstrutura) observar(raiz);
    }
    return raiz;
  };

  /** Sombras criadas antes desta instalação (documento já aberto): o patch não as viu. */
  function borrarSombrasExistentes(raiz) {
    for (const elemento of raiz.querySelectorAll('*')) {
      if (!elemento.shadowRoot || elemento.tagName.startsWith(PREFIXO_DO_HUB)) continue;
      aplicarEstilo(elemento.shadowRoot);
      if (!soEstrutura) observar(elemento.shadowRoot);
      borrarSombrasExistentes(elemento.shadowRoot);
    }
  }

  aplicarEstilo(document);
  if (!soEstrutura) observar(document);
  borrarSombrasExistentes(document);
}

/** Argumento de `instalarBorrao` com a configuração deste módulo. */
export const CONFIGURACAO_DO_BORRAO = {
  hosts: HOSTS_DE_TERCEIROS,
  estrutura: ESTRUTURA,
  paginasSoDeEstrutura: PAGINAS_SO_DE_ESTRUTURA.map((padrao) => padrao.source),
  cssTexto: CSS_DO_TEXTO_BORRADO,
  cssCampos: CSS_DOS_CAMPOS_E_IMAGENS,
};

/** Fora do ASCII vira \\uXXXX: o script entra em HTML de qualquer codificação. */
const SCRIPT_DO_BORRAO =
  `<script>(${instalarBorrao})(${JSON.stringify(CONFIGURACAO_DO_BORRAO)});</script>`.replace(
    /[^\x00-\x7f]/g,
    (caractere) => `\\u${caractere.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
const CABECALHOS_QUE_A_INJECAO_INVALIDA = [
  'content-length',
  'content-encoding',
  'content-security-policy',
];

/** O HTML com o script logo depois do `<head>` (ou do `<html>`), sem mexer na codificação. */
function injetarNoHtml(corpo) {
  const texto = corpo.toString('latin1');
  const abertura = /<head[^>]*>/i.exec(texto) ?? /<html[^>]*>/i.exec(texto);
  const posicao = abertura ? abertura.index + abertura[0].length : 0;
  return Buffer.from(texto.slice(0, posicao) + SCRIPT_DO_BORRAO + texto.slice(posicao), 'latin1');
}

/**
 * Intercepta, na fase de resposta, os documentos HTML dos hosts de terceiros da página e
 * entrega o HTML com o borrão. É o próprio Chromium que faz a requisição, com os cookies da
 * partição da guia: o `route.fetch` do Playwright refaria a requisição sem eles, e o login
 * do SankhyaOm não passaria.
 */
async function interceptarDocumentos(contexto, pagina) {
  const sessao = await contexto.newCDPSession(pagina);
  sessao.on('Fetch.requestPaused', async (pausa) => {
    const { requestId, responseStatusCode: status, responseHeaders: cabecalhos = [] } = pausa;
    const tipo = cabecalhos.find((c) => c.name.toLowerCase() === 'content-type')?.value ?? '';
    try {
      if (!status || status >= 300 || !tipo.includes('html')) {
        await sessao.send('Fetch.continueRequest', { requestId });
        return;
      }
      const { body, base64Encoded } = await sessao.send('Fetch.getResponseBody', { requestId });
      const corpo = Buffer.from(body, base64Encoded ? 'base64' : 'latin1');
      await sessao.send('Fetch.fulfillRequest', {
        requestId,
        responseCode: status,
        responseHeaders: cabecalhos.filter(
          (c) => !CABECALHOS_QUE_A_INJECAO_INVALIDA.includes(c.name.toLowerCase()),
        ),
        body: injetarNoHtml(corpo).toString('base64'),
      });
    } catch (erro) {
      // Página que navegou ou fechou no meio: o pedido já não existe.
      console.warn(`  borrão: ${erro.message}`);
    }
  });
  await sessao.send('Fetch.enable', {
    patterns: HOSTS_DE_TERCEIROS.map((host) => ({
      urlPattern: `*://${host}*`,
      resourceType: 'Document',
      requestStage: 'Response',
    })),
  });
}

/**
 * Liga o borrão em todo o contexto do aplicativo: páginas novas e as já abertas. O script de
 * início cobre o primeiro documento de uma guia nova, antes de a interceptação dela ligar.
 */
export async function borrarTerceiros(contexto) {
  await contexto.addInitScript(instalarBorrao, CONFIGURACAO_DO_BORRAO);
  contexto.on('page', (pagina) => interceptarDocumentos(contexto, pagina).catch(() => {}));
  for (const pagina of contexto.pages()) {
    await interceptarDocumentos(contexto, pagina);
    // Documento de terceiro carregado antes do borrão: recarregado, nasce já borrado. Só
    // instalar no documento aberto não basta (a lista do Experience saiu legível assim).
    if (ehDeTerceiro(pagina.url())) await pagina.reload().catch(() => {});
    for (const frame of pagina.frames()) {
      await frame.evaluate(instalarBorrao, CONFIGURACAO_DO_BORRAO).catch(() => {});
    }
  }
}

function ehDeTerceiro(url) {
  return URL.canParse(url) && HOSTS_DE_TERCEIROS.includes(new URL(url).hostname);
}

/** Endereços (sem a query) dos frames de terceiros abertos que estão sem o borrão. */
export async function framesSemBorrao(contexto) {
  const faltando = [];
  for (const pagina of contexto.pages()) {
    for (const frame of pagina.frames()) {
      if (!ehDeTerceiro(frame.url())) continue;
      const borrado = await frame
        .evaluate(() => document.__hubSnkBorrao === true)
        .catch(() => null);
      // `null`: o frame saiu no meio da leitura, não há documento para conferir.
      if (borrado === false) faltando.push(frame.url().split('?')[0]);
    }
  }
  return faltando;
}

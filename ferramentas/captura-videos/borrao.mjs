/**
 * Borrão de tudo o que não é do HUB SNK nos vídeos do site: SankhyaOm, Experience, Sankhya
 * Pass e qualquer outra página ou iframe que apareça.
 *
 * Regra: borra toda página cuja origem não seja do HUB. São do HUB a origem do Painel, as
 * páginas `file:` do aplicativo e as páginas fictícias (hosts `.example`, `.test`,
 * `.invalid` e os que o roteiro declarar em `hostsFicticios`). Frames sem host próprio
 * (`about:blank`, `srcdoc`, `blob:`, `data:`) valem pela origem que herdam: dentro de uma
 * página de terceiro, são borrados.
 *
 * Como o borrão chega antes do primeiro quadro, em camadas:
 * - script de início do Playwright (`addInitScript`): todo documento novo de toda página,
 *   inclusive a primeira carga de guia nova e de popup, porque o Playwright só solta a
 *   página depois de instalar o script;
 * - o mesmo script como primeiro do `<head>` de cada documento HTML, pelo `Fetch` do CDP na
 *   fase de resposta. Cobre o iframe em que o SankhyaOm abre cada tela: ele reaproveita a
 *   `Window` do `about:blank` inicial, e o Chromium não roda o script de início de novo;
 *   A corrida com página nova (popup, guia) fica coberta pelo script de início na primeira
 *   carga. Uma rota no contexto para segurar a navegação foi tentada e retirada: ela passava
 *   cada pedido de terceiro pelo Node, desligava o cache e deixava a gravação inteira lenta;
 * - a vigilância (`vigiarBorrao`): a cada frame anexado ou navegado, e num ciclo curto,
 *   confere se o documento está borrado. Se não estiver, borra na hora e, se já havia texto
 *   na tela durante a gravação, registra a falha: a gravação inteira é descartada.
 *
 * O que sai borrado: o texto (marca no pai direto de cada nó de texto), os valores de campo,
 * imagens, canvas, vídeo e imagens de fundo. Fica legível a estrutura da tela (`ESTRUTURA`:
 * rótulos, botões, títulos, abas, menus) e a tela Flex do Ruffle, aberta vazia. As
 * propriedades vão também em `style` inline com `!important`, porque o estilo inline com
 * `!important` da própria página venceria a folha adotada. Nenhum dado é lido
 * nem trocado: ele só não fica legível.
 *
 * As raízes de shadow DOM recebem o mesmo tratamento, menos as do HUB SNK (o Inspetor e a
 * camada da gravação, `hub-snk-*`) e a do Ruffle, que precisam ficar legíveis.
 */

/** Hosts reservados para exemplo (RFC 2606): nunca são de um sistema real. */
const SUFIXOS_FICTICIOS = ['.example', '.test', '.invalid'];

/**
 * O que continua legível: a estrutura da tela (rótulos, botões, títulos, abas, menus,
 * breadcrumbs e cabeçalho de grade), no estilo aprovado pelo usuário. Vale o texto dentro
 * destes elementos, em qualquer nível. Dado, nome do usuário e da empresa e texto de
 * registro não estão em nenhum deles e saem borrados. Cuidado ao aumentar: um seletor
 * largo demais deixa dado à mostra; a cada tela nova, conferir em resolução cheia.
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
  // SankhyaOm: título da guia da tela aberta e os títulos da lista de telas da busca.
  '.AppItem-center',
  '.HistoryTitle',
];

/**
 * A tela Flex desenhada pelo Ruffle sai sem borrão (decisão do usuário): o roteiro a abre
 * vazia, sem pesquisar nem carregar registro. Só o elemento do Ruffle e o que está dentro
 * dele ficam de fora; o resto do SankhyaOm segue as regras.
 */
const PREFIXO_DO_RUFFLE = 'RUFFLE-';

const SOMBRA = '0 0 10px rgba(90, 90, 90, 0.95)';
const BORRAO_DE_IMAGEM = 'blur(14px)';
/**
 * Varredura das imagens de fundo, sob demanda (folha de estilo nova, `load`), com este
 * atraso para juntar os pedidos. Uma varredura periódica, com `getComputedStyle` em todos
 * os elementos, travava a tela Flex do Ruffle durante a gravação.
 */
const ATRASO_DA_VARREDURA_MS = 300;
/** Varreduras de segurança depois da instalação, para folhas que chegam sem evento. */
const VARREDURAS_DE_SEGURANCA_MS = [1500, 5000];
/** Prazo de cada conferência de frame: sem resposta, fica para a próxima varredura. */
const PRAZO_DA_CONFERENCIA_MS = 3000;
const comPrazo = (promessa) =>
  Promise.race([
    promessa,
    new Promise((pronto) => setTimeout(() => pronto(null), PRAZO_DA_CONFERENCIA_MS)),
  ]);
/** Ciclo da conferência de fora, em todos os frames. */
const VARREDURA_DOS_FRAMES_MS = 2000;

const CSS_DO_BORRAO = `
[data-hub-borrado] {
  color: transparent !important;
  -webkit-text-fill-color: transparent !important;
  text-shadow: ${SOMBRA} !important;
}
:is(svg, text, tspan)[data-hub-borrado] { filter: blur(6px) !important; }
input:not([type="button"], [type="submit"], [type="reset"], [type="checkbox"], [type="radio"]),
textarea, select, [contenteditable=""], [contenteditable="true"] {
  color: transparent !important;
  -webkit-text-fill-color: transparent !important;
  text-shadow: ${SOMBRA} !important;
  caret-color: transparent !important;
}
::placeholder { text-shadow: none !important; color: #8a8a8a !important; -webkit-text-fill-color: #8a8a8a !important; }
:is(img, canvas, video, picture, object, embed, [data-hub-fundo-borrado]):not(embed[type*="flash" i], object[type*="flash" i], embed[src*=".swf" i], object[data*=".swf" i]) { filter: ${BORRAO_DE_IMAGEM} !important; }
`;

/**
 * Roda dentro da página (por isso autocontido: o Playwright serializa a função). Com
 * `modo: 'instalar'` borra o documento; com `modo: 'estado'` só diz se ele precisa de borrão,
 * se já tem e se há texto na tela.
 */
export function borraoNaPagina(configuracao) {
  const { modo = 'instalar', origensDoHub, hostsFicticios, sufixosFicticios } = configuracao;

  function origemEfetiva() {
    if (location.protocol === 'file:') return 'file:';
    if (self.origin && self.origin !== 'null') return self.origin;
    // `data:` e afins têm origem opaca: vale a do frame que os contém.
    const ancestrais = [...(location.ancestorOrigins ?? [])].filter((o) => o !== 'null');
    return ancestrais[0] ?? 'null';
  }

  function precisaDeBorrao() {
    const origem = origemEfetiva();
    if (origem.startsWith('file:') || origensDoHub.includes(origem)) return false;
    const host = URL.canParse(origem) ? new URL(origem).hostname : '';
    if (hostsFicticios.includes(host)) return false;
    return !sufixosFicticios.some((sufixo) => host.endsWith(sufixo));
  }

  if (modo === 'estado') {
    return {
      precisa: precisaDeBorrao(),
      borrado: document.__hubSnkBorrao === true,
      // `textContent`, e não `innerText`: este forçaria um layout a cada conferência.
      temTexto: (document.body?.textContent ?? '').trim().length > 0,
    };
  }
  // Pode chegar mais de uma vez ao mesmo documento (rota, script de início, vigia).
  if (!precisaDeBorrao() || document.__hubSnkBorrao) return undefined;
  document.__hubSnkBorrao = true;

  const { estrutura, css, sombra, borraoDeImagem, prefixoDoRuffle } = configuracao;
  const { atrasoDaVarreduraMs, varredurasDeSegurancaMs } = configuracao;
  const MARCA_DO_TEXTO = 'data-hub-borrado';
  const MARCA_DO_FUNDO = 'data-hub-fundo-borrado';
  const PREFIXO_DO_HUB = 'HUB-SNK-';
  const seletorLegivel = estrutura.join(', ');
  const SELETOR_DE_CAMPO =
    'input:not([type="button"], [type="submit"], [type="reset"], [type="checkbox"], [type="radio"]), textarea, select, [contenteditable=""], [contenteditable="true"]';
  const SELETOR_DE_IMAGEM = 'img, canvas, video, picture, object, embed';
  /** O Flash que o Ruffle vai desenhar: fica sem borrão, como a tela Flex. */
  const SELETOR_DO_FLASH =
    'embed[type*="flash" i], object[type*="flash" i], embed[src*=".swf" i], object[data*=".swf" i]';
  const TEXTO_BORRADO = {
    color: 'transparent',
    '-webkit-text-fill-color': 'transparent',
    'text-shadow': sombra,
  };
  const IMAGEM_BORRADA = { filter: borraoDeImagem };
  const raizes = new Set();

  function aplicarEstilo(raiz) {
    const folha = new CSSStyleSheet();
    folha.replaceSync(css);
    raiz.adoptedStyleSheets = [...raiz.adoptedStyleSheets, folha];
  }

  /** Inline com `!important`: vence até o `style` inline com `!important` da página. */
  function fixar(elemento, propriedades) {
    for (const [nome, valor] of Object.entries(propriedades)) {
      const atual = elemento.style.getPropertyValue(nome);
      if (atual === valor && elemento.style.getPropertyPriority(nome) === 'important') continue;
      elemento.style.setProperty(nome, valor, 'important');
    }
  }

  /** O que não leva borrão: a camada do HUB e a tela Flex do Ruffle. */
  function semBorrao(elemento) {
    if (
      elemento.tagName.startsWith(PREFIXO_DO_HUB) ||
      elemento.tagName.startsWith(prefixoDoRuffle)
    ) {
      return true;
    }
    return Boolean(
      elemento.closest('[class^="hub-snk"], ruffle-player, ruffle-object, ruffle-embed'),
    );
  }

  function marcarTexto(texto) {
    const pai = texto.parentElement;
    if (!pai || !texto.data.trim() || semBorrao(pai)) return;
    if (pai.closest(seletorLegivel)) return;
    pai.setAttribute(MARCA_DO_TEXTO, '');
    fixar(pai, TEXTO_BORRADO);
  }

  function temImagemDeFundo(elemento) {
    return getComputedStyle(elemento).backgroundImage.includes('url(');
  }

  function borrarElemento(elemento) {
    // O Ruffle copia os atributos do `<embed>`/`<object>` original, inclusive um `style`
    // com borrão posto antes da troca: no elemento dele, o filtro sai.
    if (elemento.tagName.startsWith(prefixoDoRuffle)) {
      // Só quando há o que tirar: mexer no `style` gera nova mutação e repetiria isto em laço.
      if (elemento.style.getPropertyValue('filter')) elemento.style.removeProperty('filter');
      if (elemento.hasAttribute(MARCA_DO_FUNDO)) elemento.removeAttribute(MARCA_DO_FUNDO);
      return;
    }
    if (semBorrao(elemento) || elemento.matches(SELETOR_DO_FLASH)) return;
    if (elemento.matches(SELETOR_DE_CAMPO)) fixar(elemento, TEXTO_BORRADO);
    if (elemento.matches(SELETOR_DE_IMAGEM)) fixar(elemento, IMAGEM_BORRADA);
    if (elemento.hasAttribute(MARCA_DO_TEXTO)) fixar(elemento, TEXTO_BORRADO);
    if (!elemento.hasAttribute(MARCA_DO_FUNDO)) conferirFundoDepois(elemento);
  }

  // Imagem de fundo: conferida em lote, primeiro todas as leituras (`getComputedStyle`) e
  // depois as escritas. Intercaladas, cada leitura forçaria um recálculo de estilo, e a
  // página (e a gravação inteira) ficava lenta.
  const fundosPendentes = new Set();
  let fundosAgendados = false;
  function jaBorrado(elemento) {
    return (
      elemento.hasAttribute(MARCA_DO_TEXTO) ||
      elemento.hasAttribute(MARCA_DO_FUNDO) ||
      elemento.matches(SELETOR_DE_CAMPO) ||
      elemento.matches(SELETOR_DE_IMAGEM)
    );
  }

  function conferirFundoDepois(elemento) {
    fundosPendentes.add(elemento);
    if (fundosAgendados) return;
    fundosAgendados = true;
    setTimeout(conferirFundos, atrasoDaVarreduraMs);
  }
  function conferirFundos() {
    fundosAgendados = false;
    const comFundo = [...fundosPendentes].filter(
      (elemento) =>
        elemento.isConnected &&
        !elemento.hasAttribute(MARCA_DO_FUNDO) &&
        temImagemDeFundo(elemento),
    );
    fundosPendentes.clear();
    for (const elemento of comFundo) {
      elemento.setAttribute(MARCA_DO_FUNDO, '');
      fixar(elemento, IMAGEM_BORRADA);
    }
  }

  function marcarArvore(no) {
    if (no.nodeType === Node.TEXT_NODE) {
      marcarTexto(no);
      return;
    }
    // O próprio `document` entra: instalado num documento já carregado, o texto que já
    // estava na tela também precisa da marca (antes ele ficava de fora).
    const tiposDeRaiz = [Node.ELEMENT_NODE, Node.DOCUMENT_FRAGMENT_NODE, Node.DOCUMENT_NODE];
    if (!tiposDeRaiz.includes(no.nodeType)) return;
    if (no.nodeType === Node.ELEMENT_NODE) borrarElemento(no);
    const percurso = document.createTreeWalker(no, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    while (percurso.nextNode()) {
      const atual = percurso.currentNode;
      if (atual.nodeType === Node.TEXT_NODE) marcarTexto(atual);
      else borrarElemento(atual);
    }
  }

  function observar(raiz) {
    raizes.add(raiz);
    new MutationObserver((mudancas) => {
      for (const mudanca of mudancas) {
        if (mudanca.type === 'characterData') marcarTexto(mudanca.target);
        // A página reescreveu o `style` de um elemento já borrado: reaplica o borrão. Só
        // nesses: observar toda troca de estilo e de classe deixava a gravação lenta.
        if (mudanca.type === 'attributes' && jaBorrado(mudanca.target)) {
          borrarElemento(mudanca.target);
        }
        for (const no of mudanca.addedNodes) marcarArvore(no);
      }
    }).observe(raiz, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['style'],
    });
    marcarArvore(raiz);
  }

  function borrarRaiz(raiz) {
    aplicarEstilo(raiz);
    observar(raiz);
  }

  const anexarSombraOriginal = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (...argumentos) {
    const raiz = anexarSombraOriginal.apply(this, argumentos);
    if (!semBorrao(this)) borrarRaiz(raiz);
    return raiz;
  };

  /** Sombras criadas antes desta instalação (documento já aberto): o patch não as viu. */
  function borrarSombrasExistentes(raiz) {
    for (const elemento of raiz.querySelectorAll('*')) {
      if (!elemento.shadowRoot || semBorrao(elemento)) continue;
      if (raizes.has(elemento.shadowRoot)) continue;
      borrarRaiz(elemento.shadowRoot);
      borrarSombrasExistentes(elemento.shadowRoot);
    }
  }

  borrarRaiz(document);
  borrarSombrasExistentes(document);
  // Imagem de fundo que chega por folha de estilo nova não gera mutação no elemento: varre
  // de novo quando uma folha entra ou termina de carregar, e no `load` da página.
  let varreduraAgendada = false;
  function agendarVarredura() {
    if (varreduraAgendada) return;
    varreduraAgendada = true;
    setTimeout(() => {
      varreduraAgendada = false;
      for (const raiz of raizes) {
        for (const elemento of raiz.querySelectorAll('*')) borrarElemento(elemento);
      }
      borrarSombrasExistentes(document);
    }, atrasoDaVarreduraMs);
  }
  document.addEventListener(
    'load',
    (evento) => {
      if (evento.target?.matches?.('link[rel~="stylesheet" i]')) agendarVarredura();
    },
    true,
  );
  new MutationObserver((mudancas) => {
    const folhaNova = mudancas.some((mudanca) =>
      [...mudanca.addedNodes].some((no) => no.matches?.('style, link[rel~="stylesheet" i]')),
    );
    if (folhaNova) agendarVarredura();
  }).observe(document, { childList: true, subtree: true });
  addEventListener('load', agendarVarredura);
  for (const atraso of varredurasDeSegurancaMs) setTimeout(agendarVarredura, atraso);
  return undefined;
}

/**
 * Configuração de `borraoNaPagina`. `origensDoHub`: a origem do Painel (`http://127.0.0.1:
 * <porta>`); `hostsFicticios`: hosts que o roteiro serve com páginas fictícias.
 */
export function configurarBorrao({ origensDoHub = [], hostsFicticios = [] } = {}) {
  return {
    origensDoHub,
    hostsFicticios,
    sufixosFicticios: SUFIXOS_FICTICIOS,
    estrutura: ESTRUTURA,
    prefixoDoRuffle: PREFIXO_DO_RUFFLE,
    css: CSS_DO_BORRAO,
    sombra: SOMBRA,
    borraoDeImagem: BORRAO_DE_IMAGEM,
    atrasoDaVarreduraMs: ATRASO_DA_VARREDURA_MS,
    varredurasDeSegurancaMs: VARREDURAS_DE_SEGURANCA_MS,
  };
}

/** O mesmo critério de `borraoNaPagina`, do lado de fora, pela URL do pedido. */
export function urlDoHub(url, configuracao) {
  if (!URL.canParse(url)) return true;
  const { protocol, origin, hostname } = new URL(url);
  if (protocol === 'file:' || protocol === 'devtools:') return true;
  if (configuracao.origensDoHub.includes(origin)) return true;
  if (configuracao.hostsFicticios.includes(hostname)) return true;
  return configuracao.sufixosFicticios.some((sufixo) => hostname.endsWith(sufixo));
}

/** Fora do ASCII vira \uXXXX: o script entra em HTML de qualquer codificação. */
function scriptDoBorrao(configuracao) {
  return `<script>(${borraoNaPagina})(${JSON.stringify(configuracao)});</script>`.replace(
    /[^\x00-\x7f]/g,
    (caractere) => `\\u${caractere.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

const CABECALHOS_QUE_A_INJECAO_INVALIDA = [
  'content-length',
  'content-encoding',
  'content-security-policy',
];
/** `<head>` e `<html>` de verdade: `<header>` e `<html-...>` não contam. */
const ABERTURA_DO_HEAD = /<head(?:\s[^>]*)?>/i;
const ABERTURA_DO_HTML = /<html(?:\s[^>]*)?>/i;
/** CSP por `<meta>`: bloquearia o script injetado, como o cabeçalho que já sai da resposta. */
const CSP_POR_META = /<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi;

/** O HTML sem CSP por meta e com o script logo depois do `<head>` (ou do `<html>`). */
export function injetarNoHtml(corpo, script) {
  const original = corpo.toString('latin1');
  const texto = original.replace(CSP_POR_META, '');
  if (texto !== original) console.warn('  borrão: CSP por <meta> retirado do documento');
  const abertura = ABERTURA_DO_HEAD.exec(texto) ?? ABERTURA_DO_HTML.exec(texto);
  const posicao = abertura ? abertura.index + abertura[0].length : 0;
  return Buffer.from(texto.slice(0, posicao) + script + texto.slice(posicao), 'latin1');
}

/**
 * Intercepta, na fase de resposta, os documentos HTML de fora do HUB e entrega o HTML com o
 * borrão. É o próprio Chromium que faz a requisição, com os cookies da partição da guia: o
 * `route.fetch` do Playwright refaria a requisição sem eles, e o login do SankhyaOm não
 * passaria.
 */
async function interceptarDocumentos(contexto, pagina, configuracao) {
  const sessao = await contexto.newCDPSession(pagina);
  const script = scriptDoBorrao(configuracao);
  sessao.on('Fetch.requestPaused', async (pausa) => {
    const { requestId, request, responseStatusCode: status, responseHeaders = [] } = pausa;
    const tipo = responseHeaders.find((c) => c.name.toLowerCase() === 'content-type')?.value ?? '';
    try {
      if (
        urlDoHub(request.url, configuracao) ||
        !status ||
        status >= 300 ||
        !tipo.includes('html')
      ) {
        await sessao.send('Fetch.continueRequest', { requestId });
        return;
      }
      const { body, base64Encoded } = await sessao.send('Fetch.getResponseBody', { requestId });
      const corpo = Buffer.from(body, base64Encoded ? 'base64' : 'latin1');
      await sessao.send('Fetch.fulfillRequest', {
        requestId,
        responseCode: status,
        responseHeaders: responseHeaders.filter(
          (c) => !CABECALHOS_QUE_A_INJECAO_INVALIDA.includes(c.name.toLowerCase()),
        ),
        body: injetarNoHtml(corpo, script).toString('base64'),
      });
    } catch (erro) {
      // Página que navegou ou fechou no meio: o pedido já não existe.
      console.warn(`  borrão: ${erro.message}`);
    }
  });
  await sessao.send('Fetch.enable', {
    patterns: [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Response' }],
  });
}

/**
 * Liga o borrão em todo o contexto do aplicativo: páginas novas, popups e as já abertas.
 * Página de terceiro que já estava carregada é recarregada, para o documento nascer borrado.
 */
export async function borrarTerceiros(contexto, opcoes) {
  const configuracao = configurarBorrao(opcoes);
  await contexto.addInitScript(borraoNaPagina, configuracao);

  const interceptacoes = new Map();
  const interceptar = (pagina) => {
    if (!interceptacoes.has(pagina)) {
      interceptacoes.set(
        pagina,
        interceptarDocumentos(contexto, pagina, configuracao).catch((erro) =>
          console.warn(`  borrão: ${erro.message}`),
        ),
      );
    }
    return interceptacoes.get(pagina);
  };
  contexto.on('page', interceptar);
  for (const pagina of contexto.pages()) {
    await interceptar(pagina);
    if (!urlDoHub(pagina.url(), configuracao)) await pagina.reload().catch(() => {});
    for (const frame of pagina.frames()) {
      await frame.evaluate(borraoNaPagina, configuracao).catch(() => {});
    }
  }
  return configuracao;
}

/**
 * Confere o borrão durante a gravação: a cada frame anexado ou navegado e num ciclo curto.
 * Documento de fora do HUB sem borrão é borrado na hora; se a gravação já valia e ele tinha
 * texto, vira falha (`encerrar` devolve a lista, e a gravação é descartada).
 */
export function vigiarBorrao(contexto, configuracao) {
  const falhas = [];
  let valendo = false;

  async function conferir(frame) {
    // No `framenavigated` o documento novo ainda não tem contexto: avaliar ali falharia.
    await frame
      .waitForLoadState('domcontentloaded', { timeout: PRAZO_DA_CONFERENCIA_MS })
      .catch(() => {});
    // Com prazo: frame ocupado (o Ruffle desenhando) não pode segurar a fila de conferências.
    const estado = await comPrazo(
      frame.evaluate(borraoNaPagina, { ...configuracao, modo: 'estado' }).catch(() => null),
    );
    if (!estado?.precisa || estado.borrado) return true;
    await frame.evaluate(borraoNaPagina, configuracao).catch(() => {});
    if (valendo && estado.temTexto)
      falhas.push(frame.url().split('?')[0] || '(frame sem endereço)');
    return false;
  }

  async function conferirTodos() {
    const resultados = await Promise.all(
      contexto.pages().flatMap((pagina) => pagina.frames().map(conferir)),
    );
    return resultados.every(Boolean);
  }

  const vigiar = (pagina) => {
    pagina.on('frameattached', conferir);
    pagina.on('framenavigated', conferir);
  };
  contexto.pages().forEach(vigiar);
  contexto.on('page', vigiar);
  // Uma varredura por vez: sem isso, varreduras lentas se acumulavam e travavam a gravação.
  let varrendo = false;
  const relogio = setInterval(() => {
    if (varrendo) return;
    varrendo = true;
    conferirTodos()
      .catch(() => {})
      .finally(() => (varrendo = false));
  }, VARREDURA_DOS_FRAMES_MS);
  // Se o roteiro falhar antes do `encerrar`, o relógio não segura o processo aberto.
  relogio.unref();

  return {
    /** Antes de a gravação valer: tudo precisa já estar borrado. */
    conferirTodos,
    comecar() {
      valendo = true;
    },
    async encerrar() {
      await conferirTodos();
      valendo = false;
      clearInterval(relogio);
      return [...new Set(falhas)];
    },
  };
}

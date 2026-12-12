/**
 * O que o roteiro de vídeo usa para "atuar" na tela: cursor visível, clique com onda,
 * digitação, legenda e menu de contexto, todos desenhados na própria página gravada.
 *
 * O cursor tem uma posição só, na coordenada da janela. Cada guia do HUB SNK é uma
 * `WebContentsView` gravada à parte, então o cursor é desenhado na página em que está a
 * ação, com o deslocamento da guia na janela, e escondido nas outras: na composição ele
 * parece um cursor só passando de uma área para a outra.
 *
 * O desenho fica num shadow DOM `hub-snk-cena`, que o borrão (`borrao.mjs`) não toca.
 */

const VERDE = '#66cb66';
const CARTAO = '#131c30';
const FONTE = "'Segoe UI', Arial, sans-serif";
const MOVIMENTO_MINIMO_MS = 450;
const MOVIMENTO_MAXIMO_MS = 1400;
const MS_POR_PIXEL = 0.7;
const PAUSA_ANTES_DO_CLIQUE_MS = 300;
const PAUSA_DEPOIS_DO_CLIQUE_MS = 500;
const INTERVALO_DA_DIGITACAO_MS = 70;
/** Abaixo disto o cursor e a digitação viram salto: o ritmo não encurta mais. */
const MOVIMENTO_MAIS_RAPIDO_MS = 180;
const INTERVALO_MAIS_RAPIDO_DA_DIGITACAO_MS = 25;
const TRANSICAO_DA_LEGENDA_MS = 450;
const TENTATIVAS_DE_MEDIR = 4;
const DEPURAR = Boolean(process.env['VIDEOS_DEPURAR']);
/** Mais que isto num passo (medir, mover sem contar o movimento, clicar) é lentidão. */
const PASSO_LENTO_MS = 1500;

/**
 * Roda dentro da página: instala a camada da cena uma vez por documento. Com um `<dialog>`
 * aberto, a camada vai para dentro dele: o modal fica na camada do topo, e qualquer outra
 * coisa, por maior que seja o `z-index`, ficaria atrás do fundo escurecido.
 */
function instalarCena({ verde, cartao, fonte, transicaoMs }) {
  const existente = document.querySelector('hub-snk-cena');
  if (existente && window.__hubSnkCena) {
    const topo = [...document.querySelectorAll('dialog[open]')].pop() ?? document.documentElement;
    if (existente.parentNode !== topo) topo.appendChild(existente);
    return;
  }
  const host = document.createElement('hub-snk-cena');
  host.style.cssText =
    'position:fixed;inset:0;pointer-events:none;z-index:2147483647;display:block;';
  const raiz = host.attachShadow({ mode: 'open' });
  raiz.innerHTML = `
    <style>
      * { box-sizing: border-box; }
      .cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; opacity: 0;
        transition-property: transform, opacity; transition-timing-function: cubic-bezier(.45,.05,.25,1);
        filter: drop-shadow(0 2px 3px rgba(0,0,0,.45)); }
      .onda { position: fixed; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%;
        border: 3px solid ${verde}; opacity: 0; transform: scale(.3); }
      .onda.ativa { animation: onda 650ms ease-out; }
      @keyframes onda { from { opacity: .95; transform: scale(.3); } to { opacity: 0; transform: scale(1.4); } }
      .legenda { position: fixed; left: 28px; bottom: 28px; max-width: 560px; padding: 14px 20px 15px;
        background: ${cartao}; color: #e8eefc; border-radius: 14px; border-left: 4px solid ${verde};
        box-shadow: 0 10px 30px rgba(0,0,0,.45); font-family: ${fonte}; opacity: 0;
        transform: translateY(12px); transition: opacity ${transicaoMs}ms ease, transform ${transicaoMs}ms ease; }
      .legenda.visivel { opacity: 1; transform: none; }
      .legenda.direita { left: auto; right: 28px; }
      .legenda strong { display: block; font-size: 19px; font-weight: 700; margin-bottom: 3px; color: #fff; }
      .legenda span { display: block; font-size: 15px; line-height: 1.4; color: #c9d4e5; }
      .menu { position: fixed; min-width: 230px; padding: 4px; background: #fff; color: #1f2328;
        border: 1px solid #c7c7c7; border-radius: 6px; box-shadow: 0 6px 18px rgba(0,0,0,.25);
        font: 13px 'Segoe UI', Arial, sans-serif; opacity: 0; transition: opacity 150ms ease; }
      .menu.visivel { opacity: 1; }
      .menu div { padding: 6px 26px; border-radius: 4px; }
      .menu div.realce { background: #e5f3e5; }
    </style>
    <svg class="cursor" viewBox="0 0 26 26" aria-hidden="true">
      <path d="M3 2 L3 21 L8.2 16.4 L11.6 24 L15 22.5 L11.7 15 L18.5 15 Z"
        fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/>
    </svg>
    <div class="onda"></div>
    <div class="legenda"><strong></strong><span></span></div>
    <div class="menu"></div>`;
  document.documentElement.appendChild(host);
  const cursor = raiz.querySelector('.cursor');
  const onda = raiz.querySelector('.onda');
  const legenda = raiz.querySelector('.legenda');
  const menu = raiz.querySelector('.menu');
  let posicao = { x: 0, y: 0 };

  window.__hubSnkCena = {
    cursor(x, y, ms, visivel) {
      posicao = { x, y };
      cursor.style.transitionDuration = `${ms}ms, 120ms`;
      cursor.style.transform = `translate(${x}px, ${y}px)`;
      cursor.style.opacity = visivel ? '1' : '0';
    },
    clique() {
      onda.style.left = `${posicao.x}px`;
      onda.style.top = `${posicao.y}px`;
      onda.classList.remove('ativa');
      void onda.offsetWidth;
      onda.classList.add('ativa');
    },
    legenda(titulo, texto, lado) {
      if (!titulo) {
        legenda.classList.remove('visivel');
        return;
      }
      const trocar = () => {
        legenda.querySelector('strong').textContent = titulo;
        legenda.querySelector('span').textContent = texto ?? '';
        legenda.classList.toggle('direita', lado === 'direita');
        legenda.classList.add('visivel');
      };
      if (!legenda.classList.contains('visivel')) {
        trocar();
        return;
      }
      legenda.classList.remove('visivel');
      setTimeout(trocar, transicaoMs);
    },
    menu(itens, realce) {
      if (!itens) {
        menu.classList.remove('visivel');
        return;
      }
      menu.replaceChildren(
        ...itens.map((rotulo, indice) => {
          const item = document.createElement('div');
          item.textContent = rotulo;
          if (indice === realce) item.className = 'realce';
          return item;
        }),
      );
      menu.style.left = `${posicao.x + 4}px`;
      menu.style.top = `${posicao.y + 4}px`;
      menu.classList.add('visivel');
    },
  };
}

const CONFIGURACAO_DA_CENA = {
  verde: VERDE,
  cartao: CARTAO,
  fonte: FONTE,
  transicaoMs: TRANSICAO_DA_LEGENDA_MS,
};

/**
 * Monta o contexto que o roteiro recebe. `localizarGuia(pagina)` devolve o canto da guia na
 * janela (`{ x, y }`), para o cursor seguir de uma guia para a outra.
 */
export function criarCena({
  aplicativo,
  painel,
  moldura,
  localizarGuia,
  marcar,
  recortar,
  registrarEspera,
}) {
  let posicao = { x: 640, y: 400 };
  let paginaDoCursor = null;

  /** 1 é o ritmo calmo dos vídeos das abas; menor acelera pausas, cursor e digitação. */
  let fatorDoRitmo = 1;
  const criadaEm = Date.now();
  const esperar = (ms) => new Promise((pronto) => setTimeout(pronto, ms));
  const pausa = (ms) => esperar(ms * fatorDoRitmo);

  async function chamar(pagina, metodo, ...argumentos) {
    await pagina.evaluate(instalarCena, CONFIGURACAO_DA_CENA);
    await pagina.evaluate(
      ([nome, valores]) => window.__hubSnkCena[nome](...valores),
      [metodo, argumentos],
    );
  }

  /** Rola até o alvo e mede: o que a página redesenha no meio (lista que se renova) é medido de novo. */
  async function caixaDe(localizador) {
    for (let tentativa = 1; ; tentativa++) {
      try {
        await localizador.scrollIntoViewIfNeeded();
        return await localizador.boundingBox();
      } catch (erro) {
        if (tentativa >= TENTATIVAS_DE_MEDIR || !/not attached/i.test(erro.message)) {
          throw new Error(`Alvo não apareceu na tela: ${localizador}`, { cause: erro });
        }
      }
    }
  }

  async function centroDe(pagina, alvo) {
    const localizador = typeof alvo === 'string' ? pagina.locator(alvo).first() : alvo;
    const caixa = await caixaDe(localizador);
    if (!caixa) throw new Error(`Alvo sem caixa na tela: ${localizador}`);
    const canto = await localizarGuia(pagina);
    return {
      localizador,
      x: canto.x + caixa.x + caixa.width / 2,
      y: canto.y + caixa.y + caixa.height / 2,
    };
  }

  /** Leva o cursor até o ponto da janela, desenhado na página da ação. */
  async function moverPara(pagina, x, y) {
    const canto = await localizarGuia(pagina);
    if (paginaDoCursor && paginaDoCursor !== pagina) {
      await chamar(paginaDoCursor, 'cursor', posicao.x, posicao.y, 0, false).catch(() => {});
      await chamar(pagina, 'cursor', posicao.x - canto.x, posicao.y - canto.y, 0, true);
    }
    const distancia = Math.hypot(x - posicao.x, y - posicao.y);
    const ms = Math.round(
      Math.max(
        MOVIMENTO_MAIS_RAPIDO_MS,
        Math.min(MOVIMENTO_MAXIMO_MS, Math.max(MOVIMENTO_MINIMO_MS, distancia * MS_POR_PIXEL)) *
          fatorDoRitmo,
      ),
    );
    await chamar(pagina, 'cursor', x - canto.x, y - canto.y, ms, true);
    paginaDoCursor = pagina;
    posicao = { x, y };
    await esperar(ms);
  }

  /** Com `VIDEOS_DEPURAR`, mostra cada passo que demorou além do esperado. */
  async function medir(nome, alvo, passo) {
    const inicio = Date.now();
    const resultado = await passo();
    const ms = Date.now() - inicio;
    if (DEPURAR && ms > PASSO_LENTO_MS)
      console.log(`    lento: ${nome} ${ms} ms ${String(alvo).slice(0, 90)}`);
    return resultado;
  }

  async function apontar(pagina, alvo) {
    const { localizador, x, y } = await medir('medir', alvo, () => centroDe(pagina, alvo));
    await medir('mover', alvo, () => moverPara(pagina, x, y));
    return localizador;
  }

  /** Roda `tarefa` e tira o trecho do vídeo (ver `compor.mjs`). */
  async function semEspera(tarefa) {
    const de = Date.now();
    const resultado = await tarefa();
    registrarEspera({ de, ate: Date.now() });
    return resultado;
  }

  /**
   * Com `cortarEspera`, o cursor e a onda aparecem, mas a espera do clique em si (página
   * ocupada até aceitar o clique, como o SankhyaOm carregando) sai do vídeo.
   */
  async function clicar(
    pagina,
    alvo,
    { pausaDepois = PAUSA_DEPOIS_DO_CLIQUE_MS, duplo = false, cortarEspera = false } = {},
  ) {
    const localizador = await apontar(pagina, alvo);
    await pausa(PAUSA_ANTES_DO_CLIQUE_MS);
    await medir('onda', alvo, () => chamar(pagina, 'clique'));
    const clique = () => (duplo ? localizador.dblclick() : localizador.click());
    await medir('clique', alvo, () => (cortarEspera ? semEspera(clique) : clique()));
    await pausa(pausaDepois);
    return localizador;
  }

  return {
    aplicativo,
    painel,
    moldura,
    pausa,
    /** Acelera (fator < 1) ou volta ao calmo (1) as pausas, o cursor e a digitação. */
    ritmo(fator) {
      fatorDoRitmo = fator;
    },
    /** Marca um instante da gravação (`marcas` do gravacao.json), como o início de um trecho. */
    marcar,
    apontar,
    clicar,
    /** Clica no campo e digita com calma, letra a letra. */
    async digitar(pagina, alvo, texto) {
      const localizador = await clicar(pagina, alvo, { pausaDepois: 200 });
      await localizador.pressSequentially(texto, {
        delay: Math.max(
          INTERVALO_MAIS_RAPIDO_DA_DIGITACAO_MS,
          INTERVALO_DA_DIGITACAO_MS * fatorDoRitmo,
        ),
      });
    },
    /** Legenda no canto de baixo da guia (`lado: 'direita'` muda o canto). Sem título, esconde. */
    async legenda(pagina, titulo, texto, { lado = 'esquerda' } = {}) {
      if (titulo) console.log(`  [${((Date.now() - criadaEm) / 1000).toFixed(1)} s] ${titulo}`);
      await chamar(pagina, 'legenda', titulo ?? null, texto ?? null, lado);
      await esperar(TRANSICAO_DA_LEGENDA_MS);
    },
    /**
     * Menu de contexto desenhado onde o cursor está: o nativo do Windows não sai na
     * gravação. `realce` é o índice do item sob o cursor; sem `itens`, fecha.
     */
    async menuDeContexto(pagina, itens, realce) {
      await chamar(pagina, 'menu', itens ?? null, realce ?? -1);
    },
    /**
     * Guia que é camada transparente por cima das outras (o menu ☰): a gravação dela sai
     * com fundo opaco, então só a caixa de `alvo` entra no vídeo. O fundo da página fica
     * na cor do HUB, para os cantos arredondados não saírem brancos.
     */
    async soAAreaDe(pagina, alvo) {
      const localizador = typeof alvo === 'string' ? pagina.locator(alvo).first() : alvo;
      await pagina.addStyleTag({ content: 'html, body { background: #0b1220 !important; }' });
      const caixa = await localizador.boundingBox();
      await recortar(pagina, {
        x: caixa.x,
        y: caixa.y,
        largura: caixa.width,
        altura: caixa.height,
      });
    },
    /** Marca o quadro que vira o pôster (`<slug>.jpg`). */
    poster: () => marcar('poster'),
    /**
     * Espera longa que não precisa aparecer (uma tela que demora a carregar): roda
     * `tarefa` e o trecho sai do vídeo, com uma transição suave no lugar.
     */
    semEspera,
    /** Espera a página (guia) que satisfaz `predicado(url)` aparecer. */
    async pagina(predicado, tempoMs = 30_000) {
      const contexto = aplicativo.context();
      const existente = contexto.pages().find((p) => predicado(p.url()));
      if (existente) return existente;
      return contexto.waitForEvent('page', {
        predicate: (p) => predicado(p.url()),
        timeout: tempoMs,
      });
    },
  };
}

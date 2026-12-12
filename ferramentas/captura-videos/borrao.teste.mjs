/**
 * Conferência do borrão sem gravar nada: `node --test borrao.teste.mjs`.
 *
 * As regras de URL e a injeção no HTML são testadas direto. O script da página roda num
 * Edge sem janela (o do Windows, pelo Playwright), sobre uma página sintética com as
 * armadilhas conhecidas: dado dentro de rótulo, `style` inline com `!important`, imagem de
 * fundo, iframe `srcdoc` e `about:blank`, shadow DOM e a camada do HUB.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from '../captura-wiki/node_modules/playwright-core/index.mjs';
import {
  borraoNaPagina,
  configurarBorrao,
  injetarNoHtml,
  urlDoHub,
  vigiarBorrao,
} from './borrao.mjs';

const PAINEL = 'http://127.0.0.1:4170';
const configuracao = configurarBorrao({
  origensDoHub: [PAINEL],
  hostsFicticios: ['web.whatsapp.com'],
});
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

test('só o Painel, file:, hosts fictícios e .example ficam fora do borrão', () => {
  assert.equal(urlDoHub(`${PAINEL}/?desktop=1`, configuracao), true);
  assert.equal(urlDoHub('file:///C:/hub/telas/index.html', configuracao), true);
  assert.equal(urlDoHub('https://web.whatsapp.com/', configuracao), true);
  assert.equal(urlDoHub('https://portal.boavista.example/', configuracao), true);
  assert.equal(urlDoHub('http://127.0.0.1:8080/mge/system.jsp', configuracao), false);
  assert.equal(urlDoHub('http://localhost:8080/mge', configuracao), false);
  assert.equal(urlDoHub('https://cliente.cloud.sankhya.com.br/mge', configuracao), false);
  assert.equal(urlDoHub('https://experience.sankhya.com.br/projeto', configuracao), false);
});

test('o script entra depois do <head>, não do <header>, e o CSP por meta sai', () => {
  const html = Buffer.from(
    '<html><head lang="pt"><meta http-equiv="Content-Security-Policy" content="script-src \'self\'"></head><body><header>x</header></body></html>',
    'latin1',
  );
  const resultado = injetarNoHtml(html, '<script>S</script>').toString('latin1');
  assert.match(resultado, /<head lang="pt"><script>S<\/script>/);
  assert.doesNotMatch(resultado, /Content-Security-Policy/i);
  const semHead = injetarNoHtml(Buffer.from('<header>a</header><p>b</p>'), '<s>');
  assert.equal(semHead.toString('latin1').indexOf('<s>'), 0);
});

const PAGINA_SINTETICA = `<!doctype html><html><head></head><body>
  <label id="rotulo">Nome</label>
  <button id="botao">Salvar</button>
  <h1 id="titulo">Parceiros</h1>
  <div id="registro">200 - PRODUTOR 1</div>
  <canvas id="canvas-solto" width="10" height="10"></canvas>
  <ruffle-player id="ruffle"></ruffle-player>
  <div id="inline" style="color: red !important">Valor 1.234,56</div>
  <div id="fundo" style="width:40px;height:40px;background-image:url(data:image/png;base64,iVBORw0KGgo=)"></div>
  <input id="campo" value="dado do campo" style="color: blue !important">
  <div id="sombra"></div>
  <hub-snk-cena id="cena"></hub-snk-cena>
  <iframe id="srcdoc" srcdoc="<p id=p>dado no srcdoc</p>"></iframe>
  <iframe id="vazio"></iframe>
</body></html>`;

test(
  'a página de fora do HUB sai borrada, frames sem host inclusive',
  { skip: !existsSync(EDGE) },
  async () => {
    const navegador = await chromium.launch({ executablePath: EDGE, headless: true });
    try {
      const pagina = await navegador.newPage();
      await pagina.route('http://cliente.test-borrao.local/**', (rota) =>
        rota.fulfill({ contentType: 'text/html', body: PAGINA_SINTETICA }),
      );
      await pagina.addInitScript(borraoNaPagina, configuracao);
      await pagina.goto('http://cliente.test-borrao.local/');
      await pagina.evaluate(() => {
        document.getElementById('sombra').attachShadow({ mode: 'open' }).innerHTML =
          '<span id="na-sombra">dado na sombra</span>';
        document.getElementById('cena').attachShadow({ mode: 'open' }).innerHTML =
          '<span>legenda do HUB</span>';
        const vazio = document.getElementById('vazio').contentDocument;
        vazio.body.innerHTML = '<p id="p">dado no about:blank</p>';
      });
      await pagina.waitForTimeout(400);

      const estilo = (seletor, propriedade, raiz = pagina.mainFrame()) =>
        raiz.evaluate(
          ([s, p]) => getComputedStyle(document.querySelector(s))[p],
          [seletor, propriedade],
        );
      const transparente = 'rgba(0, 0, 0, 0)';
      assert.notEqual(await estilo('#rotulo', 'color'), transparente, 'rótulo legível');
      assert.notEqual(await estilo('#botao', 'color'), transparente, 'botão legível');
      assert.notEqual(await estilo('#titulo', 'color'), transparente, 'título legível');
      assert.equal(await estilo('#registro', 'color'), transparente, 'texto de registro');
      assert.match(await estilo('#canvas-solto', 'filter'), /blur/, 'canvas fora do Ruffle');
      const noRuffle = await pagina.evaluate(() => {
        const raiz = document.getElementById('ruffle').attachShadow({ mode: 'open' });
        raiz.innerHTML = '<canvas id="c"></canvas><span id="t">texto da tela Flex</span>';
        return new Promise((pronto) =>
          setTimeout(() => {
            const filtro = getComputedStyle(raiz.getElementById('c')).filter;
            const cor = getComputedStyle(raiz.getElementById('t')).color;
            pronto({ filtro, cor });
          }, 300),
        );
      });
      assert.equal(noRuffle.filtro, 'none', 'canvas do Ruffle sem borrão');
      assert.notEqual(noRuffle.cor, transparente, 'texto do Ruffle sem borrão');
      assert.equal(await estilo('#inline', 'color'), transparente, 'inline com !important');
      assert.equal(await estilo('#campo', 'color'), transparente, 'campo com !important');
      assert.match(await estilo('#fundo', 'filter'), /blur/, 'imagem de fundo');
      const naSombra = await pagina.evaluate(() => {
        const span = document.getElementById('sombra').shadowRoot.getElementById('na-sombra');
        return getComputedStyle(span).color;
      });
      assert.equal(naSombra, transparente, 'shadow DOM');
      const naCena = await pagina.evaluate(() => {
        const span = document.getElementById('cena').shadowRoot.querySelector('span');
        return getComputedStyle(span).color;
      });
      assert.notEqual(naCena, transparente, 'camada do HUB legível');
      for (const id of ['srcdoc', 'vazio']) {
        const corFilho = await pagina.evaluate((i) => {
          const doc = document.getElementById(i).contentDocument;
          return getComputedStyle(doc.getElementById('p')).color;
        }, id);
        assert.equal(corFilho, transparente, `iframe ${id}`);
      }
    } finally {
      await navegador.close();
    }
  },
);

test('o Painel do HUB não é borrado', { skip: !existsSync(EDGE) }, async () => {
  const navegador = await chromium.launch({ executablePath: EDGE, headless: true });
  try {
    const pagina = await navegador.newPage();
    await pagina.route(`${PAINEL}/**`, (rota) =>
      rota.fulfill({ contentType: 'text/html', body: '<h1 id="t">Fazenda Boa Vista</h1>' }),
    );
    await pagina.addInitScript(borraoNaPagina, configuracao);
    await pagina.goto(`${PAINEL}/`);
    const estado = await pagina.evaluate(borraoNaPagina, { ...configuracao, modo: 'estado' });
    assert.equal(estado.precisa, false);
    const cor = await pagina.evaluate(() => getComputedStyle(document.getElementById('t')).color);
    assert.notEqual(cor, 'rgba(0, 0, 0, 0)');
  } finally {
    await navegador.close();
  }
});

test(
  'a vigia borra na hora e registra a página que escapou do borrão',
  { skip: !existsSync(EDGE) },
  async () => {
    const navegador = await chromium.launch({ executablePath: EDGE, headless: true });
    try {
      const contexto = await navegador.newContext();
      const pagina = await contexto.newPage();
      await pagina.route('http://escapou.local/**', (rota) =>
        rota.fulfill({ contentType: 'text/html', body: '<p id="p">dado que escapou</p>' }),
      );
      // Sem o script de início: simula o documento que escapou das outras camadas.
      const vigia = vigiarBorrao(contexto, configuracao);
      vigia.comecar();
      await pagina.goto('http://escapou.local/');
      await pagina.waitForTimeout(500);
      const cor = await pagina.evaluate(() => getComputedStyle(document.getElementById('p')).color);
      assert.equal(cor, 'rgba(0, 0, 0, 0)', 'borrado na hora');
      assert.deepEqual(await vigia.encerrar(), ['http://escapou.local/']);
    } finally {
      await navegador.close();
    }
  },
);

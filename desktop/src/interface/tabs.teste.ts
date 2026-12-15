/**
 * `TabManager` de verdade sobre um Electron de mentira: confere qual guia e qual partição
 * cada clique do Painel usa, sem abrir janela nem falar com servidor nenhum.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync } from 'node:fs';
import Module from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, it } from 'node:test';

const perfil = mkdtempSync(join(tmpdir(), 'hub-snk-tabs-'));

type AbrirJanela = (detalhes: { url: string }) => {
  action: string;
  createWindow?: (opcoes: object) => unknown;
};

class ConteudoFalso extends EventEmitter {
  enderecos: string[] = [];
  abrirJanela: AbrirJanela = () => ({ action: 'deny' });
  mainFrame = { framesInSubtree: [] };
  setWindowOpenHandler(tratar: AbrirJanela) {
    this.abrirJanela = tratar;
  }
  loadURL(url: string) {
    this.enderecos.push(url);
    return Promise.resolve();
  }
  getURL() {
    return this.enderecos.at(-1) ?? '';
  }
  focus() {}
  isDestroyed() {
    return false;
  }
  close() {
    this.emit('destroyed');
  }
  send() {}
}

interface OpcoesDaView {
  webPreferences: { partition: string };
}

class ViewFalsa {
  static criadas: ViewFalsa[] = [];
  webContents = new ConteudoFalso();
  particao: string;
  constructor(opcoes: OpcoesDaView) {
    this.particao = opcoes.webPreferences.partition;
    ViewFalsa.criadas.push(this);
  }
  setVisible() {}
  setBounds() {}
}

type TratarPedido = (
  conteudo: unknown,
  permissao: string,
  responder: (concedida: boolean) => void,
  detalhes: { requestingUrl: string; externalURL?: string },
) => void;

class SessaoFalsa extends EventEmitter {
  // Sem handler, o Electron concede tudo.
  tratarPedido: TratarPedido = (_conteudo, _permissao, responder) => responder(true);
  checar: (conteudo: unknown, permissao: string) => boolean = () => true;
  setPermissionRequestHandler(tratar: TratarPedido) {
    this.tratarPedido = tratar;
  }
  setPermissionCheckHandler(checar: SessaoFalsa['checar']) {
    this.checar = checar;
  }
  concede(permissao: string, externalURL?: string): boolean {
    let concedida = false;
    const detalhes = { requestingUrl: BASE, externalURL };
    this.tratarPedido(null, permissao, (resposta) => (concedida = resposta), detalhes);
    return concedida;
  }
  limpezas: string[] = [];
  falhar = false;
  webRequest = { onResponseStarted() {}, onBeforeRequest() {} };
  protocol = { handle() {} };
  registerPreloadScript() {
    return 'preload';
  }
  async clearStorageData() {
    if (this.falhar) throw new Error('disco ocupado');
    this.limpezas.push('armazenamento');
  }
  async clearCache() {
    this.limpezas.push('cache');
  }
}

const sessoes = new Map<string, SessaoFalsa>();
function sessaoDa(particao: string): SessaoFalsa {
  const sessao = sessoes.get(particao) ?? new SessaoFalsa();
  sessoes.set(particao, sessao);
  return sessao;
}

const caixasDeErro: string[] = [];
const electronFalso = {
  app: Object.assign(new EventEmitter(), { getPath: () => perfil, getVersion: () => '0.0.0' }),
  session: { defaultSession: new SessaoFalsa(), fromPartition: sessaoDa },
  WebContentsView: ViewFalsa,
  BrowserWindow: class {
    webContents = new ConteudoFalso();
    particao: string;
    constructor(opcoes: OpcoesDaView) {
      this.particao = opcoes.webPreferences.partition;
    }
    on() {}
  },
  Notification: Object.assign(class {}, { isSupported: () => false }),
  dialog: {
    showMessageBox: async (_janela: unknown, opcoes: { detail: string }) => {
      caixasDeErro.push(opcoes.detail);
    },
  },
  shell: { openExternal: async () => {} },
  nativeTheme: Object.assign(new EventEmitter(), { shouldUseDarkColors: true }),
  ipcMain: new EventEmitter(),
  Menu: { buildFromTemplate: (itens: unknown) => itens },
  webContents: { getAllWebContents: () => [] },
};

const modulo = Module as unknown as {
  _load: (nome: string, ...resto: unknown[]) => unknown;
};
const carregarOriginal = modulo._load;
modulo._load = (nome, ...resto) =>
  nome === 'electron' ? electronFalso : carregarOriginal.call(Module, nome, ...resto);

const BASE = 'https://alfa.exemplo/mge';
const ORIGEM = 'https://alfa.exemplo';
type BaseDoTeste = { id: string; url: string; tipo: string; usuario: string; senha: string };

let bases: BaseDoTeste[] = [];
let links: Array<{ nome: string; url: string }> = [];
globalThis.fetch = (async (url: string) =>
  Response.json(
    String(url).endsWith('/api/clientes') ? [{ id: 'c1', nome: 'Alfa', bases, links }] : {},
  )) as typeof fetch;

const ANA = { id: 'b-ana', url: BASE, tipo: 'producao', usuario: 'ana', senha: '' };
const BIA = { id: 'b-bia', url: BASE, tipo: 'producao', usuario: 'bia', senha: '' };

const esperar = () => new Promise((resolver) => setTimeout(resolver, 20));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { TabManager } = require('./tabs') as typeof import('./tabs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { menuDaGuia } = require('./menu') as typeof import('./menu');

function abrirHub() {
  const janela = {
    webContents: new ConteudoFalso(),
    contentView: { addChildView() {}, removeChildView() {} },
    getContentSize: () => [1200, 800],
    isDestroyed: () => false,
  };
  const tabs = new TabManager(janela as never);
  tabs.criarAbaPrincipal('hub', 'http://127.0.0.1:4100/', 'painel');
  const painel = ViewFalsa.criadas.at(-1)!;
  const clicar = async (url: string) => {
    painel.webContents.abrirJanela({ url });
    await esperar();
  };
  return {
    tabs,
    clicarNaBase: (base: BaseDoTeste) => clicar(`${base.url}#__hubbase=${base.id}`),
    clicar,
    menuDaGuia: (id: string) =>
      (menuDaGuia(() => tabs, id) as unknown as Electron.MenuItemConstructorOptions[]).filter(
        (item) => item.visible !== false,
      ),
    guias: () => tabs.abasClientesAbertas(),
    views: () => ViewFalsa.criadas.filter((view) => view.particao.startsWith('link:')),
  };
}

beforeEach(() => {
  ViewFalsa.criadas = [];
  sessoes.clear();
  caixasDeErro.length = 0;
  bases = [ANA, BIA];
  links = [];
});

describe('dois usuários na mesma base', () => {
  it('abre uma guia por acesso, com partições diferentes e nomes distinguíveis', async () => {
    const hub = abrirHub();
    await hub.clicarNaBase(ANA);
    await hub.clicarNaBase(BIA);

    const [daAna, daBia] = hub.views();
    assert.equal(hub.views().length, 2);
    assert.notEqual(daAna?.particao, daBia?.particao);
    assert.deepEqual(
      hub.guias().map((guia) => guia.titulo),
      ['Alfa · ana', 'Alfa · bia'],
    );
    assert.deepEqual(daBia?.webContents.enderecos, [BASE], 'o marcador não vai para a página');
  });

  it('clicar de novo foca a guia do acesso, sem abrir outra', async () => {
    const hub = abrirHub();
    await hub.clicarNaBase(ANA);
    await hub.clicarNaBase(BIA);
    await hub.clicarNaBase(ANA);

    assert.equal(hub.views().length, 2);
    assert.equal(hub.tabs.viewAtiva() as unknown, hub.views()[0]);
  });

  it('o acesso cadastrado depois não herda a guia nem a sessão do que já estava aberto', async () => {
    bases = [ANA];
    const hub = abrirHub();
    await hub.clicarNaBase(ANA);
    bases = [ANA, BIA];
    await hub.clicarNaBase(BIA);
    await hub.clicarNaBase(ANA);

    assert.equal(hub.views().length, 2);
    assert.notEqual(hub.views()[0]?.particao, hub.views()[1]?.particao);
  });

  it('o acesso que sobra não herda os cookies do excluído, mesmo com a guia fechada', async () => {
    const hub = abrirHub();
    await hub.clicarNaBase(ANA);
    hub.tabs.fecharAbaCliente(ORIGEM);
    bases = [BIA];
    await hub.clicarNaBase(BIA);

    assert.notEqual(hub.views()[0]?.particao, hub.views()[1]?.particao);
  });

  it('link da mesma origem navega a guia usada por último, e o pop-up fica na sessão dela', async () => {
    links = [{ nome: 'Tela', url: `${BASE}/tela` }];
    const hub = abrirHub();
    await hub.clicarNaBase(ANA);
    await hub.clicarNaBase(BIA);
    await hub.clicar(`${BASE}/tela`);

    const [daAna, daBia] = hub.views();
    assert.equal(hub.views().length, 2);
    assert.equal(daAna?.webContents.getURL(), BASE);
    assert.equal(daBia?.webContents.getURL(), `${BASE}/tela`);

    let filha: { particao?: string } | undefined;
    const abrirFilha = daBia?.webContents.abrirJanela({ url: `${BASE}/anexo` });
    const janelaFilha = electronFalso.BrowserWindow;
    electronFalso.BrowserWindow = class extends janelaFilha {
      constructor(opcoes: OpcoesDaView) {
        super(opcoes);
        filha = this;
      }
    };
    abrirFilha?.createWindow?.({});
    electronFalso.BrowserWindow = janelaFilha;
    assert.equal(filha?.particao, daBia?.particao);
  });

  it('com um acesso só, a guia continua sendo a da origem e o nome não muda', async () => {
    bases = [ANA];
    const hub = abrirHub();
    await hub.clicarNaBase(ANA);
    await hub.clicar(BASE);

    assert.equal(hub.views().length, 1);
    assert.equal(hub.views()[0]?.particao, `link:${ORIGEM}`);
    assert.equal(hub.guias()[0]?.titulo, 'Alfa');
  });
});

describe('permissões e atalhos com dois usuários na mesma base', () => {
  const conferirFiltro = (particao: string) => {
    const sessao = sessaoDa(particao);
    assert.equal(sessao.concede('media'), false, particao);
    assert.equal(sessao.checar(null, 'geolocation'), false, particao);
    assert.equal(sessao.concede('local-network-access'), true, particao);
    assert.equal(sessao.concede('openExternal', 'mailto:ana@alfa.exemplo'), true, particao);
    assert.equal(sessao.concede('openExternal', 'ms-msdt:/id'), false, particao);
  };

  it('toda sessão de acesso recebe o filtro, e limpar a sessão não o tira', async () => {
    const hub = abrirHub();
    await hub.clicarNaBase(ANA);
    await hub.clicarNaBase(BIA);
    const particoes = hub.views().map(({ particao }) => particao);
    assert.equal(new Set(particoes).size, 2);
    particoes.forEach(conferirFiltro);

    for (const { id } of hub.guias()) await hub.tabs.limparSessaoERecarregar(id);
    for (const particao of particoes) {
      assert.deepEqual(sessaoDa(particao).limpezas, ['armazenamento', 'cache']);
      conferirFiltro(particao);
    }
  });

  it('Ctrl+Tab passa pelas duas guias e Ctrl+W fecha só a que está na tela', async () => {
    const hub = abrirHub();
    await hub.clicarNaBase(ANA);
    await hub.clicarNaBase(BIA);
    const [daAna, daBia] = hub.views();
    const naTela = () => hub.tabs.viewAtiva() as unknown;
    const painel = hub.tabs.aba('hub') as unknown;

    assert.equal(naTela(), daBia);
    hub.tabs.alternarGuia(1);
    assert.equal(naTela(), painel);
    hub.tabs.alternarGuia(1);
    assert.equal(naTela(), daAna);
    hub.tabs.alternarGuia(-1);
    hub.tabs.alternarGuia(-1);
    assert.equal(naTela(), daBia);

    hub.tabs.fecharGuiaAtiva();
    assert.deepEqual(
      hub.guias().map(({ titulo }) => titulo),
      ['Alfa · ana'],
    );
    assert.equal(naTela(), painel);
    hub.tabs.fecharGuiaAtiva();
    assert.equal(naTela(), painel, 'o Painel não fecha');

    await hub.clicarNaBase(BIA);
    assert.equal(hub.views().at(-1)?.particao, daBia?.particao);
    conferirFiltro(daBia!.particao);
  });
});

describe('limpar sessão e recarregar', () => {
  const ROTULO = 'Limpar sessão e recarregar';

  it('limpa só a sessão da guia clicada e volta ao endereço da base', async () => {
    const hub = abrirHub();
    await hub.clicarNaBase(ANA);
    await hub.clicarNaBase(BIA);
    const [daAna, daBia] = hub.views();
    const idDaBia = hub.guias()[1]!.id;
    await daBia!.webContents.loadURL(`${BASE}/system.jsp`);

    const item = hub.menuDaGuia(idDaBia).find(({ label }) => label === ROTULO);
    assert.ok(item, 'o item está no menu da guia');
    (item.click as () => void)();
    await esperar();

    assert.deepEqual(sessaoDa(daBia!.particao).limpezas, ['armazenamento', 'cache']);
    assert.deepEqual(sessaoDa(daAna!.particao).limpezas, []);
    assert.equal(daBia!.webContents.getURL(), BASE);
    assert.equal(daAna!.webContents.enderecos.length, 1);
  });

  it('a limpeza que falha mostra o erro e não recarrega', async () => {
    const hub = abrirHub();
    await hub.clicarNaBase(ANA);
    const [daAna] = hub.views();
    sessaoDa(daAna!.particao).falhar = true;

    const item = hub.menuDaGuia(ORIGEM).find(({ label }) => label === ROTULO);
    (item!.click as () => void)();
    await esperar();

    assert.deepEqual(caixasDeErro, ['disco ocupado']);
    assert.equal(daAna!.webContents.enderecos.length, 1);
  });

  it('não aparece no Painel nem na guia que divide a sessão do Google', async () => {
    links = [{ nome: 'Planilha', url: 'https://docs.google.com/x' }];
    const hub = abrirHub();
    await hub.clicar('https://docs.google.com/x');
    assert.equal(hub.guias().length, 1);
    for (const id of ['hub', hub.guias()[0]!.id]) {
      assert.equal(
        hub.menuDaGuia(id).some(({ label }) => label === ROTULO),
        false,
      );
    }
  });
});

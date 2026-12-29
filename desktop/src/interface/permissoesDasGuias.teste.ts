import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { filtrarPedidosDePermissao, negarPermissoesPorPadrao } from './permissoesDasGuias';

type Pedido = Parameters<Electron.Session['setPermissionRequestHandler']>[0];
type Checagem = Parameters<Electron.Session['setPermissionCheckHandler']>[0];
type Permissao = Parameters<NonNullable<Checagem>>[1];

const LIBERADAS: Permissao[] = [
  'local-network-access',
  'local-network',
  'loopback-network',
  'clipboard-read',
  'clipboard-sanitized-write',
  'fullscreen',
];
const NEGADAS: Permissao[] = [
  'media',
  'geolocation',
  'geolocation-approximate',
  'notifications',
  'display-capture',
  'usb',
  'openExternal',
  'unknown',
];

function criarSessao() {
  let pedido: Pedido = null;
  let checagem: Checagem = null;
  const sessao = {
    setPermissionRequestHandler: (handler: Pedido) => (pedido = handler),
    setPermissionCheckHandler: (handler: Checagem) => (checagem = handler),
  } as unknown as Electron.Session;
  const pedir = (permissao: Permissao, externalURL?: string): boolean | undefined => {
    let resposta: boolean | undefined;
    const detalhes = { isMainFrame: true, requestingUrl: 'https://base.example/mge', externalURL };
    pedido?.({} as Electron.WebContents, permissao, (ok) => (resposta = ok), detalhes);
    return resposta;
  };
  const checar = (permissao: Permissao) =>
    checagem?.(null, permissao, 'https://base.example', { isMainFrame: true });
  return { sessao, pedir, checar };
}

describe('negarPermissoesPorPadrao', () => {
  it('libera rede local, área de transferência e tela cheia', () => {
    const { sessao, pedir, checar } = criarSessao();
    negarPermissoesPorPadrao(sessao, () => assert.fail('não deveria negar'));
    for (const permissao of LIBERADAS) {
      assert.equal(pedir(permissao), true, permissao);
      assert.equal(checar(permissao), true, permissao);
    }
  });

  it('nega o resto no pedido e na checagem, e avisa cada pedido negado', () => {
    const { sessao, pedir, checar } = criarSessao();
    const negadas: string[] = [];
    negarPermissoesPorPadrao(sessao, (permissao) => negadas.push(permissao));
    for (const permissao of NEGADAS) {
      assert.equal(pedir(permissao), false, permissao);
      assert.equal(checar(permissao), false, permissao);
    }
    assert.deepEqual(negadas, NEGADAS);
  });
});

describe('abertura de outro programa por link', () => {
  it('libera só mailto: e tel:', () => {
    const { sessao, pedir } = criarSessao();
    negarPermissoesPorPadrao(sessao, () => assert.fail('não deveria negar'));
    for (const endereco of ['mailto:ana@alfa.example?subject=Oi', 'MAILTO:a@b.c', 'tel:+5534999']) {
      assert.equal(pedir('openExternal', endereco), true, endereco);
    }
  });

  it('nega os outros protocolos e avisa só o protocolo, sem o endereço', () => {
    const { sessao, pedir } = criarSessao();
    const avisos: unknown[][] = [];
    negarPermissoesPorPadrao(sessao, (...aviso) => avisos.push(aviso));
    const enderecos = [
      'ms-msdt:/id segredo',
      'file:///C:/segredo.exe',
      'xmailto:a@b.c',
      'lixo',
      '',
    ];
    for (const endereco of enderecos) {
      assert.equal(pedir('openExternal', endereco), false, endereco);
    }
    assert.deepEqual(
      avisos.map(([, , protocolo]) => protocolo),
      ['ms-msdt:', 'file:', 'xmailto:', '', ''],
    );
    assert.equal(JSON.stringify(avisos).includes('segredo'), false);
  });
});

describe('filtrarPedidosDePermissao', () => {
  it('usa a lista recebida e não mexe na checagem', () => {
    const { sessao, pedir, checar } = criarSessao();
    filtrarPedidosDePermissao(sessao, new Set(['media']), () => undefined);
    assert.equal(pedir('media'), true);
    assert.equal(pedir('geolocation'), false);
    assert.equal(checar('media'), undefined);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ehPaginaDeFalha,
  enderecoParaNovaTentativa,
  entradaQueSobraNoHistorico,
  htmlDaPaginaDeFalha,
  motivoDaFalhaDeCarga,
  motivoDoProcessoEncerrado,
  urlDaPaginaDeFalha,
} from './paginaDeFalha';

describe('motivoDaFalhaDeCarga', () => {
  it('ignora a navegação cancelada, que acontece num login normal', () => {
    assert.equal(motivoDaFalhaDeCarga(-3, 'ERR_ABORTED'), null);
  });

  it('explica VPN fora, servidor fora do ar e sem internet', () => {
    assert.match(motivoDaFalhaDeCarga(-105, 'ERR_NAME_NOT_RESOLVED') ?? '', /VPN/);
    assert.match(motivoDaFalhaDeCarga(-102, 'ERR_CONNECTION_REFUSED') ?? '', /recusou/);
    assert.match(motivoDaFalhaDeCarga(-118, 'ERR_CONNECTION_TIMED_OUT') ?? '', /demorou/);
    assert.match(motivoDaFalhaDeCarga(-106, 'ERR_INTERNET_DISCONNECTED') ?? '', /internet/);
  });

  it('agrupa os erros de certificado e mostra o código cru do resto', () => {
    assert.match(motivoDaFalhaDeCarga(-202, 'ERR_CERT_AUTHORITY_INVALID') ?? '', /certificado/);
    assert.equal(
      motivoDaFalhaDeCarga(-999, 'ERR_INESPERADO'),
      'O carregamento falhou (ERR_INESPERADO).',
    );
    assert.equal(motivoDaFalhaDeCarga(-999, ''), 'O carregamento falhou (erro -999).');
  });
});

describe('motivoDoProcessoEncerrado', () => {
  it('o encerramento normal (guia fechada) não vira página de falha', () => {
    assert.equal(motivoDoProcessoEncerrado('clean-exit'), null);
  });

  it('travou, sem memória ou encerrado de fora têm cada um o seu motivo', () => {
    assert.match(motivoDoProcessoEncerrado('crashed') ?? '', /travou/);
    assert.match(motivoDoProcessoEncerrado('oom') ?? '', /memória/);
    assert.match(motivoDoProcessoEncerrado('killed') ?? '', /outro programa/);
  });
});

describe('htmlDaPaginaDeFalha', () => {
  it('escapa o que vem da página e só põe botão para endereço http(s)', () => {
    const html = htmlDaPaginaDeFalha({
      titulo: 'Não foi possível carregar <script>',
      motivo: 'O servidor "caiu"',
      tema: 'dark',
      acao: { rotulo: 'Tentar de novo', url: 'javascript:alert(1)' },
    });
    assert.doesNotMatch(html, /<script>/);
    assert.match(html, /&lt;script&gt;/);
    assert.match(html, /&quot;caiu&quot;/);
    assert.doesNotMatch(html, /javascript:/);

    const comBotao = htmlDaPaginaDeFalha({
      titulo: 'x',
      motivo: 'y',
      tema: 'light',
      acao: { rotulo: 'Tentar de novo', url: 'https://base.example/mge?a=1&b=2' },
    });
    assert.match(comBotao, /href="https:\/\/base\.example\/mge\?a=1&amp;b=2"/);
    assert.match(comBotao, /--fundo:#f1f5f9/);
  });

  it('em andamento é status ocupado, sem o ícone de alerta', () => {
    const html = htmlDaPaginaDeFalha({
      titulo: 'Reiniciando',
      motivo: 'm',
      tema: 'dark',
      emAndamento: true,
    });
    assert.match(html, /role="status" aria-busy="true"/);
    assert.match(html, /class="anel"/);
  });

  it('a URL da página é reconhecida como página de falha', () => {
    const url = urlDaPaginaDeFalha({ titulo: 't', motivo: 'm', tema: 'dark' });
    assert.equal(ehPaginaDeFalha(url), true);
    assert.equal(ehPaginaDeFalha('https://base.example/'), false);
  });
});

describe('enderecoParaNovaTentativa', () => {
  it('endereço comum volta como estava, com a query', () => {
    const busca = 'https://www.google.com/search?q=hub+snk';
    assert.equal(enderecoParaNovaTentativa(busca), busca);
  });

  it('retorno de login na query volta à URL inicial da guia, ou à origem e caminho', () => {
    const retorno = 'https://login.example/callback?code=abc&state=xyz';
    assert.equal(
      enderecoParaNovaTentativa(retorno, 'https://erp.example/mge/'),
      'https://erp.example/mge/',
    );
    assert.equal(enderecoParaNovaTentativa(retorno), 'https://login.example/callback');
    assert.equal(
      enderecoParaNovaTentativa('https://x.example/sso?Session_State=1&ID_TOKEN=2'),
      'https://x.example/sso',
    );
  });

  it('token no fragmento também é tirado', () => {
    assert.equal(
      enderecoParaNovaTentativa('https://app.example/#access_token=eyJ.x.y&token_type=bearer'),
      'https://app.example/',
    );
  });

  it('endereço inválido volta à URL inicial', () => {
    assert.equal(
      enderecoParaNovaTentativa('não é url', 'https://erp.example/'),
      'https://erp.example/',
    );
    assert.equal(enderecoParaNovaTentativa('não é url'), '');
  });
});

describe('entradaQueSobraNoHistorico', () => {
  const falha = urlDaPaginaDeFalha({ titulo: 't', motivo: 'm', tema: 'dark' });
  const ruim = 'https://base.example/fora';

  it('com a página de falha na tela, a entrada do endereço ruim logo antes sobra', () => {
    assert.equal(entradaQueSobraNoHistorico(['https://boa.example/', ruim, falha], 2, ruim), 1);
  });

  it('depois de tentar de novo, a página de falha que ficou para trás sobra', () => {
    assert.equal(entradaQueSobraNoHistorico(['https://boa.example/', falha, ruim], 2, ''), 1);
  });

  it('não mexe no histórico comum nem no começo dele', () => {
    assert.equal(
      entradaQueSobraNoHistorico(['https://a.example/', 'https://b.example/'], 1, ''),
      -1,
    );
    assert.equal(entradaQueSobraNoHistorico([falha], 0, ruim), -1);
    assert.equal(entradaQueSobraNoHistorico(['https://boa.example/', falha], 1, ruim), -1);
  });
});

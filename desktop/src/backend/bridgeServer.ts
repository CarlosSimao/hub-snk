/**
 * Serviço local que o backend chama (`src/sankhya/ponteDoDesktop.ts`) para o que só o
 * Electron consegue fazer: cofre de credenciais e de segredos, captura de sessão,
 * consultas ao `service.sbr` de dentro da página logada, a credencial de banco do Vault
 * e o reinício do aplicativo.
 * Porta fixa, token de arquivo (`x-hub-token`) e só em 127.0.0.1.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import type { ReadableStream as ReadableStreamWeb } from 'node:stream/web';
import { app, dialog } from 'electron';
import { BRIDGE_HOST, BRIDGE_PORT } from '../config';
import { garantirToken } from './tokenStore';
import { logEvento } from '../log';
import { atualizarAgora } from '../atualizacao';
import * as cofre from '../sankhya/cofreCredenciais';
import * as segredos from './cofreDeSegredos';
import * as navegador from '../sankhya/navegador';
import { entrarComOUsuario } from '../sankhya/autoLoginSankhya';
import { estadoDoLogin, vencimentoDoSankhyaPass } from '../sankhya/loginOcultoSankhya';
import type {
  ArquivoDoMge,
  ConsultorDeAgenda,
  ResultadoFetch,
} from '../sankhya/janelaAgendaOculta';
import type { TabManager } from '../interface/tabs';
import {
  criarOcorrencia,
  usuarioLogado,
  type Chamar,
  type Resultado,
} from '../sankhya/ocorrencias';
import {
  baixarAnexoDoFormulario,
  baixarAnexoDoSistema,
  consultarSolicitacao,
} from '../sankhya/solicitacaoServicos';
import * as vault from '../sankhya/vault';

function lerCorpo(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let dados = '';
    req.on('data', (pedaco) => (dados += pedaco));
    req.on('end', () => resolve(dados));
    req.on('error', reject);
  });
}

function responderJson(res: ServerResponse, status: number, corpo: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(corpo));
}

/**
 * O backend marca com este cabeçalho o que faz em segundo plano (o alerta da agenda). Sem
 * ele, a chamada é uma ação do usuário: com a sessão caída, abre a janela de login.
 */
const CABECALHO_DE_SEGUNDO_PLANO = 'x-hub-segundo-plano';

function pedidoDoUsuario(req: IncomingMessage): boolean {
  return req.headers[CABECALHO_DE_SEGUNDO_PLANO] !== '1';
}

/** O `chamarNoMge` da janela da Agenda, com o mesmo `interativo` em todas as chamadas. */
function chamarNoMge(agenda: ConsultorDeAgenda, interativo: boolean): Chamar {
  return (serviceName, requestBody, consulta) =>
    agenda.chamarNoMge(serviceName, requestBody, consulta, interativo);
}

/** Nome na rota do login único; os sistemas são `sankhya-erp` e `sankhya-experience`. */
const ROTA_DO_SANKHYA_ID = 'id';

/**
 * Cofre de credenciais — ver `cofreCredenciais.ts`.
 *
 * O `ok` de transporte vai junto porque o cliente do backend (`ponteDoDesktop.ts`) o
 * espera; o estado da credencial em si são os outros campos.
 *
 * `/credentials/id` é o Sankhya ID (e-mail e senha do Experience); `/credentials/<sistema>`,
 * o status e o segredo de um dos sistemas: a sessão dele, com o e-mail e a senha.
 */
function tratarCredenciais(
  req: IncomingMessage,
  res: ServerResponse,
  corpo: string,
  tabs: TabManager | null,
): void {
  // `/credentials/<alvo>` ou `/credentials/<alvo>/reveal`.
  const partes = (req.url ?? '').split('?')[0]?.split('/').filter(Boolean) ?? [];
  const alvo = partes[1] ?? '';
  const acao = partes[2] ?? '';

  if (alvo !== ROTA_DO_SANKHYA_ID && !cofre.ehSistemaValido(alvo)) {
    responderJson(res, 404, { ok: false, erro: `sistema desconhecido: ${alvo}` });
    return;
  }

  if (!cofre.disponivel()) {
    // Sem criptografia real do sistema, gravar seria gravar em claro. Melhor recusar —
    // o motivo muda entre Windows (DPAPI) e Linux (chaveiro), ver cofreCredenciais.
    responderJson(res, 503, { ok: false, erro: cofre.motivoIndisponivel() });
    return;
  }

  if (alvo === ROTA_DO_SANKHYA_ID) {
    tratarSankhyaId(req, res, corpo, acao, tabs);
    return;
  }
  const sistema = alvo;

  if (req.method === 'GET' && acao === 'reveal') {
    responderJson(res, 200, { ok: true, ...cofre.revelar(sistema) });
    return;
  }

  if (req.method === 'GET' && !acao) {
    void responderStatusDaConexao(res, sistema);
    return;
  }

  responderJson(res, 404, { ok: false, erro: `rota desconhecida: ${req.method} ${req.url}` });
}

/**
 * O status do cofre com o que decide o selo da conexão: o pedido ao usuário em aberto (o
 * mesmo do sino) e, no SankhyaOm, o vencimento do Sankhya Pass. Tudo local: nenhuma chamada
 * ao servidor de login. O vencimento do Experience o backend já tem (o token empurrado).
 */
async function responderStatusDaConexao(res: ServerResponse, sistema: cofre.Sistema) {
  const pedido = estadoDoLogin.pedido(sistema)?.motivo ?? '';
  const venceEm = sistema === 'sankhya-erp' ? await vencimentoDoSankhyaPass() : '';
  responderJson(res, 200, { ok: true, ...cofre.status(sistema), pedido, venceEm });
}

/** O Sankhya ID: grava, remove e mostra a senha. Quem consome a senha é `revelar(sistema)`. */
function tratarSankhyaId(
  req: IncomingMessage,
  res: ServerResponse,
  corpo: string,
  acao: string,
  tabs: TabManager | null,
): void {
  if (req.method === 'GET' && acao === 'reveal') {
    responderJson(res, 200, { ok: true, senha: cofre.revelarSenha() });
    return;
  }

  if (req.method === 'POST' && !acao) {
    let dados: { usuario?: string; senha?: string } = {};
    try {
      dados = JSON.parse(corpo || '{}') as { usuario?: string; senha?: string };
    } catch {
      responderJson(res, 400, { ok: false, erro: 'corpo não é JSON válido' });
      return;
    }
    // A senha pode vir vazia: só o Experience a usa, e o SankhyaOm entra só com o e-mail.
    if (!dados.usuario?.trim()) {
      responderJson(res, 400, { ok: false, erro: 'envie { usuario, senha }' });
      return;
    }
    const status = cofre.gravar(dados.usuario, dados.senha ?? '');
    logEvento('sankhya-id-gravado');
    responderJson(res, 200, { ok: true, ...status });
    return;
  }

  if (req.method === 'DELETE' && !acao) {
    const status = cofre.remover();
    logEvento('sankhya-id-removido');
    // Sem Sankhya ID, sessão aberta seria login que ninguém mais pediu. A resposta sai
    // depois do logoff, para a tela reler as conexões já desfeitas.
    void navegador
      .sairDoSankhya(tabs)
      .catch((erro: unknown) => logEvento('sankhya-logoff-falhou', { erro: String(erro) }))
      .finally(() => responderJson(res, 200, { ok: true, ...status }));
    return;
  }

  responderJson(res, 404, { ok: false, erro: `rota desconhecida: ${req.method} ${req.url}` });
}

/**
 * Segredos do backend que não são do Sankhya — ver `cofreDeSegredos.ts`. O valor é
 * opaco para o shell: quem sabe o que ele guarda é o backend.
 */
function tratarSegredos(req: IncomingMessage, res: ServerResponse, corpo: string): void {
  const nome = (req.url ?? '').split('?')[0]?.split('/').filter(Boolean)[1] ?? '';

  if (!segredos.ehSegredoValido(nome)) {
    responderJson(res, 404, { ok: false, erro: `segredo desconhecido: ${nome}` });
    return;
  }

  // Mesma recusa do cofre das credenciais: sem criptografia real, gravar seria em claro.
  if (!cofre.disponivel()) {
    responderJson(res, 503, { ok: false, erro: cofre.motivoIndisponivel() });
    return;
  }

  if (req.method === 'GET') {
    responderJson(res, 200, { ok: true, valor: segredos.lerSegredo(nome) });
    return;
  }

  if (req.method === 'PUT') {
    let dados: { valor?: unknown } = {};
    try {
      dados = JSON.parse(corpo || '{}') as { valor?: unknown };
    } catch {
      responderJson(res, 400, { ok: false, erro: 'corpo não é JSON válido' });
      return;
    }
    if (typeof dados.valor !== 'string' || !dados.valor) {
      responderJson(res, 400, { ok: false, erro: 'envie { valor }' });
      return;
    }
    segredos.gravarSegredo(nome, dados.valor);
    logEvento('segredo-gravado', { nome });
    responderJson(res, 200, { ok: true });
    return;
  }

  if (req.method === 'DELETE') {
    segredos.removerSegredo(nome);
    logEvento('segredo-removido', { nome });
    responderJson(res, 200, { ok: true });
    return;
  }

  responderJson(res, 404, { ok: false, erro: `rota desconhecida: ${req.method} ${req.url}` });
}

/**
 * Login com o usuário (a janela que espera o código) e o vencimento da sessão do SankhyaOm —
 * ver `autoLoginSankhya.ts`.
 */
async function tratarNavegador(
  req: IncomingMessage,
  res: ServerResponse,
  tabs: TabManager | null,
): Promise<void> {
  const partes = (req.url ?? '').split('?')[0]?.split('/').filter(Boolean) ?? [];
  const acao = partes[1] ?? '';
  const sistema = partes[2] ?? '';

  if (!cofre.ehSistemaValido(sistema)) {
    responderJson(res, 404, { ok: false, erro: `sistema desconhecido: ${sistema}` });
    return;
  }

  if (req.method === 'POST' && acao === 'entrar') {
    try {
      const { renovar } = JSON.parse((await lerCorpo(req)) || '{}') as { renovar?: unknown };
      responderJson(res, 200, await entrarComOUsuario(tabs, sistema, renovar === true));
    } catch (err) {
      responderJson(res, 502, {
        ok: false,
        erro: `falha no login: ${(err as Error).message}`,
      });
    }
    return;
  }

  // O vencimento do Experience o backend já tem: é o do token que o shell empurra.
  if (req.method === 'GET' && acao === 'vencimento' && sistema === 'sankhya-erp') {
    responderJson(res, 200, { venceEm: await vencimentoDoSankhyaPass() });
    return;
  }

  responderJson(res, 404, { ok: false, erro: `rota desconhecida: ${req.method} ${req.url}` });
}

/**
 * Consulta feita de dentro da aba ERP: falha dela (sessão expirada, tela fechada) é 409,
 * com a mensagem que a tela do hub mostra ao usuário.
 */
function responderConsultaNaGuia(
  res: ServerResponse,
  resultado: ResultadoFetch,
  consulta: string,
): void {
  if (!resultado.ok) {
    logEvento('bridge-consulta-na-guia-falhou', { consulta, erro: resultado.erro });
    responderJson(res, 409, { erro: resultado.erro ?? 'falha desconhecida' });
    return;
  }
  responderJson(res, 200, { conteudo: resultado.conteudo });
}

/**
 * Anexo de DS: o corpo vai em fluxo para o backend, sem passar inteiro pela memória.
 * Falha antes de começar é 409, como nas consultas; no meio do envio, a conexão é cortada.
 */
function responderArquivoDaGuia(res: ServerResponse, arquivo: ArquivoDoMge): void {
  if (!arquivo.ok) {
    logEvento('bridge-consulta-na-guia-falhou', { consulta: 'ds-anexo', erro: arquivo.erro });
    responderJson(res, 409, { erro: arquivo.erro });
    return;
  }
  const tamanho = arquivo.resposta.headers.get('content-length');
  res.writeHead(200, {
    'content-type': 'application/octet-stream',
    ...(tamanho ? { 'content-length': tamanho } : {}),
  });
  const corpo = arquivo.resposta.body;
  if (!corpo) {
    res.end();
    return;
  }
  Readable.fromWeb(corpo as ReadableStreamWeb<Uint8Array>)
    .on('error', (erro) => {
      logEvento('bridge-anexo-interrompido', { erro: String(erro) });
      res.destroy(erro);
    })
    .pipe(res);
}

/**
 * Solicitação de Serviços (DS) pela janela oculta — ver `solicitacaoServicos.ts`. Só
 * leitura; os caminhos de download são montados aqui, nunca recebidos prontos.
 */
async function tratarSolicitacoes(
  req: IncomingMessage,
  res: ServerResponse,
  agenda: ConsultorDeAgenda,
): Promise<void> {
  const corpo = JSON.parse((await lerCorpo(req)) || '{}') as Record<string, unknown>;
  const codigo = Number(corpo['codigo']);
  if (!Number.isInteger(codigo) || codigo <= 0) {
    responderJson(res, 400, { erro: 'informe { codigo } numérico' });
    return;
  }
  const interativo = pedidoDoUsuario(req);
  const chamar = chamarNoMge(agenda, interativo);
  const baixar = (caminho: string) => agenda.baixarNoMge(caminho, interativo);
  const nomeArquivo = String(corpo['nomeArquivo'] ?? '');

  if (req.url === '/solicitacoes/consultar') {
    const r = await consultarSolicitacao(chamar, codigo);
    if (!r.ok) {
      responderJson(res, 409, { erro: r.erro ?? 'falha na consulta da DS' });
      return;
    }
    responderJson(res, 200, r.corpo);
    return;
  }

  if (req.url === '/solicitacoes/anexo' && corpo['origem'] === 'formulario' && nomeArquivo) {
    responderArquivoDaGuia(res, await baixarAnexoDoFormulario(baixar, codigo, nomeArquivo));
    return;
  }

  const nuAttach = String(corpo['nuAttach'] ?? '');
  const chave = String(corpo['chave'] ?? '');
  if (
    req.url === '/solicitacoes/anexo' &&
    corpo['origem'] === 'sistema' &&
    /^\d+$/.test(nuAttach) &&
    chave &&
    nomeArquivo
  ) {
    responderArquivoDaGuia(
      res,
      await baixarAnexoDoSistema(chamar, baixar, { codigo, nuAttach, nomeArquivo, chave }),
    );
    return;
  }

  responderJson(res, 400, { erro: `pedido inválido: ${req.url}` });
}

/**
 * Credencial de banco do Vault — ver `vault.ts`. `pastas` abre o login quando não há
 * token, e por isso pode esperar o usuário por minutos.
 */
async function tratarVault(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    if (req.url === '/vault/pastas') {
      responderJson(res, 200, { pastas: await vault.listarPastas() });
      return;
    }
    if (req.url === '/vault/segredo') {
      const { mount, pasta, ambiente } = JSON.parse((await lerCorpo(req)) || '{}') as Record<
        string,
        unknown
      >;
      if (
        typeof mount !== 'string' ||
        typeof pasta !== 'string' ||
        !mount ||
        !pasta ||
        !(vault.AMBIENTES_DO_VAULT as readonly unknown[]).includes(ambiente)
      ) {
        responderJson(res, 400, { erro: 'informe { mount, pasta, ambiente: prd|tst }' });
        return;
      }
      const segredo = await vault.lerSegredo(mount, pasta, ambiente as vault.AmbienteDoVault);
      responderJson(res, 200, { segredo });
      return;
    }
    responderJson(res, 404, { erro: `rota desconhecida: ${req.url}` });
  } catch (erro) {
    const status = erro instanceof vault.VaultError ? erro.status : 500;
    logEvento('bridge-vault-falhou', { rota: req.url, status });
    responderJson(res, status, { erro: (erro as Error).message });
  }
}

/**
 * @param tabs Lido a cada requisicao (funcao, nao valor): o servidor sobe junto com a
 *   janela, e guardar a referencia no boot deixaria o bridge preso a um TabManager que
 *   pode ser recriado (`activate` no macOS, janela fechada e reaberta).
 */
export function criarBridgeServer(
  agenda: ConsultorDeAgenda,
  tabs: () => TabManager | null,
  mostrarJanela: () => void = () => {},
): Server {
  const servidor = createServer((req, res) => {
    void (async () => {
      if (req.headers['x-hub-token'] !== garantirToken()) {
        responderJson(res, 401, { erro: 'token inválido' });
        return;
      }

      if (req.method === 'GET' && req.url === '/health') {
        responderJson(res, 200, { ok: true, cofre: cofre.disponivel() });
        return;
      }

      if (req.url?.startsWith('/credentials/')) {
        tratarCredenciais(req, res, await lerCorpo(req), tabs());
        return;
      }

      if (req.url?.startsWith('/segredos/')) {
        tratarSegredos(req, res, await lerCorpo(req));
        return;
      }

      // Fecha e abre de novo: é como a restauração de backup, preparada pelo backend, é
      // aplicada. A resposta sai antes, para o backend não ver a conexão cair no meio; o
      // `before-quit` encerra o backend como em qualquer saída.
      if (req.method === 'POST' && req.url === '/app/reiniciar') {
        logEvento('app-reinicio-pedido');
        responderJson(res, 202, { ok: true });
        setImmediate(() => {
          app.relaunch();
          app.quit();
        });
        return;
      }

      if (req.method === 'POST' && req.url === '/app/atualizar') {
        responderJson(res, 200, { situacao: atualizarAgora() });
        return;
      }

      // Ferramenta da máquina (como a Esteira de Deploy) pedindo para aparecer numa guia,
      // pelo `POST /api/guias/abrir` do backend. A guia é a de um link `localhost` do painel.
      if (req.method === 'POST' && req.url === '/guias/abrir') {
        try {
          const { url, titulo } = JSON.parse((await lerCorpo(req)) || '{}') as {
            url?: unknown;
            titulo?: unknown;
          };
          const guias = tabs();
          if (!guias) {
            responderJson(res, 503, { erro: 'a janela do HUB SNK ainda não abriu' });
            return;
          }
          const nome = typeof titulo === 'string' ? titulo : undefined;
          if (typeof url !== 'string' || !guias.abrirGuiaLocal(url, nome)) {
            responderJson(res, 400, { erro: 'informe { url } de um endereço desta máquina' });
            return;
          }
          mostrarJanela();
          responderJson(res, 200, { ok: true });
        } catch (erro) {
          responderJson(res, 400, { erro: (erro as Error).message });
        }
        return;
      }

      if (req.url?.startsWith('/browser/')) {
        await tratarNavegador(req, res, tabs());
        return;
      }

      if (req.method === 'POST' && req.url === '/agenda/fetch') {
        try {
          const corpo = JSON.parse((await lerCorpo(req)) || '{}') as { de?: string; ate?: string };
          if (!corpo.de || !corpo.ate) {
            responderJson(res, 400, { erro: 'informe { de, ate } em DD/MM/YYYY' });
            return;
          }
          responderConsultaNaGuia(
            res,
            await agenda.buscar(corpo.de, corpo.ate, pedidoDoUsuario(req)),
            'agenda',
          );
        } catch (err) {
          responderJson(res, 500, { erro: String(err) });
        }
        return;
      }

      if (req.method === 'POST' && req.url === '/agenda/negociacoes') {
        try {
          const corpo = JSON.parse((await lerCorpo(req)) || '{}') as { codParceiro?: unknown };
          const codParceiro = String(corpo.codParceiro ?? '');
          if (!/^\d+$/.test(codParceiro)) {
            responderJson(res, 400, { erro: 'informe { codParceiro } numérico' });
            return;
          }
          responderConsultaNaGuia(
            res,
            await agenda.buscarNegociacoes(codParceiro, pedidoDoUsuario(req)),
            'negociacoes',
          );
        } catch (err) {
          responderJson(res, 500, { erro: String(err) });
        }
        return;
      }

      // Ocorrência de agenda (AD_OCOAGE) pela janela oculta — ver `ocorrencias.ts`. Nenhuma
      // ação aceita CODUSU: o usuário é sempre o da sessão. `criar` GRAVA no ERP.
      if (req.method === 'POST' && req.url?.startsWith('/ocorrencias/')) {
        try {
          const corpo = JSON.parse((await lerCorpo(req)) || '{}') as Record<string, unknown>;
          const chamar = chamarNoMge(agenda, pedidoDoUsuario(req));
          const acao = req.url.slice('/ocorrencias/'.length);
          let resultado: Resultado<unknown>;
          if (acao === 'usuario') {
            resultado = await usuarioLogado(chamar);
          } else if (acao === 'criar') {
            const esperado = Number(corpo['codusuEsperado']);
            const criada = await criarOcorrencia(chamar, {
              dtInicial: String(corpo['dtInicial'] ?? ''),
              dtFinal: String(corpo['dtFinal'] ?? ''),
              motivo: String(corpo['motivo'] ?? ''),
              observacao: String(corpo['observacao'] ?? ''),
              codusuEsperado: Number.isInteger(esperado) && esperado > 0 ? esperado : null,
            });
            resultado = criada.ok ? { ok: true, corpo: { mensagem: criada.corpo } } : criada;
          } else {
            responderJson(res, 404, { erro: `ação de ocorrência desconhecida: ${acao}` });
            return;
          }
          if (!resultado.ok) {
            logEvento('bridge-ocorrencia-falhou', { acao, erro: resultado.erro ?? '' });
            responderJson(res, 409, { erro: resultado.erro ?? 'falha na ocorrência' });
            return;
          }
          if (acao === 'criar')
            logEvento('bridge-ocorrencia-criada', { motivo: String(corpo['motivo'] ?? '') });
          responderJson(res, 200, resultado.corpo);
        } catch (err) {
          responderJson(res, 500, { erro: String(err) });
        }
        return;
      }

      if (req.method === 'POST' && req.url?.startsWith('/vault/')) {
        await tratarVault(req, res);
        return;
      }

      if (req.method === 'POST' && req.url?.startsWith('/solicitacoes/')) {
        try {
          await tratarSolicitacoes(req, res, agenda);
        } catch (err) {
          responderJson(res, 500, { erro: String(err) });
        }
        return;
      }

      responderJson(res, 404, { erro: 'rota desconhecida' });
    })();
  });

  // Porta ocupada (outro HUB SNK aberto com as mesmas portas, por exemplo) viraria exceção
  // não tratada, e cofre, Agenda e login automático morreriam sem dizer por quê.
  servidor.once('error', (erro) => {
    logEvento('bridge-servidor-falhou', { erro: String(erro) });
    dialog.showErrorBox(
      'HUB SNK — a ponte com o backend não abriu',
      `A porta ${BRIDGE_PORT} de ${BRIDGE_HOST} não pôde ser aberta (${String(erro)}). ` +
        'Sankhya ID, Agenda e login automático ficam indisponíveis. Feche o outro ' +
        'programa que usa essa porta e abra o HUB SNK de novo.',
    );
  });

  servidor.listen(BRIDGE_PORT, BRIDGE_HOST, () => {
    // Gera o arquivo de token JÁ no boot. Antes ele só nascia na primeira chamada que
    // partisse do shell (o push da sessão do Experience), e num perfil que nunca logou
    // no Experience isso não acontecia nunca — o backend ficava sem token.
    garantirToken();
    logEvento('bridge-servidor-no-ar', { host: BRIDGE_HOST, porta: BRIDGE_PORT });
  });

  return servidor;
}

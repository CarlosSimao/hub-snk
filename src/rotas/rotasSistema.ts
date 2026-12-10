import type { FastifyInstance } from 'fastify';
import type { DadosDeNotificacao } from '../notificacoes/centralDeNotificacoes.ts';
import { isAbsolute } from 'node:path';
import { z } from 'zod';
import pacote from '../../package.json' with { type: 'json' };
import { versaoEhMaisNova } from '../sistema/versao/comparacaoDeVersao.ts';
import { PastaNaoEncontradaError } from '../sistema/pasta.ts';
import {
  selecionarPastaNoSistema,
  SeletorDePastaIndisponivelError,
} from '../sistema/processos/selecionarPasta.ts';
import { consultarUltimaVersaoPublicada } from '../sistema/versao/ultimaVersaoPublicada.ts';
import { lerBranchPadraoDoOrigin } from '../git/branchPadraoDoOrigin.ts';
import { varrerRepositoriosLocais } from '../git/varreduraDeRepositorios.ts';
import { requisicaoVeioDoShell } from './seguranca/autenticacaoDoShell.ts';
import { PonteDoDesktopIndisponivelError } from '../sankhya/ponteDoDesktop.ts';

const MENSAGEM_DO_LOGIN_SUSPENSO =
  'O HUB SNK parou de entrar sozinho no Experience depois de 2 tentativas sem sucesso com a ' +
  'senha salva, para não bloquear o seu Sankhya ID. Se chegou e-mail de desbloqueio do ' +
  'Sankhya ID, desbloqueie pelo e-mail. Depois confira a senha em Configurações › Sankhya ID ' +
  'e clique em Conectar.';

/**
 * O painel reconhece o pedido por este prefixo, seguido de `<sistema>:<desde>`, e põe o
 * botão Entrar na notificação.
 */
export const PREFIXO_DO_PEDIDO_DE_LOGIN = 'sankhya-precisa-do-usuario:';

const SISTEMAS_DO_PEDIDO = ['sankhya-erp', 'sankhya-experience'] as const;
const MOTIVOS_DO_PEDIDO = ['codigo', 'google', 'vencida'] as const;
type SistemaDoPedido = (typeof SISTEMAS_DO_PEDIDO)[number];
type MotivoDoPedido = (typeof MOTIVOS_DO_PEDIDO)[number];

const ENTRAR_NO_SANKHYA_OM =
  'Clique em Entrar: na janela que abrir, faça o login do Google e digite o código do app ' +
  'autenticador. Até lá, a Agenda, as ocorrências e as solicitações não são consultadas.';
const ENTRAR_NO_EXPERIENCE =
  'Clique em Entrar: na janela que abrir, o HUB SNK preenche o e-mail e a senha, e você ' +
  'digita o código que o Sankhya ID mandou por e-mail. Até lá, as OS não são consultadas.';

const AVISO_DO_PEDIDO: Record<
  SistemaDoPedido,
  Record<MotivoDoPedido, { titulo: string; mensagem: string }>
> = {
  'sankhya-erp': {
    codigo: {
      titulo: 'SankhyaOm pede o código do app autenticador',
      mensagem: ENTRAR_NO_SANKHYA_OM,
    },
    google: { titulo: 'SankhyaOm pede o login do Google', mensagem: ENTRAR_NO_SANKHYA_OM },
    vencida: { titulo: 'A sessão do SankhyaOm venceu', mensagem: ENTRAR_NO_SANKHYA_OM },
  },
  'sankhya-experience': {
    codigo: {
      titulo: 'Experience pede o código enviado por e-mail',
      mensagem: ENTRAR_NO_EXPERIENCE,
    },
    google: { titulo: 'Experience pede o login', mensagem: ENTRAR_NO_EXPERIENCE },
    vencida: { titulo: 'A sessão do Experience venceu', mensagem: ENTRAR_NO_EXPERIENCE },
  },
};

export const PREFIXO_DO_SANKHYA_ID_AUSENTE = 'sankhya-id-ausente:';

const AVISO_DO_SANKHYA_ID_AUSENTE: Record<SistemaDoPedido, { titulo: string; mensagem: string }> = {
  'sankhya-erp': {
    titulo: 'Configure o Sankhya ID',
    mensagem:
      'O HUB SNK precisou entrar no SankhyaOm e não há e-mail salvo. Em Configurações › ' +
      'Sankhya, informe o e-mail e clique em Entrar com Google.',
  },
  'sankhya-experience': {
    titulo: 'Configure o Sankhya ID',
    mensagem:
      'O HUB SNK precisou entrar no Experience e não há e-mail e senha salvos. Em ' +
      'Configurações › Sankhya, informe o e-mail e a senha e clique em Conectar.',
  },
};

const esquemaDoSankhyaIdAusente = z.object({ sistema: z.enum(SISTEMAS_DO_PEDIDO) });

const esquemaDoPedidoDeLogin = z.object({
  sistema: z.enum(SISTEMAS_DO_PEDIDO),
  motivo: z.enum(MOTIVOS_DO_PEDIDO),
  desde: z.string().trim().min(1),
});

const TAMANHO_MAXIMO_DO_CAMINHO = 400;
const QUANTIDADE_MAXIMA_DE_PASTAS_VARRIDAS = 20;

const esquemaDeVarreduraDeRepositorios = z.object({
  pastas: z
    .array(
      z
        .string({ error: 'Informe a pasta a varrer.' })
        .trim()
        .min(1, 'Informe a pasta a varrer.')
        .max(
          TAMANHO_MAXIMO_DO_CAMINHO,
          `O caminho deve ter no máximo ${TAMANHO_MAXIMO_DO_CAMINHO} caracteres.`,
        )
        .refine(isAbsolute, 'Informe o caminho absoluto da pasta.'),
    )
    .min(1, 'Selecione ao menos uma pasta.')
    .max(
      QUANTIDADE_MAXIMA_DE_PASTAS_VARRIDAS,
      `Varra no máximo ${QUANTIDADE_MAXIMA_DE_PASTAS_VARRIDAS} pastas por vez.`,
    ),
});

const esquemaDeBranchPadrao = z.object({
  caminho: z
    .string({ error: 'Informe a pasta do repositório.' })
    .trim()
    .min(1, 'Informe a pasta do repositório.')
    .max(
      TAMANHO_MAXIMO_DO_CAMINHO,
      `O caminho deve ter no máximo ${TAMANHO_MAXIMO_DO_CAMINHO} caracteres.`,
    )
    .refine(isAbsolute, 'Informe o caminho absoluto da pasta.'),
});

export interface EncerramentoPeloShell {
  arquivoTokenDoDesktop: string;
  encerrar: () => void;
  /** Emite a notificação de versão nova; sem ela (testes), a rota só responde. */
  emitirNotificacao?: (dados: DadosDeNotificacao) => Promise<unknown>;
  /** Pede ao shell desktop que atualize agora. Sem shell (navegador, testes), não há. */
  atualizarAgora?: () => Promise<{ situacao: SituacaoDoAtualizarAgora }>;
}

/**
 * `reiniciando`: a versão já estava baixada e o aplicativo fecha para instalar.
 * `baixando`: reinicia sozinho quando terminar de baixar. `indisponivel`: sem atualização
 * automática (Mac, navegador, desenvolvimento); quem pediu baixa a versão pela página dela.
 */
export type SituacaoDoAtualizarAgora = 'reiniciando' | 'baixando' | 'indisponivel';

/**
 * Recursos do sistema operacional que não pertencem a nenhum cadastro.
 *
 * A seleção de pasta serve a qualquer campo de caminho do HUB SNK — repositório,
 * WildFly, sankhya-schema-mcp —, por isso não mora nas rotas de cliente.
 */
export function registrarRotasDeSistema(
  servidor: FastifyInstance,
  encerramento: EncerramentoPeloShell,
): void {
  /*
   * A versão vem do package.json, fonte única também para o `npm version`. O
   * rodapé a exibe para que um relato de problema já diga qual versão está
   * rodando, sem o usuário ir procurar.
   */
  servidor.get('/api/sistema/versao', async () => ({ versao: pacote.version }));

  /*
   * Sonda de vida do shell desktop, que espera esta rota antes de mostrar o
   * painel. Não toca disco nem rede: responder já prova que o servidor subiu.
   */
  servidor.get('/api/healthz', async () => ({ ok: true }));

  /*
   * O shell desktop pede o encerramento por aqui antes de fechar, porque no
   * Windows o `kill()` do processo filho não entrega sinal: o backend morreria
   * sem fechar o SQLite nem as conexões. A resposta sai antes de o servidor
   * começar a fechar, para o shell não ver a conexão cair no meio.
   */
  servidor.post('/api/sistema/encerrar', async (requisicao, resposta) => {
    if (!requisicaoVeioDoShell(requisicao, resposta, encerramento.arquivoTokenDoDesktop)) {
      return resposta;
    }

    await resposta.status(202).send({ ok: true });
    setImmediate(encerramento.encerrar);
    return resposta;
  });

  /*
   * O shell para o login automático depois de 2 senhas enviadas sem sucesso, para não
   * bloquear o Sankhya ID. Sem este aviso, o usuário só via os e-mails de bloqueio,
   * reabria o HUB e salvava a senha de novo, e cada uma dessas ações liberava novas
   * tentativas. `desde` identifica a suspensão: as janelas que falham juntas não repetem
   * a notificação.
   */
  servidor.post<{ Body: { desde?: unknown } | undefined }>(
    '/api/sistema/login-automatico-suspenso',
    async (requisicao, resposta) => {
      if (!requisicaoVeioDoShell(requisicao, resposta, encerramento.arquivoTokenDoDesktop)) {
        return resposta;
      }
      const desde = requisicao.body?.desde;
      if (typeof desde !== 'string' || !desde.trim()) {
        return resposta.status(400).send({ mensagem: 'Informe desde, o início da suspensão.' });
      }

      await encerramento.emitirNotificacao?.({
        origem: 'sistema',
        chave: `login-automatico-suspenso:${desde}`,
        titulo: 'Login automático do Sankhya suspenso',
        mensagem: MENSAGEM_DO_LOGIN_SUSPENSO,
        enviarEmail: false,
      });
      return resposta.status(204).send();
    },
  );

  /*
   * Todo login novo no SankhyaOm (Google e código do app autenticador) e no Experience
   * (código por e-mail) passa pelo usuário, e o shell nunca faz o segundo fator. Quando o
   * login para nele, o sino (e o aviso do Windows) pede o login, com o botão que abre a
   * janela para isso. `desde` identifica o pedido: as guias e as janelas que param juntas
   * não o repetem.
   */
  /*
   * Login pedido sem o Sankhya ID salvo: o shell não abre janela nenhuma, só pede, uma vez
   * por sistema (a chave não tem data), que ele seja configurado.
   */
  servidor.post('/api/sistema/sankhya-id-ausente', async (requisicao, resposta) => {
    if (!requisicaoVeioDoShell(requisicao, resposta, encerramento.arquivoTokenDoDesktop)) {
      return resposta;
    }
    const pedido = esquemaDoSankhyaIdAusente.safeParse(requisicao.body);
    if (!pedido.success) {
      return resposta.status(400).send({ mensagem: 'Informe o sistema.' });
    }

    const { sistema } = pedido.data;
    await encerramento.emitirNotificacao?.({
      origem: 'sistema',
      chave: `${PREFIXO_DO_SANKHYA_ID_AUSENTE}${sistema}`,
      ...AVISO_DO_SANKHYA_ID_AUSENTE[sistema],
      enviarEmail: false,
    });
    return resposta.status(204).send();
  });

  servidor.post('/api/sistema/sankhya-precisa-do-usuario', async (requisicao, resposta) => {
    if (!requisicaoVeioDoShell(requisicao, resposta, encerramento.arquivoTokenDoDesktop)) {
      return resposta;
    }
    const pedido = esquemaDoPedidoDeLogin.safeParse(requisicao.body);
    if (!pedido.success) {
      return resposta
        .status(400)
        .send({ mensagem: 'Informe o sistema, o motivo e desde, o início do pedido.' });
    }

    const { sistema, motivo, desde } = pedido.data;
    await encerramento.emitirNotificacao?.({
      origem: 'sistema',
      chave: `${PREFIXO_DO_PEDIDO_DE_LOGIN}${sistema}:${desde}`,
      ...AVISO_DO_PEDIDO[sistema][motivo],
      enviarEmail: false,
    });
    return resposta.status(204).send();
  });

  /*
   * Separada da rota acima de propósito: a versão instalada é leitura local e
   * instantânea, enquanto esta fala com o GitHub e pode demorar ou falhar.
   * Juntar as duas seguraria o rodapé refém da rede.
   *
   * Sem release publicada, sem internet ou com a versão local à frente da
   * publicada, a resposta é a mesma: `atualizacaoDisponivel: false` e nenhuma
   * URL — a tela não tem o que mostrar.
   */
  servidor.get('/api/sistema/atualizacao', async () => {
    const publicada = await consultarUltimaVersaoPublicada();
    const atualizacaoDisponivel =
      publicada !== null && versaoEhMaisNova(publicada.versao, pacote.version);

    if (atualizacaoDisponivel) {
      // A notificação é um extra: falhar ao gravá-la não pode esconder a versão nova do rodapé.
      await encerramento
        .emitirNotificacao?.({
          origem: 'sistema',
          tag: 'atualização',
          chave: `atualizacao:${publicada.versao}`,
          titulo: `Versão ${publicada.versao} disponível`,
          mensagem: 'No aplicativo, ela é baixada sozinha e instalada ao reiniciar.',
          enviarEmail: false,
        })
        .catch(() => undefined);
    }

    return {
      versaoInstalada: pacote.version,
      ultimaVersao: publicada?.versao ?? null,
      atualizacaoDisponivel,
      url: atualizacaoDisponivel ? publicada.url : null,
    };
  });

  /*
   * O "Atualizar agora" da notificação de versão nova. Quem troca o instalado é o shell:
   * fora dele, ou sem conseguir falar com ele, a resposta é `indisponivel`.
   */
  servidor.post('/api/sistema/atualizar', async () => {
    if (!encerramento.atualizarAgora) {
      return { situacao: 'indisponivel' };
    }
    try {
      return await encerramento.atualizarAgora();
    } catch (erro) {
      if (erro instanceof PonteDoDesktopIndisponivelError) {
        return { situacao: 'indisponivel' };
      }
      throw erro;
    }
  });

  /*
   * O diálogo é aberto no servidor porque só ele enxerga o caminho absoluto: o
   * navegador entrega apenas nomes relativos. Cancelar responde 204, sem caminho.
   */
  servidor.post('/api/sistema/selecionar-pasta', async (_requisicao, resposta) => {
    try {
      const caminho = await selecionarPastaNoSistema();
      return caminho === null ? resposta.status(204).send() : { caminho };
    } catch (erro) {
      if (erro instanceof SeletorDePastaIndisponivelError) {
        return resposta.status(503).send({ mensagem: erro.message });
      }
      throw erro;
    }
  });

  /*
   * Sugestão para o campo "Branch principal" do cadastro: a branch padrão do `origin`,
   * lida do disco. `null` quando a pasta não a registra; o usuário digita.
   */
  servidor.get('/api/sistema/branch-padrao', async (requisicao, resposta) => {
    const consulta = esquemaDeBranchPadrao.safeParse(requisicao.query);
    if (!consulta.success) {
      const primeiraMensagem = consulta.error.issues[0]?.message ?? 'Dados inválidos.';
      return resposta.status(400).send({ mensagem: primeiraMensagem });
    }

    return { branchPadrao: await lerBranchPadraoDoOrigin(consulta.data.caminho) };
  });

  /*
   * Varredura das pastas escolhidas na importação de repositórios locais. É
   * leitura de disco, sem gravar nada — o cadastro só acontece quando o usuário
   * conclui o assistente.
   */
  servidor.post('/api/sistema/repositorios-locais', async (requisicao, resposta) => {
    const dados = esquemaDeVarreduraDeRepositorios.safeParse(requisicao.body);
    if (!dados.success) {
      const primeiraMensagem = dados.error.issues[0]?.message ?? 'Dados inválidos.';
      return resposta.status(400).send({ mensagem: primeiraMensagem });
    }

    try {
      return { repositorios: await varrerRepositoriosLocais(dados.data.pastas) };
    } catch (erro) {
      if (erro instanceof PastaNaoEncontradaError) {
        return resposta.status(404).send({ mensagem: erro.message });
      }
      throw erro;
    }
  });
}

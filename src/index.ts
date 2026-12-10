import fastifyStatic from '@fastify/static';
import pacote from '../package.json' with { type: 'json' };
import Fastify from 'fastify';
import type { FSWatcher } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { aplicarRestauracaoPendente } from './backup/restauracaoPendente.ts';
import { ServicoDeBackup } from './backup/servicoDeBackup.ts';
import { CliDoAutosyncProcesso } from './autosync/cliDoAutosyncProcesso.ts';
import { baixarPacoteDoAutosync } from './autosync/pacoteDoGithub.ts';
import { ServicoDoAutosync } from './autosync/servicoDoAutosync.ts';
import { configuracao } from './configuracao.ts';
import { ClienteDoDrive } from './drive/clienteDoDrive.ts';
import { CofreDoDriveNaPonte } from './drive/cofreDoDrive.ts';
import { ContaDoGoogle } from './drive/contaDoGoogle.ts';
import {
  ENDERECO_DA_CONTA_OPENID,
  ESCOPO_DO_DIRETORIO,
  OrganogramaDoGoogle,
} from './drive/organogramaDoGoogle.ts';
import {
  ArquivoDeDadosInvalidoError,
  EsquemaMaisNovoError,
} from './repositorio/arquivo/arquivoDeDados.ts';
import { RepositorioClientesArquivo } from './repositorio/arquivo/repositorioClientesArquivo.ts';
import { RepositorioConfiguracaoArquivo } from './repositorio/arquivo/repositorioConfiguracaoArquivo.ts';
import { RepositorioLembretesArquivo } from './repositorio/arquivo/repositorioLembretesArquivo.ts';
import { RepositorioContatosArquivo } from './repositorio/arquivo/repositorioContatosArquivo.ts';
import {
  NOME_DO_ARQUIVO_DOS_EVENTOS_SEM_COBRANCA,
  RepositorioEventosSemCobrancaArquivo,
} from './repositorio/arquivo/repositorioEventosSemCobrancaArquivo.ts';
import { RepositorioLocalArquivo } from './repositorio/arquivo/repositorioLocalArquivo.ts';
import { RepositorioNotificacoesArquivo } from './repositorio/arquivo/repositorioNotificacoesArquivo.ts';
import { AgendadorDeLembretes } from './notificacoes/agendadorDeLembretes.ts';
import { AvisoDeDashboardsImplantados } from './notificacoes/avisoDeDashboardsImplantados.ts';
import { VerificadorDeSincroniaGit } from './notificacoes/verificadorDeSincroniaGit.ts';
import { coletarSituacoes } from './git/cacheDeSituacao.ts';
import { consultarRemotoDosRepositorios } from './git/consultaDoRemoto.ts';
import { CentralDeNotificacoes } from './notificacoes/centralDeNotificacoes.ts';
import { EnviadorDeEmail } from './notificacoes/enviadorDeEmail.ts';
import { ArquivoDeEstadoDoAlertaDaAgenda } from './notificacoes/estadoDoAlertaDaAgenda.ts';
import { VerificadorDaAgendaDoDia } from './notificacoes/verificadorDaAgendaDoDia.ts';
import { AvisoDeVencimentoDaSessao } from './notificacoes/avisoDeVencimentoDaSessao.ts';
import {
  cadastrarSolicitanteComGestores,
  gestorDoSolicitante,
} from './sankhya/contatoDoSolicitante.ts';
import { SolicitacoesDeServico, type SolicitanteDaDs } from './sankhya/solicitacaoServicos.ts';
import { registrarAutenticacaoDoPainel } from './rotas/seguranca/autenticacaoDoPainel.ts';
import { registrarProtecaoDeOrigem } from './rotas/seguranca/protecaoDeOrigem.ts';
import { registrarRotasDeAtalhos } from './rotas/rotasAtalhos.ts';
import { registrarRotasDeGuias } from './rotas/rotasGuias.ts';
import { registrarRotasDeBackup } from './rotas/rotasBackup.ts';
import { registrarRotasDaContaDoGoogle } from './rotas/rotasDrive.ts';
import { registrarRotasDeSuporte } from './rotas/rotasSuporte.ts';
import { ServicoDeRelatos } from './suporte/servicoDeRelatos.ts';
import { registrarRotasDeAutosync } from './rotas/rotasAutosync.ts';
import { registrarRotasDeClientes } from './rotas/rotasClientes.ts';
import { registrarRotasDeConfiguracao } from './rotas/rotasConfiguracao.ts';
import { registrarRotasDeContatos } from './rotas/rotasContatos.ts';
import { registrarRotasDeEmail } from './rotas/rotasEmail.ts';
import { registrarRotasDeGit } from './rotas/rotasGit.ts';
import { registrarRotasDeKanban } from './rotas/rotasKanban.ts';
import { registrarRotasDeMcp } from './rotas/rotasMcp.ts';
import { registrarRotasDoTrello } from './rotas/rotasTrello.ts';
import { registrarRotasDeAgenda } from './rotas/rotasAgenda.ts';
import { registrarRotasDeLembretes } from './rotas/rotasLembretes.ts';
import { registrarRotasDeLocal } from './rotas/rotasLocal.ts';
import { registrarRotasDeNotificacoes } from './rotas/rotasNotificacoes.ts';
import { registrarRotasDeOs } from './rotas/rotasOs.ts';
import { registrarRotasDeSankhya } from './rotas/rotasSankhya.ts';
import { registrarRotasDeSistema } from './rotas/rotasSistema.ts';
import { registrarRotasDoVault } from './rotas/rotasVault.ts';
import { registrarRotasDeWebConnection } from './rotas/rotasWebConnection.ts';
import { analisarEscopo } from './kanban/ia/analiseDeEscopo.ts';
import { ArquivoDeTarefas } from './kanban/arquivoDeTarefas.ts';
import { KanbanDosProjetos } from './kanban/kanbanDosProjetos.ts';
import { ContaDoTrello, CofreDoTrelloNaPonte } from './kanban/trello/contaDoTrello.ts';
import { PublicacaoNoTrello } from './kanban/trello/publicacaoNoTrello.ts';
import { AgendaRecursos } from './sankhya/agenda.ts';
import { importarAgendaDoPeriodo, situacaoDoDiaDoParceiro } from './sankhya/consultasDaAgenda.ts';
import { Credenciais } from './sankhya/credenciais.ts';
import { registrarAcaoDoUsuario } from './sankhya/acaoDoUsuario.ts';
import { Experience } from './sankhya/experience.ts';
import { PonteDoDesktop } from './sankhya/ponteDoDesktop.ts';
import { SessaoDoDesktop } from './sankhya/sessaoDoDesktop.ts';
import { Vault } from './sankhya/vault.ts';
import { abrirNoNavegadorPadrao } from './sistema/processos/abrirNoNavegador.ts';
import { abrirShellNaPasta } from './sistema/processos/abrirShell.ts';
import { selecionarArquivoNoSistema, TIPO_BACKUP } from './sistema/processos/selecionarArquivo.ts';
import { dataHoraLocal } from './notificacoes/relogio.ts';
import { observarAlteracoesNosDados, type CacheDescartavel } from './sistema/observadorDeDados.ts';

async function iniciarServidor(): Promise<void> {
  const servidor = Fastify({
    /*
     * Sem terminal, o log vai para arquivo (o shell desktop grava a saída em
     * `backend.log`), e os códigos de cor ANSI só atrapalhariam a leitura.
     */
    logger: {
      transport: {
        target: 'pino-pretty',
        options: { colorize: Boolean(process.stdout.isTTY) },
      },
    },
    /*
     * Sem isso, uma conexão de log ao vivo (SSE) aberta seguraria o `close()`
     * do encerramento para sempre.
     */
    forceCloseConnections: true,
  });

  /* Antes de qualquer rota: vale também para os arquivos estáticos. */
  registrarProtecaoDeOrigem(servidor);
  registrarAcaoDoUsuario(servidor);
  registrarAutenticacaoDoPainel(servidor, {
    arquivoTokenDoDesktop: configuracao.ponteDoDesktopTokenFile,
    desligada: configuracao.autenticacaoDoPainelDesligada,
  });

  await servidor.register(fastifyStatic, { root: configuracao.diretorioPublico });

  /*
   * Backup escolhido para restaurar na sessão anterior. Tem de ser antes de qualquer
   * repositório ler a pasta de dados e de o SQLite abrir: é a única hora em que os
   * arquivos podem ser trocados.
   */
  const restauracao = await aplicarRestauracaoPendente({
    pastaDeEstado: configuracao.pastaDeEstadoDoBackup,
    diretorioDeDados: configuracao.diretorioDeDados,
    versaoDoAplicativo: pacote.version,
    agora: new Date(),
  });

  const repositorioDeClientes = new RepositorioClientesArquivo(configuracao.diretorioDeDados);
  const repositorioDeConfiguracao = new RepositorioConfiguracaoArquivo(
    configuracao.diretorioDeDados,
  );
  const repositorioLocal = new RepositorioLocalArquivo(configuracao.diretorioDeDados);
  const ponteDoDesktop = new PonteDoDesktop(
    configuracao.ponteDoDesktopUrl,
    configuracao.ponteDoDesktopTokenFile,
  );
  const sessaoDoDesktop = new SessaoDoDesktop();
  const credenciaisSankhya = new Credenciais(ponteDoDesktop, sessaoDoDesktop);
  // O alerta da agenda roda sozinho: com a sessão caída, ele falha em vez de abrir a janela
  // de login do shell, que é só para quando o usuário pede algo.
  const credenciaisEmSegundoPlano = new Credenciais(ponteDoDesktop, sessaoDoDesktop, {
    segundoPlano: true,
  });
  const agendaDeRecursos = new AgendaRecursos(configuracao.diretorioDeDados);
  const kanbanDosProjetos = new KanbanDosProjetos(configuracao.diretorioDeDados);
  const arquivoDeTarefas = new ArquivoDeTarefas(kanbanDosProjetos, async (clienteId, projetoId) => {
    const cliente = await repositorioDeClientes.buscarPorId(clienteId);
    const projeto = cliente?.projetos.find((item) => item.id === projetoId);
    return { cliente: cliente?.nome ?? '', projeto: projeto?.nome ?? '' };
  });
  const experience = new Experience(credenciaisSankhya);
  const repositorioDeLembretes = new RepositorioLembretesArquivo(configuracao.diretorioDeDados);
  const repositorioDeContatos = new RepositorioContatosArquivo(configuracao.diretorioDeDados);
  const repositorioDeEventosSemCobranca = new RepositorioEventosSemCobrancaArquivo(
    configuracao.diretorioDeDados,
  );
  const enviadorDeEmail = new EnviadorDeEmail(repositorioDeConfiguracao);
  const caminhoDaLogo = join(configuracao.diretorioPublico, 'img', 'icone-192.png');
  const registradorDasNotificacoes = {
    info: (mensagem: string) => servidor.log.info(mensagem),
    warn: (mensagem: string) => servidor.log.warn(mensagem),
  };
  const centralDeNotificacoes = new CentralDeNotificacoes(
    new RepositorioNotificacoesArquivo(configuracao.diretorioDeDados),
    enviadorDeEmail,
    registradorDasNotificacoes,
  );
  const agendadorDeLembretes = new AgendadorDeLembretes({
    lembretes: repositorioDeLembretes,
    clientes: repositorioDeClientes,
    contatos: repositorioDeContatos,
    caminhoDaLogo,
    emitir: (dados) => centralDeNotificacoes.emitir(dados),
    agora: () => new Date(),
    registrador: registradorDasNotificacoes,
  });
  const avisoDeDashboards = new AvisoDeDashboardsImplantados({
    clientes: repositorioDeClientes,
    emitir: (dados) => centralDeNotificacoes.emitir(dados),
    agora: () => new Date(),
    registrador: registradorDasNotificacoes,
  });
  const verificadorDeSincroniaGit = new VerificadorDeSincroniaGit({
    clientes: repositorioDeClientes,
    configuracao: repositorioDeConfiguracao,
    consultarRemotos: consultarRemotoDosRepositorios,
    coletarSituacoes,
    emitir: (dados) => centralDeNotificacoes.emitir(dados),
    registrador: registradorDasNotificacoes,
  });
  const contaDoOrganograma = new ContaDoGoogle({
    credencial: configuracao.credencialDoGoogle,
    cofre: new CofreDoDriveNaPonte(ponteDoDesktop, 'google-organograma'),
    abrirNoNavegador: abrirNoNavegadorPadrao,
    nome: 'Organograma do Google',
    escopos: [ESCOPO_DO_DIRETORIO, 'email'],
    enderecoDaConta: ENDERECO_DA_CONTA_OPENID,
  });
  const organogramaDoGoogle = new OrganogramaDoGoogle(contaDoOrganograma);
  const cadastrarSolicitante = (solicitante: SolicitanteDaDs | null) =>
    cadastrarSolicitanteComGestores(
      repositorioDeContatos,
      solicitante,
      organogramaDoGoogle,
      registradorDasNotificacoes,
    );
  const solicitacoesDoUsuario = new SolicitacoesDeServico(credenciaisSankhya);
  const solicitacoesDoAlerta = new SolicitacoesDeServico(credenciaisEmSegundoPlano);
  const experienceDoAlerta = new Experience(credenciaisEmSegundoPlano);
  const consultarGestorNasSolicitacoes =
    (solicitacoes: SolicitacoesDeServico) => async (codigoDaDs: number) => {
      const { solicitante } = await solicitacoes.consultar(codigoDaDs);
      const { contatoId } = await cadastrarSolicitante(solicitante);
      return gestorDoSolicitante(codigoDaDs, contatoId, await repositorioDeContatos.listar());
    };
  const verificadorDaAgenda = new VerificadorDaAgendaDoDia({
    configuracao: repositorioDeConfiguracao,
    emitir: (dados) => centralDeNotificacoes.emitir(dados),
    jaEmitida: (chave) => centralDeNotificacoes.jaEmitida(chave),
    atualizarAgendaDoPeriodo: async (de, ate, codusuAlvo) => {
      await importarAgendaDoPeriodo({
        agenda: agendaDeRecursos,
        credenciais: credenciaisEmSegundoPlano,
        periodo: { de, ate },
        codusuAlvo,
      });
    },
    eventosDoDia: (dia) => agendaDeRecursos.eventos(`${dia} 00:00:00`, `${dia} 23:59:59`),
    decisoesDeCobranca: () => repositorioDeEventosSemCobranca.listar(),
    gestorDoSolicitante: consultarGestorNasSolicitacoes(solicitacoesDoAlerta),
    situacaoDoDia: async (codparc, dia) => {
      const { situacao } = await situacaoDoDiaDoParceiro({
        credenciais: credenciaisEmSegundoPlano,
        experience: experienceDoAlerta,
        codparc,
        dia,
      });
      return situacao;
    },
    contatos: () => repositorioDeContatos.listar(),
    solicitanteComoContato: async (codigoDaDs) => {
      const { solicitante } = await solicitacoesDoAlerta.consultar(codigoDaDs);
      return (await cadastrarSolicitante(solicitante)).contatoId;
    },
    caminhoDaLogo,
    agora: () => new Date(),
    registrador: registradorDasNotificacoes,
    estado: new ArquivoDeEstadoDoAlertaDaAgenda(
      join(configuracao.pastaDeLog, '..', 'alerta-da-agenda'),
    ),
  });
  const avisoDeVencimentoDaSessao = new AvisoDeVencimentoDaSessao({
    vencimentos: async () => [
      { sistema: 'sankhya-erp', venceEm: await credenciaisSankhya.vencimentoDoSankhyaOm() },
      {
        sistema: 'sankhya-experience',
        venceEm: (await credenciaisSankhya.status('sankhya-experience')).sessaoExpiraEm,
      },
    ],
    terceiro: async () => (await repositorioDeConfiguracao.ler()).terceiro,
    emitir: (dados) => centralDeNotificacoes.emitir(dados),
    agora: () => new Date(),
    registrador: registradorDasNotificacoes,
  });

  const contaDoGoogle = new ContaDoGoogle({
    credencial: configuracao.credencialDoGoogle,
    cofre: new CofreDoDriveNaPonte(ponteDoDesktop),
    abrirNoNavegador: abrirNoNavegadorPadrao,
  });
  const clienteDoDrive = new ClienteDoDrive(contaDoGoogle);
  const servicoDeBackup = new ServicoDeBackup({
    diretorioDeDados: configuracao.diretorioDeDados,
    pastaDeEstado: configuracao.pastaDeEstadoDoBackup,
    versaoDoAplicativo: pacote.version,
    nomeDaMaquina: hostname(),
    lerConfiguracao: async () => (await repositorioDeConfiguracao.ler()).backup,
    conta: contaDoGoogle,
    drive: clienteDoDrive,
    agora: () => new Date(),
    registrador: registradorDasNotificacoes,
    emitirNotificacao: (dados) => centralDeNotificacoes.emitir(dados),
  });

  registrarRotasDaContaDoGoogle(servidor, '/api/drive', contaDoGoogle, () =>
    servicoDeBackup.esquecerDrive(),
  );
  registrarRotasDaContaDoGoogle(servidor, '/api/organograma', contaDoOrganograma);
  registrarRotasDeBackup(servidor, {
    backup: servicoDeBackup,
    configuracao: repositorioDeConfiguracao,
    selecionarArquivoDeBackup: () => selecionarArquivoNoSistema(TIPO_BACKUP),
    reiniciarAplicativo: async () => {
      await ponteDoDesktop.requisitar('/app/reiniciar', { method: 'POST' });
    },
  });

  registrarRotasDeClientes(
    servidor,
    repositorioDeClientes,
    repositorioDeConfiguracao,
    configuracao.ponteDoDesktopTokenFile,
    async (clienteId) => {
      await repositorioDeContatos.desvincularDoCliente(clienteId);
      kanbanDosProjetos.removerDoCliente(clienteId);
    },
    {
      quantos: (idDoCliente, idDoProjeto) =>
        kanbanDosProjetos.demandasDoProjeto(idDoCliente, idDoProjeto).length,
      manterOrfaos: (idDoCliente, idDoProjeto) =>
        kanbanDosProjetos.desvincularDoProjeto(idDoCliente, idDoProjeto),
      renomear: (idDoCliente, idDoProjeto, nome) =>
        kanbanDosProjetos.renomearDoProjeto(idDoCliente, idDoProjeto, nome),
      excluir: (idDoCliente, idDoProjeto) =>
        kanbanDosProjetos.removerDoProjeto(idDoCliente, idDoProjeto),
    },
  );
  registrarRotasDeKanban(servidor, {
    kanban: kanbanDosProjetos,
    clientes: repositorioDeClientes,
    configuracao: repositorioDeConfiguracao,
    analisar: analisarEscopo,
    registrador: servidor.log,
    arquivoDeTarefas,
  });
  const contaDoTrello = new ContaDoTrello(
    configuracao.chaveDaApiDoTrello,
    new CofreDoTrelloNaPonte(ponteDoDesktop),
  );
  const publicacaoNoTrello = new PublicacaoNoTrello({
    diretorioDeDados: configuracao.diretorioDeDados,
    kanban: kanbanDosProjetos,
    conta: contaDoTrello,
    nomeDoCliente: async (clienteId) =>
      (await repositorioDeClientes.buscarPorId(clienteId))?.nome ?? null,
    registrador: registradorDasNotificacoes,
  });
  registrarRotasDoTrello(servidor, {
    conta: contaDoTrello,
    publicacao: publicacaoNoTrello,
    abrirNoNavegador: abrirNoNavegadorPadrao,
  });
  registrarRotasDeMcp(servidor, {
    kanban: kanbanDosProjetos,
    clientes: repositorioDeClientes,
    enderecoDoHub: `http://${configuracao.host}:${configuracao.porta}`,
    arquivoDoToken: configuracao.autenticacaoDoPainelDesligada
      ? ''
      : configuracao.ponteDoDesktopTokenFile,
  });
  registrarRotasDeConfiguracao(servidor, repositorioDeConfiguracao);
  registrarRotasDeGit(servidor, repositorioDeClientes, repositorioDeConfiguracao);
  registrarRotasDeLocal(
    servidor,
    repositorioLocal,
    repositorioDeConfiguracao,
    (dados) => centralDeNotificacoes.emitir(dados),
    configuracao.ponteDoDesktopTokenFile,
  );
  registrarRotasDeAtalhos(servidor, repositorioDeConfiguracao);
  registrarRotasDeGuias(servidor, ponteDoDesktop);
  registrarRotasDeWebConnection(servidor, repositorioDeConfiguracao);

  /*
   * O id da instalação e a fila de relatos ficam ao lado da pasta de log, que é local
   * da máquina. A pasta de dados não serve: ela pode estar num Drive sincronizado, e
   * duas máquinas passariam a dividir o mesmo id.
   */
  const servicoDeRelatos = new ServicoDeRelatos({
    endereco: configuracao.enderecoDoSuporte,
    pastaDeLog: configuracao.pastaDeLog,
    pastaDeEstado: join(configuracao.pastaDeLog, '..', 'suporte'),
    versaoDoAplicativo: pacote.version,
    lerPerfil: async () => (await repositorioDeConfiguracao.ler()).perfil,
    lerIdentificacao: async () => {
      const { nomeDoUsuario, empresaDoUsuario, timeDoUsuario, cargoDoUsuario, emailDoUsuario } =
        await repositorioDeConfiguracao.ler();
      return {
        nome: nomeDoUsuario,
        empresa: empresaDoUsuario,
        time: timeDoUsuario,
        cargo: cargoDoUsuario,
        email: emailDoUsuario,
      };
    },
    registrador: registradorDasNotificacoes,
  });
  registrarRotasDeSuporte(servidor, servicoDeRelatos);
  registrarRotasDeAutosync(
    servidor,
    new ServicoDoAutosync({
      cli: new CliDoAutosyncProcesso({
        pasta: configuracao.pastaDoAutosync,
        pacote: configuracao.pacoteDoAutosync,
        baixarPacote: () => baixarPacoteDoAutosync(),
        pastaDoInstalador: configuracao.pastaDoInstalador,
      }),
      listarClientes: () => repositorioDeClientes.listar(),
      abrirTerminal: (caminho) => abrirShellNaPasta(caminho),
    }),
  );
  let observadorDosDados: FSWatcher | null = null;
  const encerrarOHub = criarEncerramento(async () => {
    agendadorDeLembretes.parar();
    avisoDeDashboards.parar();
    verificadorDeSincroniaGit.parar();
    verificadorDaAgenda.parar();
    avisoDeVencimentoDaSessao.parar();
    servicoDeBackup.parar();
    contaDoGoogle.encerrar();
    contaDoOrganograma.encerrar();
    observadorDosDados?.close();
    await servidor.close();
    agendaDeRecursos.close();
    arquivoDeTarefas.fechar();
    publicacaoNoTrello.parar();
    kanbanDosProjetos.close();
  });
  process.once('SIGINT', encerrarOHub);
  process.once('SIGTERM', encerrarOHub);

  registrarRotasDeSistema(servidor, {
    arquivoTokenDoDesktop: configuracao.ponteDoDesktopTokenFile,
    encerrar: encerrarOHub,
    emitirNotificacao: (dados) => centralDeNotificacoes.emitir(dados),
    atualizarAgora: () => ponteDoDesktop.requisitar('/app/atualizar', { method: 'POST' }),
  });
  registrarRotasDeSankhya(
    servidor,
    credenciaisSankhya,
    sessaoDoDesktop,
    configuracao.ponteDoDesktopTokenFile,
    experience,
    repositorioDeConfiguracao,
  );
  registrarRotasDoVault(servidor, new Vault(ponteDoDesktop));
  registrarRotasDeAgenda(
    servidor,
    agendaDeRecursos,
    repositorioDeClientes,
    repositorioDeConfiguracao,
    credenciaisSankhya,
    experience,
    cadastrarSolicitante,
    {
      decisoes: repositorioDeEventosSemCobranca,
      gestorDoSolicitante: consultarGestorNasSolicitacoes(solicitacoesDoUsuario),
    },
  );
  registrarRotasDeOs(servidor, experience, repositorioDeClientes, repositorioDeConfiguracao);
  registrarRotasDeNotificacoes(
    servidor,
    centralDeNotificacoes,
    enviadorDeEmail,
    repositorioDeContatos,
    caminhoDaLogo,
    repositorioDeConfiguracao,
  );
  registrarRotasDeLembretes(
    servidor,
    repositorioDeLembretes,
    repositorioDeClientes,
    repositorioDeContatos,
  );
  registrarRotasDeContatos(servidor, repositorioDeContatos, repositorioDeClientes);
  registrarRotasDeEmail(servidor, repositorioDeContatos, enviadorDeEmail);

  /*
   * Leitura antecipada dos arquivos: arquivo em esquema desconhecido e
   * migração pendente aparecem no terminal, na largada, em vez de virarem erro
   * na primeira tela que o usuário abrir.
   */
  await Promise.all([
    repositorioDeClientes.listar(),
    repositorioDeConfiguracao.ler(),
    repositorioLocal.listarBases(),
    repositorioDeLembretes.listar(),
    repositorioDeContatos.listar(),
    centralDeNotificacoes.listar(),
  ]);

  await servidor.listen({ port: configuracao.porta, host: configuracao.host });
  servidor.log.info(`Dados em ${configuracao.diretorioDeDados}`);

  agendadorDeLembretes.iniciar();
  avisoDeDashboards.iniciar();
  verificadorDeSincroniaGit.iniciar();
  verificadorDaAgenda.iniciar();
  avisoDeVencimentoDaSessao.iniciar();
  servicoDeBackup.iniciar();
  if (restauracao) {
    servidor.log.info(
      restauracao.erro
        ? `Restauração do backup falhou: ${restauracao.erro}`
        : `Backup restaurado; os dados anteriores estão em ${restauracao.copiaAnterior}`,
    );
    // A tela recarregou sem dizer nada: a notificação conta o que aconteceu na largada.
    void centralDeNotificacoes
      .emitir({
        origem: 'sistema',
        chave: `restauracao:${new Date().toISOString()}`,
        titulo: restauracao.erro ? 'A restauração do backup falhou' : 'Backup restaurado',
        mensagem: restauracao.erro
          ? `${restauracao.erro} Os dados que estavam na pasta ficaram guardados em ${restauracao.copiaAnterior}.`
          : `Os dados voltaram ao backup de ${dataHoraLocal(new Date(restauracao.geradoEm))}. ` +
            `Os que estavam antes ficaram guardados em ${restauracao.copiaAnterior}.`,
        enviarEmail: false,
      })
      .catch(() => undefined);
  }
  // Relatos que ficaram sem enviar (sem rede, suporte fora do ar) saem agora.
  void servicoDeRelatos.reenviarPendentes();
  // Importa o que os agentes mudaram nos arquivos de tarefas enquanto o HUB SNK estava fechado.
  void arquivoDeTarefas.iniciar();
  // Leva ao Trello o que mudou com o HUB SNK fechado, inclusive pelos agentes.
  publicacaoNoTrello.iniciar();

  /*
   * A pasta precisa existir para ser vigiada, e numa instalação nova ela só
   * nasceria na primeira gravação.
   */
  await mkdir(configuracao.diretorioDeDados, { recursive: true });

  observadorDosDados = observarAlteracoesNosDados({
    diretorioDeDados: configuracao.diretorioDeDados,
    cachesPorArquivo: new Map<string, CacheDescartavel>([
      ['clientes.json', repositorioDeClientes],
      ['configuracao.json', repositorioDeConfiguracao],
      ['local.json', repositorioLocal],
      ['lembretes.json', repositorioDeLembretes],
      ['contatos.json', repositorioDeContatos],
      [NOME_DO_ARQUIVO_DOS_EVENTOS_SEM_COBRANCA, repositorioDeEventosSemCobranca],
    ]),
    registrador: {
      info: (mensagem) => servidor.log.info(mensagem),
      warn: (mensagem) => servidor.log.warn(mensagem),
    },
  });
}

/**
 * Encerramento limpo: fecha as conexões e o SQLite antes de sair, em vez de
 * deixar o processo morrer no meio de uma gravação. Disparado pelo Ctrl+C do
 * terminal, pelo `SIGTERM` do Linux e do `node --watch`, e pelo shell desktop
 * via `POST /api/sistema/encerrar` — no Windows o `kill()` não entrega sinal.
 *
 * Roda uma vez só: um sinal que chegue durante o pedido do shell não fecha o
 * servidor duas vezes.
 */
function criarEncerramento(fecharRecursos: () => Promise<void>): () => void {
  let jaEncerrando = false;

  return () => {
    if (jaEncerrando) {
      return;
    }
    jaEncerrando = true;

    fecharRecursos()
      .catch((erro: unknown) => {
        console.error('Falha ao encerrar o HUB SNK:', erro);
        process.exitCode = 1;
      })
      .finally(() => process.exit());
  };
}

iniciarServidor().catch((erro: unknown) => {
  /* Problema no arquivo de dados é recado para o usuário, não pilha de chamadas. */
  if (erro instanceof EsquemaMaisNovoError || erro instanceof ArquivoDeDadosInvalidoError) {
    console.error(erro.message);
  } else {
    console.error('Falha ao iniciar o HUB SNK:', erro);
  }

  process.exitCode = 1;
});

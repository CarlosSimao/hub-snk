import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type {
  BancoDeDados,
  Base,
  Cliente,
  LinkDoCliente,
  Projeto,
  RepositorioGit,
} from '../../tipos.ts';
import {
  ArquivoDeDadosInvalidoError,
  gravarArquivoDeDados,
  lerArquivoDeDados,
  migrarArquivoDeDados,
  precisaMigrar,
} from './arquivoDeDados.ts';
import { lerBranchPadraoDoOrigin } from '../../git/branchPadraoDoOrigin.ts';
import { normalizarCaminho } from '../../autosync/visaoDoAutosync.ts';
import { FilaDeOperacoes } from './filaDeOperacoes.ts';
import {
  AcessoDeBaseDuplicadoError,
  BaseJaCadastradaError,
  BaseNaoEncontradaError,
  ClienteNaoEncontradoError,
  DiretorioDuplicadoError,
  FavoritoDuplicadoNaImportacaoError,
  LinkNaoEncontradoError,
  NomeDeClienteDuplicadoError,
  NomeDeProjetoDuplicadoError,
  ProjetoNaoEncontradoError,
  RepositorioDuplicadoNaImportacaoError,
  RepositorioNaoEncontradoError,
  UrlDeLinkDuplicadaError,
  UrlDeRepositorioDuplicadaError,
  type DadosDeBancoDeDados,
  type DadosDeBase,
  type DadosDeBaseDeCadastro,
  type DadosDeCliente,
  type DadosDeImportacaoDeBase,
  type DadosDeImportacaoDeCadastro,
  type DadosDeImportacaoDeRepositorio,
  type DadosDeLink,
  type DadosDeProjeto,
  type DadosDeRepositorio,
  type RepositorioClientes,
  type ResultadoDaImportacao,
  type ResultadoDaImportacaoDeCadastros,
  type ResultadoDaImportacaoDeRepositorios,
} from '../repositorioClientes.ts';

const NOME_DO_ARQUIVO = 'clientes.json';
const CHAVE_DO_CORPO = 'clientes';

function normalizarParaComparacao(valor: string): string {
  return valor.trim().toLocaleLowerCase('pt-BR');
}

const DIACRITICOS = /\p{Diacritic}/gu;
const FORA_DE_LETRA_OU_DIGITO = /[^\p{L}\p{N}]+/gu;

/**
 * Só letras e dígitos, minúsculos e sem acento.
 *
 * "NecoTruck", "necotruck" e "Neco Truck" viram a mesma chave — é o que permite
 * a importação reconhecer o cliente já cadastrado escrito de outro jeito.
 */
function chaveAchatadaDeNome(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(DIACRITICOS, '')
    .toLocaleLowerCase('pt-BR')
    .replace(FORA_DE_LETRA_OU_DIGITO, '');
}

/*
 * Quem marca o dashboard implantado é outra aplicação: editar a base no HUB SNK não pode
 * apagar a marca. Ausente continua ausente, para o arquivo não ganhar `false` à toa.
 */
function dashboardImplantadoDe(base: Base): Pick<Base, 'dashboardImplantado'> {
  return typeof base.dashboardImplantado === 'boolean'
    ? { dashboardImplantado: base.dashboardImplantado }
    : {};
}

/**
 * Persistência dos clientes em um único arquivo JSON no disco local.
 *
 * A escrita é atômica (arquivo temporário + rename) para que uma queda no meio
 * da gravação não deixe o arquivo corrompido, e as operações são serializadas
 * em fila para evitar que requisições concorrentes sobrescrevam umas às outras.
 */
/**
 * Cadastro sem branch principal: preenche pelo `origin/HEAD` lido do disco. Sem ele,
 * fica sem o campo — a branch atual não é chute aceitável, pode ser justamente a de
 * uma tarefa.
 */
async function preencherBranchPrincipalDoCliente(cliente: Cliente): Promise<Cliente> {
  const repositorios = await Promise.all(
    cliente.repositorios.map(async (repositorio) => {
      if (repositorio.branchPrincipal || !repositorio.caminhoLocal) {
        return repositorio;
      }

      const branchPrincipal = await lerBranchPadraoDoOrigin(repositorio.caminhoLocal);
      return branchPrincipal ? { ...repositorio, branchPrincipal } : repositorio;
    }),
  );

  return { ...cliente, repositorios };
}

export class RepositorioClientesArquivo implements RepositorioClientes {
  readonly #caminhoDoArquivo: string;
  #clientes: Cliente[] | null = null;
  readonly #fila = new FilaDeOperacoes();

  constructor(diretorioDeDados: string) {
    this.#caminhoDoArquivo = join(diretorioDeDados, NOME_DO_ARQUIVO);
  }

  descartarCache(): void {
    this.#clientes = null;
  }

  async listar(): Promise<Cliente[]> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      return [...clientes].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    });
  }

  async buscarPorId(id: string): Promise<Cliente | undefined> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      return clientes.find((cliente) => cliente.id === id);
    });
  }

  async criar(dados: DadosDeCliente): Promise<Cliente> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      this.#garantirNomeDisponivel(clientes, dados.nome);

      const agora = new Date().toISOString();
      const novoCliente: Cliente = {
        id: randomUUID(),
        nome: dados.nome.trim(),
        anotacoes: '',
        bases: [],
        repositorios: [],
        links: [],
        projetos: [],
        nomesCompletos: [],
        criadoEm: agora,
        atualizadoEm: agora,
      };

      await this.#persistir([...clientes, novoCliente]);
      return novoCliente;
    });
  }

  async atualizar(id: string, dados: DadosDeCliente): Promise<Cliente> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, id);
      this.#garantirNomeDisponivel(clientes, dados.nome, id);

      return this.#substituirCliente(clientes, { ...cliente, nome: dados.nome.trim() });
    });
  }

  async definirAnotacoes(id: string, anotacoes: string): Promise<Cliente> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, id);

      return this.#substituirCliente(clientes, { ...cliente, anotacoes });
    });
  }

  async definirNomesCompletos(id: string, nomesCompletos: string[]): Promise<Cliente> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, id);

      return this.#substituirCliente(clientes, {
        ...cliente,
        nomesCompletos: nomesCompletos.map((nome) => nome.trim()).filter(Boolean),
      });
    });
  }

  async remover(id: string): Promise<void> {
    await this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const restantes = clientes.filter((cliente) => cliente.id !== id);
      if (restantes.length === clientes.length) {
        throw new ClienteNaoEncontradoError(id);
      }

      await this.#persistir(restantes);
    });
  }

  async adicionarBase(idDoCliente: string, dados: DadosDeBase): Promise<Base> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);
      this.#garantirAcessoDisponivel(cliente, dados);

      const novaBase: Base = { id: randomUUID(), ...this.#normalizarDadosDeBase(dados) };
      await this.#substituirCliente(clientes, { ...cliente, bases: [...cliente.bases, novaBase] });
      return novaBase;
    });
  }

  async importarBases(itens: DadosDeImportacaoDeBase[]): Promise<ResultadoDaImportacao> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      this.#garantirImportacaoSemRepeticao(itens);

      const agora = new Date().toISOString();
      let atualizados = [...clientes];
      let clientesCriados = 0;

      for (const item of itens) {
        const resolucao = this.#obterOuCriarClientePorNome(
          atualizados,
          item.nomeDoCliente.trim(),
          agora,
        );
        const cliente = resolucao.cliente;
        atualizados = resolucao.clientes;
        clientesCriados += resolucao.criado ? 1 : 0;

        this.#garantirBaseNaoCadastrada(cliente, item);
        this.#garantirAcessoDisponivel(cliente, item);

        const novaBase: Base = { id: randomUUID(), ...this.#normalizarDadosDeBase(item) };
        const clienteComABase: Cliente = {
          ...cliente,
          bases: [...cliente.bases, novaBase],
          atualizadoEm: agora,
        };
        atualizados = atualizados.map((candidato) =>
          candidato.id === clienteComABase.id ? clienteComABase : candidato,
        );
      }

      await this.#persistir(atualizados);
      return { clientesCriados, basesImportadas: itens.length };
    });
  }

  async importarCadastros(
    itens: DadosDeImportacaoDeCadastro[],
  ): Promise<ResultadoDaImportacaoDeCadastros> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();

      const agora = new Date().toISOString();
      let atualizados = [...clientes];
      const contagem: ResultadoDaImportacaoDeCadastros = {
        clientesCriados: 0,
        basesCriadas: 0,
        basesSubstituidas: 0,
        basesIgnoradas: 0,
      };

      for (const item of itens) {
        const resolucao = this.#obterOuCriarClientePorNome(atualizados, item.nome.trim(), agora);
        atualizados = resolucao.clientes;
        contagem.clientesCriados += resolucao.criado ? 1 : 0;

        let bases = resolucao.cliente.bases;
        for (const base of item.bases) {
          bases = this.#aplicarBaseDoCadastro(bases, base, contagem);
        }

        /* Cliente que só teve bases ignoradas não muda: mexer no `atualizadoEm`
           dele faria a importação parecer ter alterado o que deixou intacto. */
        if (bases === resolucao.cliente.bases) {
          continue;
        }

        const cliente: Cliente = { ...resolucao.cliente, bases, atualizadoEm: agora };
        atualizados = atualizados.map((candidato) =>
          candidato.id === cliente.id ? cliente : candidato,
        );
      }

      await this.#persistir(atualizados);
      return contagem;
    });
  }

  async atualizarBase(idDoCliente: string, idDaBase: string, dados: DadosDeBase): Promise<Base> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);

      const posicao = this.#obterPosicaoDaBase(cliente, idDaBase);
      this.#garantirAcessoDisponivel(cliente, dados, idDaBase);

      // Banco vinculado e dashboard implantado não vêm no formulário: preservá-los é explícito.
      const baseAtual = cliente.bases[posicao] as Base;
      const baseAtualizada: Base = {
        id: idDaBase,
        ...this.#normalizarDadosDeBase(dados),
        ...(baseAtual.bancoDeDados ? { bancoDeDados: baseAtual.bancoDeDados } : {}),
        ...dashboardImplantadoDe(baseAtual),
      };

      const bases = [...cliente.bases];
      bases[posicao] = baseAtualizada;

      await this.#substituirCliente(clientes, { ...cliente, bases });
      return baseAtualizada;
    });
  }

  async removerBase(idDoCliente: string, idDaBase: string): Promise<void> {
    await this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);

      const restantes = cliente.bases.filter((base) => base.id !== idDaBase);
      if (restantes.length === cliente.bases.length) {
        throw new BaseNaoEncontradaError(idDaBase);
      }

      await this.#substituirCliente(clientes, { ...cliente, bases: restantes });
    });
  }

  async definirBancoDeDados(
    idDoCliente: string,
    idDaBase: string,
    dados: DadosDeBancoDeDados,
  ): Promise<BancoDeDados> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);
      const posicao = this.#obterPosicaoDaBase(cliente, idDaBase);

      const bancoDeDados = this.#normalizarDadosDeBancoDeDados(dados);

      const bases = [...cliente.bases];
      bases[posicao] = { ...(bases[posicao] as Base), bancoDeDados };

      await this.#substituirCliente(clientes, { ...cliente, bases });
      return bancoDeDados;
    });
  }

  async removerBancoDeDados(idDoCliente: string, idDaBase: string): Promise<void> {
    await this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);
      const posicao = this.#obterPosicaoDaBase(cliente, idDaBase);

      const { bancoDeDados: _bancoRemovido, ...baseSemBanco } = cliente.bases[posicao] as Base;
      const bases = [...cliente.bases];
      bases[posicao] = baseSemBanco;

      await this.#substituirCliente(clientes, { ...cliente, bases });
    });
  }

  async adicionarRepositorio(
    idDoCliente: string,
    dados: DadosDeRepositorio,
  ): Promise<RepositorioGit> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);
      const dadosNormalizados = this.#normalizarDadosDeRepositorio(dados);
      this.#garantirRepositorioDisponivel(cliente, dadosNormalizados);

      const novoRepositorio: RepositorioGit = {
        id: randomUUID(),
        ...(await this.#completarBranchPrincipal(dadosNormalizados)),
      };
      await this.#substituirCliente(clientes, {
        ...cliente,
        repositorios: [...cliente.repositorios, novoRepositorio],
      });
      return novoRepositorio;
    });
  }

  async importarRepositorios(
    itens: DadosDeImportacaoDeRepositorio[],
  ): Promise<ResultadoDaImportacaoDeRepositorios> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      this.#garantirImportacaoDeRepositoriosSemRepeticao(itens);

      const agora = new Date().toISOString();
      let atualizados = [...clientes];
      let clientesCriados = 0;

      for (const item of itens) {
        const resolucao = this.#obterOuCriarClientePorNome(
          atualizados,
          item.nomeDoCliente.trim(),
          agora,
        );
        const cliente = resolucao.cliente;
        atualizados = resolucao.clientes;
        clientesCriados += resolucao.criado ? 1 : 0;

        const dadosNormalizados = this.#normalizarDadosDeRepositorio(item);
        this.#garantirRepositorioDisponivel(cliente, dadosNormalizados);

        const novoRepositorio: RepositorioGit = {
          id: randomUUID(),
          ...(await this.#completarBranchPrincipal(dadosNormalizados)),
        };
        const clienteComORepositorio: Cliente = {
          ...cliente,
          repositorios: [...cliente.repositorios, novoRepositorio],
          atualizadoEm: agora,
        };
        atualizados = atualizados.map((candidato) =>
          candidato.id === clienteComORepositorio.id ? clienteComORepositorio : candidato,
        );
      }

      await this.#persistir(atualizados);
      return { clientesCriados, repositoriosImportados: itens.length };
    });
  }

  async atualizarRepositorio(
    idDoCliente: string,
    idDoRepositorio: string,
    dados: DadosDeRepositorio,
  ): Promise<RepositorioGit> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);

      const posicao = cliente.repositorios.findIndex(
        (repositorio) => repositorio.id === idDoRepositorio,
      );
      if (posicao === -1) {
        throw new RepositorioNaoEncontradoError(idDoRepositorio);
      }

      const dadosNormalizados = this.#normalizarDadosDeRepositorio(dados);
      this.#garantirRepositorioDisponivel(cliente, dadosNormalizados, idDoRepositorio);

      const repositorioAtualizado: RepositorioGit = {
        id: idDoRepositorio,
        ...(await this.#completarBranchPrincipal(dadosNormalizados)),
      };
      const repositorios = [...cliente.repositorios];
      repositorios[posicao] = repositorioAtualizado;

      await this.#substituirCliente(clientes, { ...cliente, repositorios });
      return repositorioAtualizado;
    });
  }

  async removerRepositorio(idDoCliente: string, idDoRepositorio: string): Promise<void> {
    await this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);

      const restantes = cliente.repositorios.filter(
        (repositorio) => repositorio.id !== idDoRepositorio,
      );
      if (restantes.length === cliente.repositorios.length) {
        throw new RepositorioNaoEncontradoError(idDoRepositorio);
      }

      await this.#substituirCliente(clientes, { ...cliente, repositorios: restantes });
    });
  }

  async adicionarLink(idDoCliente: string, dados: DadosDeLink): Promise<LinkDoCliente> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);
      this.#garantirLinkDisponivel(cliente, dados.url);

      const novoLink: LinkDoCliente = { id: randomUUID(), ...this.#normalizarDadosDeLink(dados) };
      await this.#substituirCliente(clientes, {
        ...cliente,
        links: [...cliente.links, novoLink],
      });
      return novoLink;
    });
  }

  async atualizarLink(
    idDoCliente: string,
    idDoLink: string,
    dados: DadosDeLink,
  ): Promise<LinkDoCliente> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);

      const posicao = cliente.links.findIndex((link) => link.id === idDoLink);
      if (posicao === -1) {
        throw new LinkNaoEncontradoError(idDoLink);
      }

      this.#garantirLinkDisponivel(cliente, dados.url, idDoLink);

      const linkAtualizado: LinkDoCliente = {
        id: idDoLink,
        ...this.#normalizarDadosDeLink(dados),
      };
      const links = [...cliente.links];
      links[posicao] = linkAtualizado;

      await this.#substituirCliente(clientes, { ...cliente, links });
      return linkAtualizado;
    });
  }

  async removerLink(idDoCliente: string, idDoLink: string): Promise<void> {
    await this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);

      const restantes = cliente.links.filter((link) => link.id !== idDoLink);
      if (restantes.length === cliente.links.length) {
        throw new LinkNaoEncontradoError(idDoLink);
      }

      await this.#substituirCliente(clientes, { ...cliente, links: restantes });
    });
  }

  async adicionarProjeto(idDoCliente: string, dados: DadosDeProjeto): Promise<Projeto> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);
      this.#garantirNomeDeProjetoDisponivel(cliente, dados.nome);

      const agora = new Date().toISOString();
      const novoProjeto: Projeto = {
        id: randomUUID(),
        nome: dados.nome.trim(),
        anotacoes: '',
        links: [],
        criadoEm: agora,
        atualizadoEm: agora,
      };

      await this.#substituirCliente(clientes, {
        ...cliente,
        projetos: [...cliente.projetos, novoProjeto],
      });
      return novoProjeto;
    });
  }

  async atualizarProjeto(
    idDoCliente: string,
    idDoProjeto: string,
    dados: DadosDeProjeto,
  ): Promise<Projeto> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);
      const posicao = this.#obterPosicaoDoProjeto(cliente, idDoProjeto);
      this.#garantirNomeDeProjetoDisponivel(cliente, dados.nome, idDoProjeto);

      const projetoAtualizado: Projeto = {
        ...(cliente.projetos[posicao] as Projeto),
        nome: dados.nome.trim(),
        atualizadoEm: new Date().toISOString(),
      };
      const projetos = [...cliente.projetos];
      projetos[posicao] = projetoAtualizado;

      await this.#substituirCliente(clientes, { ...cliente, projetos });
      return projetoAtualizado;
    });
  }

  async removerProjeto(idDoCliente: string, idDoProjeto: string): Promise<void> {
    await this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);

      const restantes = cliente.projetos.filter((projeto) => projeto.id !== idDoProjeto);
      if (restantes.length === cliente.projetos.length) {
        throw new ProjetoNaoEncontradoError(idDoProjeto);
      }

      await this.#substituirCliente(clientes, { ...cliente, projetos: restantes });
    });
  }

  async definirAnotacoesDoProjeto(
    idDoCliente: string,
    idDoProjeto: string,
    anotacoes: string,
  ): Promise<Projeto> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);
      const posicao = this.#obterPosicaoDoProjeto(cliente, idDoProjeto);

      const projetoAtualizado: Projeto = {
        ...(cliente.projetos[posicao] as Projeto),
        anotacoes,
        atualizadoEm: new Date().toISOString(),
      };
      const projetos = [...cliente.projetos];
      projetos[posicao] = projetoAtualizado;

      await this.#substituirCliente(clientes, { ...cliente, projetos });
      return projetoAtualizado;
    });
  }

  async adicionarLinkDoProjeto(
    idDoCliente: string,
    idDoProjeto: string,
    dados: DadosDeLink,
  ): Promise<LinkDoCliente> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);
      const posicao = this.#obterPosicaoDoProjeto(cliente, idDoProjeto);
      const projeto = cliente.projetos[posicao] as Projeto;
      this.#garantirLinkDeProjetoDisponivel(projeto, dados.url);

      const novoLink: LinkDoCliente = { id: randomUUID(), ...this.#normalizarDadosDeLink(dados) };
      const projetoAtualizado: Projeto = {
        ...projeto,
        links: [...projeto.links, novoLink],
        atualizadoEm: new Date().toISOString(),
      };
      const projetos = [...cliente.projetos];
      projetos[posicao] = projetoAtualizado;

      await this.#substituirCliente(clientes, { ...cliente, projetos });
      return novoLink;
    });
  }

  async atualizarLinkDoProjeto(
    idDoCliente: string,
    idDoProjeto: string,
    idDoLink: string,
    dados: DadosDeLink,
  ): Promise<LinkDoCliente> {
    return this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);
      const posicao = this.#obterPosicaoDoProjeto(cliente, idDoProjeto);
      const projeto = cliente.projetos[posicao] as Projeto;

      const posicaoDoLink = projeto.links.findIndex((link) => link.id === idDoLink);
      if (posicaoDoLink === -1) {
        throw new LinkNaoEncontradoError(idDoLink);
      }

      this.#garantirLinkDeProjetoDisponivel(projeto, dados.url, idDoLink);

      const linkAtualizado: LinkDoCliente = {
        id: idDoLink,
        ...this.#normalizarDadosDeLink(dados),
      };
      const links = [...projeto.links];
      links[posicaoDoLink] = linkAtualizado;

      const projetoAtualizado: Projeto = {
        ...projeto,
        links,
        atualizadoEm: new Date().toISOString(),
      };
      const projetos = [...cliente.projetos];
      projetos[posicao] = projetoAtualizado;

      await this.#substituirCliente(clientes, { ...cliente, projetos });
      return linkAtualizado;
    });
  }

  async removerLinkDoProjeto(
    idDoCliente: string,
    idDoProjeto: string,
    idDoLink: string,
  ): Promise<void> {
    await this.#fila.enfileirar(async () => {
      const clientes = await this.#carregar();
      const cliente = this.#obterCliente(clientes, idDoCliente);
      const posicao = this.#obterPosicaoDoProjeto(cliente, idDoProjeto);
      const projeto = cliente.projetos[posicao] as Projeto;

      const restantes = projeto.links.filter((link) => link.id !== idDoLink);
      if (restantes.length === projeto.links.length) {
        throw new LinkNaoEncontradoError(idDoLink);
      }

      const projetoAtualizado: Projeto = {
        ...projeto,
        links: restantes,
        atualizadoEm: new Date().toISOString(),
      };
      const projetos = [...cliente.projetos];
      projetos[posicao] = projetoAtualizado;

      await this.#substituirCliente(clientes, { ...cliente, projetos });
    });
  }

  #obterPosicaoDoProjeto(cliente: Cliente, idDoProjeto: string): number {
    const posicao = cliente.projetos.findIndex((projeto) => projeto.id === idDoProjeto);
    if (posicao === -1) {
      throw new ProjetoNaoEncontradoError(idDoProjeto);
    }
    return posicao;
  }

  #garantirNomeDeProjetoDisponivel(cliente: Cliente, nome: string, idIgnorado?: string): void {
    const alvo = normalizarParaComparacao(nome);
    const conflito = cliente.projetos.some(
      (projeto) => projeto.id !== idIgnorado && normalizarParaComparacao(projeto.nome) === alvo,
    );

    if (conflito) {
      throw new NomeDeProjetoDuplicadoError(nome.trim());
    }
  }

  #garantirLinkDeProjetoDisponivel(projeto: Projeto, url: string, idIgnorado?: string): void {
    const alvo = normalizarParaComparacao(url);
    const conflito = projeto.links.some(
      (link) => link.id !== idIgnorado && normalizarParaComparacao(link.url) === alvo,
    );

    if (conflito) {
      throw new UrlDeLinkDuplicadaError(url.trim());
    }
  }

  #obterPosicaoDaBase(cliente: Cliente, idDaBase: string): number {
    const posicao = cliente.bases.findIndex((base) => base.id === idDaBase);
    if (posicao === -1) {
      throw new BaseNaoEncontradaError(idDaBase);
    }
    return posicao;
  }

  #obterCliente(clientes: Cliente[], id: string): Cliente {
    const cliente = clientes.find((candidato) => candidato.id === id);
    if (!cliente) {
      throw new ClienteNaoEncontradoError(id);
    }
    return cliente;
  }

  /** URL, caminho local e branch principal em branco não viram string vazia: somem do arquivo. */
  #normalizarDadosDeRepositorio(dados: DadosDeRepositorio): DadosDeRepositorio {
    const url = dados.url?.trim();
    const caminhoLocal = dados.caminhoLocal?.trim();
    const branchPrincipal = dados.branchPrincipal?.trim();

    return {
      ...(url ? { url } : {}),
      ...(caminhoLocal ? { caminhoLocal } : {}),
      ...(branchPrincipal ? { branchPrincipal } : {}),
    };
  }

  /**
   * Sem branch informada, tenta o `origin/HEAD` da pasta. Sem ele (pasta sem Git, clone
   * sem o arquivo), fica sem branch: a comparação com a principal só não é feita.
   */
  async #completarBranchPrincipal(dados: DadosDeRepositorio): Promise<DadosDeRepositorio> {
    if (dados.branchPrincipal || !dados.caminhoLocal) {
      return dados;
    }

    const branchPrincipal = await lerBranchPadraoDoOrigin(dados.caminhoLocal);
    return branchPrincipal ? { ...dados, branchPrincipal } : dados;
  }

  #normalizarDadosDeLink(dados: DadosDeLink): DadosDeLink {
    return {
      nome: dados.nome.trim(),
      url: dados.url.trim(),
    };
  }

  #normalizarDadosDeBase(dados: DadosDeBase): DadosDeBase {
    return {
      url: dados.url.trim(),
      tipo: dados.tipo,
      usuario: dados.usuario.trim(),
      senha: dados.senha,
    };
  }

  /** A senha não é aparada: espaço nas pontas pode fazer parte dela. */
  #normalizarDadosDeBancoDeDados(dados: DadosDeBancoDeDados): BancoDeDados {
    return {
      sgbd: dados.sgbd,
      identificadorOracle: dados.identificadorOracle,
      host: dados.host.trim(),
      porta: dados.porta,
      nomeDoServico: dados.nomeDoServico.trim(),
      usuario: dados.usuario.trim(),
      senha: dados.senha,
    };
  }

  /**
   * Aplica no cliente uma base vinda do arquivo de cadastros e devolve a lista
   * resultante — a mesma lista, sem cópia, quando a base é ignorada.
   *
   * A URL identifica a base. Na substituição, só o que o arquivo trouxe é
   * sobrescrito: banco ausente e o par usuário/senha inteiro em branco preservam
   * o que já estava gravado, porque exportar sem a opção marcada não é a mesma
   * coisa que exportar um campo vazio.
   */
  #aplicarBaseDoCadastro(
    bases: Base[],
    dados: DadosDeBaseDeCadastro,
    contagem: ResultadoDaImportacaoDeCadastros,
  ): Base[] {
    const urlAlvo = normalizarParaComparacao(dados.url);
    const posicao = bases.findIndex((base) => normalizarParaComparacao(base.url) === urlAlvo);
    const bancoDoArquivo = dados.bancoDeDados
      ? this.#normalizarDadosDeBancoDeDados(dados.bancoDeDados)
      : undefined;

    if (posicao === -1) {
      contagem.basesCriadas += 1;
      const novaBase: Base = {
        id: randomUUID(),
        ...this.#normalizarDadosDeBase(dados),
        ...(bancoDoArquivo ? { bancoDeDados: bancoDoArquivo } : {}),
      };
      return [...bases, novaBase];
    }

    if (!dados.substituir) {
      contagem.basesIgnoradas += 1;
      return bases;
    }

    const atual = bases[posicao] as Base;
    const semCredencialNoArquivo = dados.usuario.trim() === '' && dados.senha === '';
    const bancoDeDados = bancoDoArquivo ?? atual.bancoDeDados;

    const substituida: Base = {
      id: atual.id,
      ...this.#normalizarDadosDeBase(dados),
      ...(semCredencialNoArquivo ? { usuario: atual.usuario, senha: atual.senha } : {}),
      ...(bancoDeDados ? { bancoDeDados } : {}),
      ...dashboardImplantadoDe(atual),
    };

    const substituidas = [...bases];
    substituidas[posicao] = substituida;
    contagem.basesSubstituidas += 1;
    return substituidas;
  }

  /** Grava o cliente com `atualizadoEm` renovado e devolve a versão persistida. */
  async #substituirCliente(clientes: Cliente[], cliente: Cliente): Promise<Cliente> {
    const clienteAtualizado: Cliente = { ...cliente, atualizadoEm: new Date().toISOString() };
    const atualizados = clientes.map((candidato) =>
      candidato.id === cliente.id ? clienteAtualizado : candidato,
    );

    await this.#persistir(atualizados);
    return clienteAtualizado;
  }

  #garantirNomeDisponivel(clientes: Cliente[], nome: string, idIgnorado?: string): void {
    const alvo = normalizarParaComparacao(nome);
    const conflito = clientes.some(
      (cliente) => cliente.id !== idIgnorado && normalizarParaComparacao(cliente.nome) === alvo,
    );

    if (conflito) {
      throw new NomeDeClienteDuplicadoError(nome.trim());
    }
  }

  #garantirAcessoDisponivel(cliente: Cliente, dados: DadosDeBase, idIgnorado?: string): void {
    const urlAlvo = normalizarParaComparacao(dados.url);
    const usuarioAlvo = normalizarParaComparacao(dados.usuario);

    const conflito = cliente.bases.some(
      (base) =>
        base.id !== idIgnorado &&
        normalizarParaComparacao(base.url) === urlAlvo &&
        normalizarParaComparacao(base.usuario) === usuarioAlvo,
    );

    if (conflito) {
      throw new AcessoDeBaseDuplicadoError(dados.url.trim(), dados.usuario.trim());
    }
  }

  /**
   * Cliente de mesmo nome, tolerando caixa, acento e separador.
   *
   * A igualdade exata vem primeiro; só se ela falhar entra o casamento pela
   * chave achatada, e apenas quando um único cadastro cai nela — dois
   * candidatos seria escolha arbitrária, e aí é melhor tratar como nome novo.
   */
  #encontrarClientePorNome(clientes: Cliente[], nome: string): Cliente | undefined {
    const alvo = normalizarParaComparacao(nome);
    const exato = clientes.find((cliente) => normalizarParaComparacao(cliente.nome) === alvo);
    if (exato) {
      return exato;
    }

    const chaveAlvo = chaveAchatadaDeNome(nome);
    if (!chaveAlvo) {
      return undefined;
    }

    const equivalentes = clientes.filter(
      (cliente) => chaveAchatadaDeNome(cliente.nome) === chaveAlvo,
    );
    return equivalentes.length === 1 ? equivalentes[0] : undefined;
  }

  /**
   * Resolve o cliente de um item de importação pelo nome: reaproveita o cadastro
   * existente ou devolve a lista acrescida de um cliente novo.
   *
   * Nada é gravado aqui — quem chama é responsável por persistir a lista
   * devolvida, para que o lote continue sendo tudo ou nada.
   */
  #obterOuCriarClientePorNome(
    clientes: Cliente[],
    nome: string,
    agora: string,
  ): { clientes: Cliente[]; cliente: Cliente; criado: boolean } {
    const existente = this.#encontrarClientePorNome(clientes, nome);
    if (existente) {
      return { clientes, cliente: existente, criado: false };
    }

    const cliente: Cliente = {
      id: randomUUID(),
      nome,
      anotacoes: '',
      bases: [],
      repositorios: [],
      links: [],
      projetos: [],
      nomesCompletos: [],
      criadoEm: agora,
      atualizadoEm: agora,
    };
    return { clientes: [...clientes, cliente], cliente, criado: true };
  }

  #garantirBaseNaoCadastrada(cliente: Cliente, item: DadosDeImportacaoDeBase): void {
    const urlAlvo = normalizarParaComparacao(item.url);
    const conflito = cliente.bases.some(
      (base) => normalizarParaComparacao(base.url) === urlAlvo && base.tipo === item.tipo,
    );

    if (conflito) {
      throw new BaseJaCadastradaError(cliente.nome, item.url.trim(), item.tipo);
    }
  }

  #garantirImportacaoSemRepeticao(itens: DadosDeImportacaoDeBase[]): void {
    const vistos = new Set<string>();

    for (const item of itens) {
      const chave = [
        normalizarParaComparacao(item.nomeDoCliente),
        normalizarParaComparacao(item.url),
        item.tipo,
      ].join('|');

      if (vistos.has(chave)) {
        throw new FavoritoDuplicadoNaImportacaoError(
          item.nomeDoCliente.trim(),
          item.url.trim(),
          item.tipo,
        );
      }

      vistos.add(chave);
    }
  }

  #garantirImportacaoDeRepositoriosSemRepeticao(itens: DadosDeImportacaoDeRepositorio[]): void {
    const pastasVistas = new Set<string>();
    const urlsVistas = new Set<string>();

    for (const item of itens) {
      const nomeDoCliente = item.nomeDoCliente.trim();
      const cliente = normalizarParaComparacao(nomeDoCliente);
      const caminhoLocal = item.caminhoLocal?.trim() ?? '';

      const chaveDaPasta = `${cliente}|${normalizarCaminho(caminhoLocal)}`;
      if (pastasVistas.has(chaveDaPasta)) {
        throw new RepositorioDuplicadoNaImportacaoError(nomeDoCliente, caminhoLocal);
      }
      pastasVistas.add(chaveDaPasta);

      const url = item.url?.trim();
      if (!url) {
        continue;
      }
      const chaveDaUrl = `${cliente}|${normalizarParaComparacao(url)}`;
      if (urlsVistas.has(chaveDaUrl)) {
        throw new RepositorioDuplicadoNaImportacaoError(nomeDoCliente, url);
      }
      urlsVistas.add(chaveDaUrl);
    }
  }

  /**
   * Diretório repetido nunca; URL repetida só quando preenchida. O diretório compara sem
   * diferenciar maiúsculas nem barra final, como o Windows enxerga a pasta.
   */
  #garantirRepositorioDisponivel(
    cliente: Cliente,
    dados: DadosDeRepositorio,
    idIgnorado?: string,
  ): void {
    const outros = cliente.repositorios.filter((repositorio) => repositorio.id !== idIgnorado);

    if (dados.caminhoLocal) {
      const pasta = normalizarCaminho(dados.caminhoLocal);
      if (
        outros.some(
          (outro) => outro.caminhoLocal && normalizarCaminho(outro.caminhoLocal) === pasta,
        )
      ) {
        throw new DiretorioDuplicadoError(dados.caminhoLocal);
      }
    }

    if (dados.url) {
      const url = normalizarParaComparacao(dados.url);
      if (outros.some((outro) => outro.url && normalizarParaComparacao(outro.url) === url)) {
        throw new UrlDeRepositorioDuplicadaError(dados.url);
      }
    }
  }

  #garantirLinkDisponivel(cliente: Cliente, url: string, idIgnorado?: string): void {
    const alvo = normalizarParaComparacao(url);
    const conflito = cliente.links.some(
      (link) => link.id !== idIgnorado && normalizarParaComparacao(link.url) === alvo,
    );

    if (conflito) {
      throw new UrlDeLinkDuplicadaError(url.trim());
    }
  }

  async #carregar(): Promise<Cliente[]> {
    if (this.#clientes) {
      return this.#clientes;
    }

    const conteudo = await lerArquivoDeDados(this.#caminhoDoArquivo, CHAVE_DO_CORPO);
    if (conteudo === null) {
      this.#clientes = [];
      return this.#clientes;
    }

    if (!Array.isArray(conteudo.corpo)) {
      throw new ArquivoDeDadosInvalidoError(
        this.#caminhoDoArquivo,
        `esperado um array de clientes em "${CHAVE_DO_CORPO}"`,
      );
    }

    // Clientes gravados antes de anotações, bases, repositórios e links existirem não têm os campos.
    this.#clientes = (
      conteudo.corpo as (Cliente & {
        agendaCodparc?: number | null;
        agendaCodparcs?: number[];
        agendaRecursoUsuario?: string;
        experienceProjetoId?: number | null;
      })[]
    ).map(
      ({
        // Vínculo por CODPARC removido: a aba Agenda do cliente passou a casar o parceiro
        // pelo NOME (os "Nomes Completos"), como a aba OS. Descartados na leitura para
        // saírem do arquivo na próxima gravação.
        agendaCodparc: _agendaCodparcRemovido,
        agendaCodparcs: _agendaCodparcsRemovido,
        agendaRecursoUsuario: _agendaRecursoUsuarioRemovido,
        // Campo removido: o vínculo com o Experience passou a ser só o `person_id` da
        // configuração geral, sem `implantation_id` por cliente.
        experienceProjetoId: _experienceProjetoIdRemovido,
        ...cliente
      }) => ({
        ...cliente,
        anotacoes: cliente.anotacoes ?? '',
        // Banco gravado antes do SGBD ser escolhível só podia ser Oracle por service name.
        bases: (cliente.bases ?? []).map((base) =>
          base.bancoDeDados
            ? {
                ...base,
                bancoDeDados: {
                  ...base.bancoDeDados,
                  sgbd: base.bancoDeDados.sgbd ?? 'oracle',
                  identificadorOracle: base.bancoDeDados.identificadorOracle ?? 'service-name',
                },
              }
            : base,
        ),
        // `nome` existiu no passado: descartado na leitura para sair do arquivo na próxima gravação.
        repositorios: (cliente.repositorios ?? []).map(
          ({ nome: _nomeRemovido, ...repositorio }: RepositorioGit & { nome?: string }) =>
            repositorio,
        ),
        links: cliente.links ?? [],
        projetos: cliente.projetos ?? [],
        // Campo novo: arquivo de antes desta versão não tem, nasce vazio (cai no `nome`).
        nomesCompletos: Array.isArray(cliente.nomesCompletos) ? cliente.nomesCompletos : [],
      }),
    );

    this.#clientes = await Promise.all(this.#clientes.map(preencherBranchPrincipalDoCliente));

    if (precisaMigrar(conteudo)) {
      await migrarArquivoDeDados({
        caminhoDoArquivo: this.#caminhoDoArquivo,
        chaveDoCorpo: CHAVE_DO_CORPO,
        corpo: this.#clientes,
        versaoDeOrigem: conteudo.versaoDeOrigem,
      });
    }

    return this.#clientes;
  }

  async #persistir(clientes: Cliente[]): Promise<void> {
    await gravarArquivoDeDados(this.#caminhoDoArquivo, CHAVE_DO_CORPO, clientes);
    this.#clientes = clientes;
  }
}

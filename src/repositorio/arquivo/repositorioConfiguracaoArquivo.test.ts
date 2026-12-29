import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { VERSAO_ATUAL_DO_ESQUEMA } from './arquivoDeDados.ts';
import { RepositorioConfiguracaoArquivo } from './repositorioConfiguracaoArquivo.ts';

let diretorio: string;
let repositorio: RepositorioConfiguracaoArquivo;

beforeEach(async () => {
  diretorio = await mkdtemp(join(tmpdir(), 'hub-snk-configuracao-'));
  repositorio = new RepositorioConfiguracaoArquivo(diretorio);
});

afterEach(async () => {
  await rm(diretorio, { recursive: true, force: true });
});

function caminhoDoArquivo(): string {
  return join(diretorio, 'configuracao.json');
}

describe('RepositorioConfiguracaoArquivo', () => {
  it('devolve os padrões quando o arquivo ainda não existe', async () => {
    const configuracao = await repositorio.ler();

    assert.equal(configuracao.intervaloDeExecucaoAutomaticaSegundos, 30);
    assert.equal(configuracao.tempoLimiteSegundos, 5);
    assert.deepEqual(configuracao.atalhos, []);
    assert.equal(configuracao.destinoDosLinks, 'hub');
    assert.equal(configuracao.caminhoDoExecutavelDaIde, '');
    assert.equal(configuracao.experiencePersonId, '');
    assert.equal(configuracao.sankhyaOmCodUsu, '');
    assert.equal(configuracao.nomeDoUsuario, '');
    assert.equal(configuracao.empresaDoUsuario, '');
    assert.equal(configuracao.timeDoUsuario, '');
  });

  it('grava nome, empresa e time sem espaços sobrando e os preserva quando ausentes', async () => {
    const base = {
      intervaloDeExecucaoAutomaticaSegundos: 30,
      tempoLimiteSegundos: 5,
      caminhoDoSchemaMcp: '',
      atalhos: [],
      destinoDosLinks: 'hub' as const,
      caminhoDoExecutavelDaIde: '',
    };
    await repositorio.salvar({
      ...base,
      nomeDoUsuario: '  Ana Souza ',
      empresaDoUsuario: ' Acme  ',
      timeDoUsuario: ' Suporte ',
    });

    // Uma tela antiga não manda os campos: o que estava gravado fica.
    await repositorio.salvar(base);

    repositorio.descartarCache();
    const configuracao = await repositorio.ler();
    assert.equal(configuracao.nomeDoUsuario, 'Ana Souza');
    assert.equal(configuracao.empresaDoUsuario, 'Acme');
    assert.equal(configuracao.timeDoUsuario, 'Suporte');
  });

  it('grava o assistente do repositório à parte do kanban e o preserva quando ausente', async () => {
    const base = {
      intervaloDeExecucaoAutomaticaSegundos: 30,
      tempoLimiteSegundos: 5,
      caminhoDoSchemaMcp: '',
      atalhos: [],
      destinoDosLinks: 'hub' as const,
      caminhoDoExecutavelDaIde: '',
    };
    assert.deepEqual((await repositorio.ler()).assistenteDoRepositorio, {
      assistente: 'auto',
      modelo: '',
      raciocinio: '',
      opcoes: '',
    });

    await repositorio.salvar({
      ...base,
      assistenteDeIa: { assistente: 'codex', modelo: '', raciocinio: '' },
      assistenteDoRepositorio: {
        assistente: 'claude',
        modelo: ' opus ',
        raciocinio: 'high',
        opcoes: '  --dangerously-skip-permissions ',
      },
    });
    await repositorio.salvar(base);

    repositorio.descartarCache();
    const configuracao = await repositorio.ler();
    assert.equal(configuracao.assistenteDeIa.assistente, 'codex');
    assert.deepEqual(configuracao.assistenteDoRepositorio, {
      assistente: 'claude',
      modelo: 'opus',
      raciocinio: 'high',
      opcoes: '--dangerously-skip-permissions',
    });
  });

  it('grava dentro do envelope e relê o que gravou', async () => {
    await repositorio.salvar({
      intervaloDeExecucaoAutomaticaSegundos: 60,
      tempoLimiteSegundos: 10,
      caminhoDoSchemaMcp: '  C:\\Workspace\\mcp  ',
      atalhos: [{ nome: '  DataGrip  ', caminhoDoExecutavel: '  C:\\datagrip.exe  ' }],
      destinoDosLinks: 'navegador-padrao',
      caminhoDoExecutavelDaIde: '  C:\\idea64.exe  ',
    });

    const gravado = JSON.parse(await readFile(caminhoDoArquivo(), 'utf8'));
    assert.equal(gravado.versaoDoEsquema, VERSAO_ATUAL_DO_ESQUEMA);

    repositorio.descartarCache();
    const configuracao = await repositorio.ler();

    assert.equal(configuracao.caminhoDoSchemaMcp, 'C:\\Workspace\\mcp');
    assert.equal(configuracao.atalhos[0]?.nome, 'DataGrip');
    assert.equal(configuracao.destinoDosLinks, 'navegador-padrao');
    assert.equal(configuracao.caminhoDoExecutavelDaIde, 'C:\\idea64.exe');
  });

  it('dá um id ao atalho cadastrado sem id', async () => {
    const configuracao = await repositorio.salvar({
      intervaloDeExecucaoAutomaticaSegundos: 30,
      tempoLimiteSegundos: 5,
      caminhoDoSchemaMcp: '',
      atalhos: [{ nome: 'DataGrip', caminhoDoExecutavel: 'C:\\datagrip.exe' }],
      destinoDosLinks: 'hub',
      caminhoDoExecutavelDaIde: '',
    });

    assert.match(configuracao.atalhos[0]?.id ?? '', /^[0-9a-f-]{36}$/);
  });

  it('preserva o experiencePersonId entre chamadas de salvar (sem campo na tela)', async () => {
    await repositorio.definirExperiencePersonId('99999');

    await repositorio.salvar({
      intervaloDeExecucaoAutomaticaSegundos: 30,
      tempoLimiteSegundos: 5,
      caminhoDoSchemaMcp: '',
      atalhos: [],
      destinoDosLinks: 'hub',
      caminhoDoExecutavelDaIde: '',
    });

    repositorio.descartarCache();
    const configuracao = await repositorio.ler();
    assert.equal(configuracao.experiencePersonId, '99999');
  });

  it('grava o CODUSU à parte e o preserva ao salvar o formulário', async () => {
    await repositorio.definirSankhyaOmCodUsu('  4817  ');

    await repositorio.salvar({
      intervaloDeExecucaoAutomaticaSegundos: 30,
      tempoLimiteSegundos: 5,
      caminhoDoSchemaMcp: '',
      atalhos: [],
      destinoDosLinks: 'hub',
      caminhoDoExecutavelDaIde: '',
    });

    repositorio.descartarCache();
    const configuracao = await repositorio.ler();
    assert.equal(configuracao.sankhyaOmCodUsu, '4817');
  });

  it('não perde um campo quando dois são gravados ao mesmo tempo', async () => {
    await Promise.all([
      repositorio.definirExperiencePersonId('99999'),
      repositorio.definirSankhyaOmCodUsu('4817'),
    ]);

    repositorio.descartarCache();
    const configuracao = await repositorio.ler();
    assert.equal(configuracao.experiencePersonId, '99999');
    assert.equal(configuracao.sankhyaOmCodUsu, '4817');
  });
});

describe('RepositorioConfiguracaoArquivo com arquivo no formato antigo', () => {
  it('converte os nomes anteriores dos campos, e o tempo limite de milissegundos para segundos', async () => {
    await writeFile(
      caminhoDoArquivo(),
      JSON.stringify({
        scriptPadrao: 'git fetch --all',
        intervaloDeAtualizacaoDoStatusDoBancoSegundos: 45,
        tempoLimiteDeStatusDaBaseMs: 8000,
      }),
      'utf8',
    );

    const configuracao = await repositorio.ler();

    assert.equal(configuracao.intervaloDeExecucaoAutomaticaSegundos, 45);
    assert.equal(configuracao.tempoLimiteSegundos, 8);
    /* Campo que ainda não existia nasce desligado, sem quebrar a leitura. */
    assert.equal(configuracao.caminhoDoSchemaMcp, '');
    assert.equal(configuracao.destinoDosLinks, 'hub');
  });

  it('volta ao padrão um destino desconhecido', async () => {
    await writeFile(
      caminhoDoArquivo(),
      JSON.stringify({
        versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA,
        configuracao: {
          destinoDosLinks: 'firefox',
        },
      }),
      'utf8',
    );

    const configuracao = await repositorio.ler();

    assert.equal(configuracao.destinoDosLinks, 'hub');
  });

  it('migra o arquivo e guarda o original', async () => {
    const conteudoAntigo = { caminhoDoExecutavelDaIde: 'C:\\idea64.exe', atalhos: [] };
    await writeFile(caminhoDoArquivo(), JSON.stringify(conteudoAntigo), 'utf8');

    await repositorio.ler();

    const gravado = JSON.parse(await readFile(caminhoDoArquivo(), 'utf8'));
    assert.equal(gravado.versaoDoEsquema, VERSAO_ATUAL_DO_ESQUEMA);
    assert.equal(gravado.configuracao.caminhoDoExecutavelDaIde, 'C:\\idea64.exe');

    const copia = JSON.parse(await readFile(`${caminhoDoArquivo()}.esquema0`, 'utf8'));
    assert.deepEqual(copia, conteudoAntigo);
  });
});

describe('RepositorioConfiguracaoArquivo — acessos', () => {
  const CONFIGURACAO_SEM_ACESSOS = {
    intervaloDeExecucaoAutomaticaSegundos: 30,
    tempoLimiteSegundos: 5,
    caminhoDoSchemaMcp: '',
    atalhos: [],
    destinoDosLinks: 'hub' as const,
    caminhoDoExecutavelDaIde: '',
  };

  it('arquivo novo nasce desenvolvedor, com tudo visível e sem Terceiro', async () => {
    const configuracao = await repositorio.ler();

    assert.equal(configuracao.perfil, 'desenvolvedor');
    assert.deepEqual(configuracao.funcionalidadesOcultas, []);
    assert.equal(configuracao.terceiro, false);
  });

  it('com o perfil gravado e sem a lista, usa o preset dele', async () => {
    await writeFile(
      caminhoDoArquivo(),
      JSON.stringify({
        versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA,
        configuracao: { perfil: 'analista' },
      }),
      'utf8',
    );

    const configuracao = await repositorio.ler();

    assert.equal(configuracao.perfil, 'analista');
    assert.deepEqual(configuracao.funcionalidadesOcultas, [
      'cliente.git',
      'autosync',
      'cliente.autosync',
      'agenda.solicitacoes',
    ]);
  });

  it('preserva os acessos gravados quando o salvar não os manda', async () => {
    await repositorio.salvar({
      ...CONFIGURACAO_SEM_ACESSOS,
      perfil: 'consultor',
      funcionalidadesOcultas: ['cliente.repositorios'],
    });

    await repositorio.salvar(CONFIGURACAO_SEM_ACESSOS);

    repositorio.descartarCache();
    const configuracao = await repositorio.ler();
    assert.equal(configuracao.perfil, 'consultor');
    assert.deepEqual(configuracao.funcionalidadesOcultas, ['cliente.repositorios']);
  });

  it('preserva o Terceiro gravado quando o salvar não o manda', async () => {
    await repositorio.salvar({ ...CONFIGURACAO_SEM_ACESSOS, terceiro: true });

    await repositorio.salvar(CONFIGURACAO_SEM_ACESSOS);

    repositorio.descartarCache();
    assert.equal((await repositorio.ler()).terceiro, true);
  });

  it('descarta funcionalidade repetida ou desconhecida lida do arquivo', async () => {
    await writeFile(
      caminhoDoArquivo(),
      JSON.stringify({
        versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA,
        configuracao: {
          perfil: 'desenvolvedor',
          funcionalidadesOcultas: ['agenda', 'agenda', 'removida-numa-versao-nova'],
        },
      }),
      'utf8',
    );

    const configuracao = await repositorio.ler();

    assert.equal(configuracao.perfil, 'desenvolvedor');
    assert.deepEqual(configuracao.funcionalidadesOcultas, ['agenda']);
  });

  it('funcionalidade nova depois da lista gravada segue o preset do perfil', async () => {
    const listaDaVersaoAnterior = (perfil: string) =>
      JSON.stringify({
        versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA,
        configuracao: { perfil, funcionalidadesOcultas: ['kanban'] },
      });

    await writeFile(caminhoDoArquivo(), listaDaVersaoAnterior('consultor'), 'utf8');
    assert.deepEqual((await repositorio.ler()).funcionalidadesOcultas, [
      'kanban',
      'agenda.solicitacoes',
    ]);

    repositorio.descartarCache();
    await writeFile(caminhoDoArquivo(), listaDaVersaoAnterior('desenvolvedor'), 'utf8');
    assert.deepEqual((await repositorio.ler()).funcionalidadesOcultas, ['kanban']);
  });

  it('consultor de antes do cliente.git passa a ver Diretórios e fica sem o Git, uma vez só', async () => {
    await writeFile(
      caminhoDoArquivo(),
      JSON.stringify({
        versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA,
        configuracao: {
          perfil: 'consultor',
          funcionalidadesOcultas: ['cliente.repositorios', 'autosync', 'cliente.autosync'],
          funcionalidadesConhecidas: [
            'local',
            'cliente.repositorios',
            'autosync',
            'cliente.autosync',
            'agenda.solicitacoes',
          ],
        },
      }),
      'utf8',
    );

    const migrada = await repositorio.ler();
    assert.deepEqual(migrada.funcionalidadesOcultas, [
      'autosync',
      'cliente.autosync',
      'cliente.git',
    ]);

    // O usuário oculta Diretórios de novo: gravado com as conhecidas atuais, não volta a aparecer.
    await repositorio.salvar({
      ...CONFIGURACAO_SEM_ACESSOS,
      perfil: 'consultor',
      funcionalidadesOcultas: [...migrada.funcionalidadesOcultas, 'cliente.repositorios'],
    });
    repositorio.descartarCache();
    assert.ok((await repositorio.ler()).funcionalidadesOcultas.includes('cliente.repositorios'));
  });

  it('consultor de antes do cliente.git que mostrava a aba Git continua vendo o Git', async () => {
    await writeFile(
      caminhoDoArquivo(),
      JSON.stringify({
        versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA,
        configuracao: { perfil: 'consultor', funcionalidadesOcultas: ['autosync'] },
      }),
      'utf8',
    );

    assert.deepEqual((await repositorio.ler()).funcionalidadesOcultas, [
      'autosync',
      'agenda.solicitacoes',
    ]);
  });

  it('desenvolvedor de antes do cliente.git que ocultava a aba Git fica sem Diretórios e sem Git', async () => {
    await writeFile(
      caminhoDoArquivo(),
      JSON.stringify({
        versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA,
        configuracao: { perfil: 'desenvolvedor', funcionalidadesOcultas: ['cliente.repositorios'] },
      }),
      'utf8',
    );

    assert.deepEqual((await repositorio.ler()).funcionalidadesOcultas, [
      'cliente.repositorios',
      'cliente.git',
    ]);
  });

  it('funcionalidade nova que o usuário voltou a mostrar não é ocultada de novo', async () => {
    await repositorio.salvar({
      ...CONFIGURACAO_SEM_ACESSOS,
      perfil: 'consultor',
      funcionalidadesOcultas: ['kanban'],
    });

    repositorio.descartarCache();
    assert.deepEqual((await repositorio.ler()).funcionalidadesOcultas, ['kanban']);
    const gravado = JSON.parse(await readFile(caminhoDoArquivo(), 'utf8'));
    assert.ok(gravado.configuracao.funcionalidadesConhecidas.includes('agenda.solicitacoes'));
  });

  it('nasce com o SMTP vazio e o alerta da agenda desligado', async () => {
    const configuracao = await repositorio.ler();

    assert.equal(configuracao.smtp.host, '');
    assert.equal(configuracao.smtp.porta, 587);
    assert.equal(configuracao.smtp.seguranca, 'starttls');
    assert.equal(configuracao.alertaDaAgenda.ativo, false);
    assert.equal(configuracao.alertaDaAgenda.intervaloHoras, 2);
    assert.equal(configuracao.alertaDaAgenda.incluirProximoDiaUtil, false);
    assert.equal(configuracao.alertaDaAgenda.repetirAteResolver, false);
    assert.equal(configuracao.alertaDaAgenda.enviarEmail, false);
    assert.deepEqual(configuracao.alertaDaAgenda.contatoIdsEmCopia, []);
    assert.equal(configuracao.cargoDoUsuario, '');
  });

  it('converte a periodicidade gravada em minutos para horas, arredondando para cima', async () => {
    for (const [minutos, horas] of [
      [10, 1],
      [60, 1],
      [90, 2],
      [120, 2],
      [1440, 24],
    ] as const) {
      await writeFile(
        caminhoDoArquivo(),
        JSON.stringify({
          versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA,
          configuracao: { alertaDaAgenda: { ativo: true, intervaloMinutos: minutos } },
        }),
        'utf8',
      );
      repositorio.descartarCache();

      assert.equal(
        (await repositorio.ler()).alertaDaAgenda.intervaloHoras,
        horas,
        `${minutos} min`,
      );
    }
  });

  it('periodicidade em horas fora do aceito volta para dentro dos limites', async () => {
    for (const [gravado, horas] of [
      [0, 1],
      [30, 24],
      [1.5, 2],
      ['3', 2],
    ] as const) {
      await writeFile(
        caminhoDoArquivo(),
        JSON.stringify({
          versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA,
          configuracao: { alertaDaAgenda: { intervaloHoras: gravado } },
        }),
        'utf8',
      );
      repositorio.descartarCache();

      assert.equal((await repositorio.ler()).alertaDaAgenda.intervaloHoras, horas, String(gravado));
    }
  });

  it('lê o alerta da agenda gravado com a tolerância das versões anteriores', async () => {
    await writeFile(
      caminhoDoArquivo(),
      JSON.stringify({
        versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA,
        configuracao: {
          alertaDaAgenda: { ativo: true, toleranciaMinutos: 30, enviarEmail: false },
        },
      }),
      'utf8',
    );

    const { alertaDaAgenda } = await repositorio.ler();

    assert.deepEqual(alertaDaAgenda, {
      ativo: true,
      intervaloHoras: 2,
      incluirProximoDiaUtil: false,
      diasUteisRetroativos: 0,
      diasParaGerencia: 0,
      repetirAteResolver: false,
      enviarEmail: false,
      contatoIdsEmCopia: [],
    });
  });

  it('guarda os dias para a gerência mesmo com a janela zerada', async () => {
    await writeFile(
      caminhoDoArquivo(),
      JSON.stringify({
        versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA,
        configuracao: { alertaDaAgenda: { diasUteisRetroativos: 0, diasParaGerencia: 3 } },
      }),
      'utf8',
    );

    assert.equal((await repositorio.ler()).alertaDaAgenda.diasParaGerencia, 3);
  });

  it('preserva o SMTP gravado quando a tela não o manda', async () => {
    const base = {
      intervaloDeExecucaoAutomaticaSegundos: 30,
      tempoLimiteSegundos: 5,
      caminhoDoSchemaMcp: '',
      atalhos: [],
      destinoDosLinks: 'hub' as const,
      caminhoDoExecutavelDaIde: '',
    };
    await repositorio.salvar({
      ...base,
      smtp: {
        host: '  smtp.empresa.com.br  ',
        porta: 465,
        seguranca: 'ssl',
        usuario: 'eu@empresa.com.br',
        senha: ' segredo ',
        remetente: 'eu@empresa.com.br',
        destinatario: 'eu@empresa.com.br',
      },
      alertaDaAgenda: {
        ativo: true,
        intervaloHoras: 3,
        incluirProximoDiaUtil: true,
        diasUteisRetroativos: 5,
        diasParaGerencia: 3,
        repetirAteResolver: false,
        enviarEmail: true,
        contatoIdsEmCopia: ['gp'],
      },
    });

    await repositorio.salvar(base);
    repositorio.descartarCache();
    const configuracao = await repositorio.ler();

    assert.equal(configuracao.smtp.host, 'smtp.empresa.com.br');
    assert.equal(configuracao.smtp.senha, ' segredo ');
    assert.equal(configuracao.alertaDaAgenda.ativo, true);
    assert.equal(configuracao.alertaDaAgenda.intervaloHoras, 3);
    assert.equal(configuracao.alertaDaAgenda.incluirProximoDiaUtil, true);
    assert.equal(configuracao.alertaDaAgenda.diasUteisRetroativos, 5);
    assert.equal(configuracao.alertaDaAgenda.diasParaGerencia, 3);
    assert.deepEqual(configuracao.alertaDaAgenda.contatoIdsEmCopia, ['gp']);
  });

  it('descarta a segurança do SMTP editada à mão com valor desconhecido', async () => {
    await writeFile(
      caminhoDoArquivo(),
      JSON.stringify({
        versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA,
        configuracao: { smtp: { host: 'smtp.x', seguranca: 'tls13', porta: 'errada' } },
      }),
      'utf8',
    );

    const { smtp } = await repositorio.ler();

    assert.equal(smtp.host, 'smtp.x');
    assert.equal(smtp.seguranca, 'starttls');
    assert.equal(smtp.porta, 587);
  });
});

describe('RepositorioConfiguracaoArquivo — boas-vindas', () => {
  const RESPOSTAS = {
    nomeDoUsuario: ' João Silva ',
    empresaDoUsuario: 'Acme',
    timeDoUsuario: 'Suporte',
    cargoDoUsuario: ' Gerente de Projetos ',
    emailDoUsuario: 'joao@acme.com.br',
    perfil: 'gerente-de-projeto' as const,
    terceiro: true,
  };

  async function gravarConfiguracao(configuracao: object): Promise<void> {
    await writeFile(
      caminhoDoArquivo(),
      JSON.stringify({ versaoDoEsquema: VERSAO_ATUAL_DO_ESQUEMA, configuracao }),
      'utf8',
    );
  }

  it('instalação nova ainda não passou pelas boas-vindas', async () => {
    assert.equal((await repositorio.ler()).boasVindasConcluidas, false);
  });

  it('arquivo antigo com perfil gravado conta como concluído', async () => {
    await gravarConfiguracao({ perfil: 'consultor' });

    assert.equal((await repositorio.ler()).boasVindasConcluidas, true);
  });

  it('arquivo antigo sem perfil ainda não passou pelas boas-vindas', async () => {
    await gravarConfiguracao({ scriptPadrao: 'git status' });

    assert.equal((await repositorio.ler()).boasVindasConcluidas, false);
  });

  it('grava as respostas com o preset do perfil e conclui', async () => {
    await repositorio.concluirBoasVindas(RESPOSTAS);

    repositorio.descartarCache();
    const configuracao = await repositorio.ler();
    assert.equal(configuracao.boasVindasConcluidas, true);
    assert.equal(configuracao.nomeDoUsuario, 'João Silva');
    assert.equal(configuracao.cargoDoUsuario, 'Gerente de Projetos');
    assert.equal(configuracao.emailDoUsuario, 'joao@acme.com.br');
    assert.equal(configuracao.perfil, 'gerente-de-projeto');
    assert.equal(configuracao.terceiro, true);
    assert.deepEqual(configuracao.funcionalidadesOcultas, [
      'cliente.git',
      'local',
      'autosync',
      'cliente.autosync',
      'agenda.solicitacoes',
    ]);
  });

  it('salvar o formulário não desfaz a conclusão', async () => {
    await repositorio.concluirBoasVindas(RESPOSTAS);

    await repositorio.salvar({
      intervaloDeExecucaoAutomaticaSegundos: 30,
      tempoLimiteSegundos: 5,
      caminhoDoSchemaMcp: '',
      atalhos: [],
      destinoDosLinks: 'hub',
      caminhoDoExecutavelDaIde: '',
    });

    repositorio.descartarCache();
    assert.equal((await repositorio.ler()).boasVindasConcluidas, true);
  });
});

describe('RepositorioConfiguracaoArquivo — aviso da branch principal', () => {
  it('nasce ligado, em arquivo novo e em arquivo antigo sem o campo', async () => {
    assert.equal((await repositorio.ler()).avisoDaBranchPrincipal, true);

    await writeFile(
      caminhoDoArquivo(),
      JSON.stringify({ tempoLimiteDeStatusDaBaseMs: 8000 }),
      'utf8',
    );
    repositorio.descartarCache();

    assert.equal((await repositorio.ler()).avisoDaBranchPrincipal, true);
  });

  it('respeita o desligado gravado e o preserva quando a tela não manda o campo', async () => {
    await writeFile(caminhoDoArquivo(), JSON.stringify({ avisoDaBranchPrincipal: false }), 'utf8');
    repositorio.descartarCache();
    const atual = await repositorio.ler();

    const salva = await repositorio.salvar({
      intervaloDeExecucaoAutomaticaSegundos: atual.intervaloDeExecucaoAutomaticaSegundos,
      tempoLimiteSegundos: atual.tempoLimiteSegundos,
      caminhoDoSchemaMcp: '',
      atalhos: [],
      destinoDosLinks: 'hub',
      caminhoDoExecutavelDaIde: '',
    });

    assert.equal(atual.avisoDaBranchPrincipal, false);
    assert.equal(salva.avisoDaBranchPrincipal, false);
  });
});

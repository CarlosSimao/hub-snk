import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { lancarPrimeiroQueSubir, type Candidato } from '../processos/lancarProcesso.ts';
import type { Sgbd } from '../../tipos.ts';

/**
 * Controle de container Docker do banco de dados local — `docker start/stop/
 * restart` pelo nome do container, mais uma checagem de situação em dois
 * níveis: o container está rodando (`docker inspect`) e, se estiver, o banco
 * dentro dele responde login com as credenciais cadastradas (`docker exec` +
 * `sqlplus`, presente nas imagens Oracle usadas pelo Sankhya).
 *
 * Todo comando depende do daemon estar de pé, e o cliente `docker` não o sobe
 * sozinho — por isso as ações que ligam o banco garantem o daemon antes,
 * iniciando o Docker e esperando ele atender. O que é "iniciar o Docker" muda
 * de sistema: aplicativo no Windows e no macOS, serviço de usuário do systemd
 * no Linux.
 */

/*
 * Vale só para a checagem do daemon feita antes das ações manuais (ligar e
 * reiniciar container). As checagens de situação, que rodam periodicamente,
 * recebem o tempo limite da configuração global.
 */
const TEMPO_LIMITE_DA_CHECAGEM_DO_DAEMON_MS = 5000;
const INTERVALO_DE_ESPERA_DO_DAEMON_MS = 3000;
const TENTATIVAS_MAXIMAS_DE_ESPERA_DO_DAEMON = 60;
/** Maior que qualquer sinal procurado no log, para um sinal partido entre dois pedaços ainda bater. */
const TAMANHO_DA_JANELA_DE_SINAL = 4096;
/** Mesmo papel do teto de bytes do `server.log`: abrir a janela sem despejar o log inteiro. */
const LINHAS_INICIAIS_DO_LOG = 500;

export class DockerComandoFalhouError extends Error {
  constructor(comando: string, saida: string) {
    super(`${comando} falhou: ${saida || 'sem saída'}`);
    this.name = 'DockerComandoFalhouError';
  }
}

export class DockerDesktopIndisponivelError extends Error {
  constructor(motivo: string) {
    super(`Não foi possível iniciar o Docker: ${motivo}`);
    this.name = 'DockerDesktopIndisponivelError';
  }
}

/** O cliente `docker` não está no PATH: o Docker não foi instalado. */
export class DockerAusenteError extends Error {
  constructor() {
    super('Docker não encontrado. Instale o Docker Desktop e tente novamente.');
    this.name = 'DockerAusenteError';
  }
}

function traduzirFalhaDoSpawn(erro: Error): Error {
  return (erro as NodeJS.ErrnoException).code === 'ENOENT' ? new DockerAusenteError() : erro;
}

function executarEAguardar(
  argumentos: string[],
  opcoes: { tempoLimiteMs?: number; entradaPadrao?: string; ambiente?: NodeJS.ProcessEnv } = {},
): Promise<string> {
  const { tempoLimiteMs, entradaPadrao, ambiente } = opcoes;

  return new Promise((resolver, rejeitar) => {
    const processo = spawn('docker', argumentos, {
      windowsHide: true,
      env: ambiente ? { ...process.env, ...ambiente } : undefined,
    });

    if (entradaPadrao !== undefined) {
      processo.stdin?.end(entradaPadrao);
    }

    let saida = '';
    let finalizadoPorTempoLimite = false;
    const temporizador = tempoLimiteMs
      ? setTimeout(() => {
          finalizadoPorTempoLimite = true;
          processo.kill();
        }, tempoLimiteMs)
      : null;

    processo.stdout?.on('data', (dado: Buffer) => {
      saida += dado.toString();
    });
    processo.stderr?.on('data', (dado: Buffer) => {
      saida += dado.toString();
    });

    processo.once('error', (erro) => {
      if (temporizador) clearTimeout(temporizador);
      rejeitar(traduzirFalhaDoSpawn(erro));
    });

    processo.once('close', (codigo) => {
      if (temporizador) clearTimeout(temporizador);

      if (finalizadoPorTempoLimite) {
        rejeitar(new DockerComandoFalhouError(argumentos.join(' '), 'tempo limite excedido'));
        return;
      }

      if (codigo === 0) {
        resolver(saida.trim());
      } else {
        rejeitar(new DockerComandoFalhouError(argumentos.join(' '), saida.trim()));
      }
    });
  });
}

function esperar(tempoMs: number): Promise<void> {
  return new Promise((resolver) => setTimeout(resolver, tempoMs));
}

/**
 * O daemon responde `docker version` com a seção `Server` só quando está de
 * pé — com o Docker Desktop parado, o cliente falha ao abrir o named pipe.
 */
async function daemonEstaAtivo(): Promise<boolean> {
  try {
    const versaoDoServidor = await executarEAguardar(
      ['version', '--format', '{{.Server.Version}}'],
      { tempoLimiteMs: TEMPO_LIMITE_DA_CHECAGEM_DO_DAEMON_MS },
    );
    return versaoDoServidor !== '';
  } catch {
    return false;
  }
}

/**
 * Caminhos de instalação do Docker Desktop no Windows: o instalador atual é
 * por usuário (`Programs\DockerDesktop`), mas as instalações antigas ficam em
 * `Program Files` ou no `LOCALAPPDATA` sem `Programs`.
 */
function caminhosDoDockerDesktopNoWindows(): string[] {
  const dadosLocais = process.env.LOCALAPPDATA;
  const arquivosDeProgramas = process.env.ProgramFiles;

  const caminhos = [
    dadosLocais && join(dadosLocais, 'Programs', 'DockerDesktop', 'Docker Desktop.exe'),
    arquivosDeProgramas && join(arquivosDeProgramas, 'Docker', 'Docker', 'Docker Desktop.exe'),
    dadosLocais && join(dadosLocais, 'Docker', 'Docker Desktop.exe'),
  ];

  return caminhos.filter((caminho): caminho is string => Boolean(caminho));
}

/**
 * No Linux não há aplicativo para abrir: o Docker Desktop e o modo rootless são
 * serviços de usuário do systemd, e sobem sem root. Ficam nesta ordem porque o
 * `docker-desktop` é o caso equivalente ao dos outros dois sistemas.
 *
 * O Docker Engine instalado como serviço do sistema fica de fora de propósito:
 * subi-lo exige um privilégio que o HUB SNK não tem, e pedir senha numa janela
 * que ninguém está vendo não levaria a nada. Ele também costuma já estar no ar,
 * porque é habilitado no boot.
 */
const SERVICOS_DE_USUARIO_DO_LINUX = ['docker-desktop', 'docker'];

function candidatosParaIniciarODocker(): Candidato[] {
  if (process.platform === 'win32') {
    const executavel = caminhosDoDockerDesktopNoWindows().find((caminho) => existsSync(caminho));
    if (!executavel) {
      throw new DockerDesktopIndisponivelError(
        'executável do Docker Desktop não encontrado nos caminhos padrão de instalação.',
      );
    }

    return [{ comando: executavel, argumentos: [] }];
  }

  if (process.platform === 'darwin') {
    return [{ comando: 'open', argumentos: ['-a', 'Docker'] }];
  }

  if (process.platform === 'linux') {
    return SERVICOS_DE_USUARIO_DO_LINUX.map((servico) => ({
      comando: 'systemctl',
      argumentos: ['--user', 'start', servico],
    }));
  }

  throw new DockerDesktopIndisponivelError(
    `inicialização automática não suportada em ${process.platform}. Inicie o serviço do Docker manualmente.`,
  );
}

/**
 * Sobe o Docker e volta assim que ele deu sinal de ter iniciado — quem espera o
 * daemon atender é `garantirDaemonAtivo`.
 *
 * O aplicativo do Windows e do macOS continua vivo depois da resposta HTTP e
 * fica solto do servidor; o `systemctl` do Linux é o oposto, termina em
 * seguida, e o código de saída dele é o que separa serviço iniciado de unidade
 * inexistente. `lancarProcesso` cobre os dois casos.
 */
async function iniciarODocker(): Promise<void> {
  if (await lancarPrimeiroQueSubir(candidatosParaIniciarODocker())) {
    return;
  }

  throw new DockerDesktopIndisponivelError(
    process.platform === 'linux'
      ? 'nenhum serviço de usuário do Docker respondeu. Se o Docker Engine roda como serviço do sistema, ' +
          'suba-o com "sudo systemctl start docker".'
      : 'o Docker Desktop não chegou a iniciar.',
  );
}

/**
 * Sobe o Docker quando o daemon não responde e espera ele atender — a primeira
 * subida da VM leva bem mais que alguns segundos, então a espera é longa de
 * propósito. Sem isso, `docker start` falha com erro de named pipe.
 */
export async function garantirDaemonAtivo(): Promise<void> {
  if (await daemonEstaAtivo()) {
    return;
  }

  await iniciarODocker();

  for (let tentativa = 0; tentativa < TENTATIVAS_MAXIMAS_DE_ESPERA_DO_DAEMON; tentativa++) {
    await esperar(INTERVALO_DE_ESPERA_DO_DAEMON_MS);

    if (await daemonEstaAtivo()) {
      return;
    }
  }

  throw new DockerDesktopIndisponivelError(
    'o daemon não respondeu depois de iniciar o Docker Desktop. Verifique o Docker e tente novamente.',
  );
}

export async function iniciarContainer(container: string): Promise<void> {
  await garantirDaemonAtivo();
  await executarEAguardar(['start', container]);
}

export async function pararContainer(container: string): Promise<void> {
  await executarEAguardar(['stop', container]);
}

export async function reiniciarContainer(container: string): Promise<void> {
  await garantirDaemonAtivo();
  await executarEAguardar(['restart', container]);
}

/** `false` tanto para container parado quanto para container inexistente — não distingue os dois casos. */
export async function containerEstaRodando(
  container: string,
  tempoLimiteMs: number,
): Promise<boolean> {
  try {
    const saida = await executarEAguardar(
      ['inspect', '--format', '{{.State.Running}}', container],
      { tempoLimiteMs },
    );

    return saida === 'true';
  } catch {
    return false;
  }
}

/**
 * Porta em que o banco ouve dentro do container, achada pela porta publicada no
 * host: o login roda dentro do container, e um `-p 1522:1521` faria o
 * `localhost:1522` lá dentro não levar a lugar nenhum. Sem publicação que bata,
 * vale a porta cadastrada, que é o caso do container ligado direto na rede do host.
 */
async function portaDentroDoContainer(
  container: string,
  portaNoHost: number,
  tempoLimiteMs: number,
): Promise<number> {
  try {
    const saida = await executarEAguardar(['port', container], { tempoLimiteMs });
    // Linhas no formato "1521/tcp -> 127.0.0.1:1522".
    for (const linha of saida.split('\n')) {
      const encontrado = /^(\d+)\/tcp -> .*:(\d+)$/.exec(linha.trim());
      if (encontrado && Number(encontrado[2]) === portaNoHost) {
        return Number(encontrado[1]);
      }
    }
  } catch {
    // Sem `docker port` respondendo, a porta cadastrada é o melhor palpite.
  }
  return portaNoHost;
}

export interface DadosDeLoginNoBanco {
  sgbd: Sgbd;
  container: string;
  porta: number;
  nomeDoServico: string;
  usuario: string;
  senha: string;
}

/**
 * Login via `sqlplus` dentro do próprio container — evita adicionar driver
 * Oracle ao HUB SNK só para essa checagem. Assume listener ouvindo na mesma
 * porta cadastrada, dentro do container (`localhost:porta`).
 *
 * A credencial vai pela entrada padrão (`/nolog` + `connect`), não pela linha de
 * comando: a do `docker exec` qualquer processo da máquina lê, e ela se repetia a
 * cada tique da execução automática. A senha vai entre aspas para `@` e `/` dentro
 * dela não serem lidos como parte da string de conexão.
 */
async function oracleEstaAcessivel(
  dados: DadosDeLoginNoBanco,
  porta: number,
  tempoLimiteMs: number,
): Promise<boolean> {
  const conexao = `connect ${dados.usuario}/"${dados.senha}"@//localhost:${porta}/${dados.nomeDoServico}`;

  try {
    const saida = await executarEAguardar(
      ['exec', '-i', dados.container, 'sqlplus', '-L', '-S', '/nolog'],
      { tempoLimiteMs, entradaPadrao: `${conexao}\nselect 1 from dual;\nexit;\n` },
    );
    return !/ORA-\d{4,5}/.test(saida);
  } catch {
    return false;
  }
}

/*
 * O `sqlcmd` mudou de pasta (e ganhou o `-C`, confiar no certificado) no pacote
 * `mssql-tools18`; as imagens trazem um ou outro.
 */
const SCRIPT_DO_SQLCMD =
  'if [ -x /opt/mssql-tools18/bin/sqlcmd ]; then exec /opt/mssql-tools18/bin/sqlcmd -C "$@"; fi; ' +
  'exec /opt/mssql-tools/bin/sqlcmd "$@"';

/**
 * Login via `sqlcmd` dentro do container, pelo mesmo motivo do Oracle: sem driver
 * no HUB SNK. A senha vai pela variável `SQLCMDPASSWORD`, que o `-e` sem valor
 * copia do ambiente do cliente `docker` — fora da linha de comando, como no Oracle.
 */
async function sqlServerEstaAcessivel(
  dados: DadosDeLoginNoBanco,
  porta: number,
  tempoLimiteMs: number,
): Promise<boolean> {
  try {
    await executarEAguardar(
      [
        'exec',
        '-e',
        'SQLCMDPASSWORD',
        dados.container,
        'sh',
        '-c',
        SCRIPT_DO_SQLCMD,
        'sqlcmd',
        '-S',
        `localhost,${porta}`,
        '-U',
        dados.usuario,
        '-d',
        dados.nomeDoServico,
        '-b',
        '-Q',
        'select 1',
      ],
      { tempoLimiteMs, ambiente: { SQLCMDPASSWORD: dados.senha } },
    );
    return true;
  } catch {
    return false;
  }
}

export async function bancoEstaAcessivel(
  dados: DadosDeLoginNoBanco,
  tempoLimiteMs: number,
): Promise<boolean> {
  const porta = await portaDentroDoContainer(dados.container, dados.porta, tempoLimiteMs);
  return dados.sgbd === 'sqlserver'
    ? sqlServerEstaAcessivel(dados, porta, tempoLimiteMs)
    : oracleEstaAcessivel(dados, porta, tempoLimiteMs);
}

/** `docker --version` não depende do daemon: só diz se o cliente está instalado. */
export async function dockerEstaInstalado(): Promise<boolean> {
  try {
    await executarEAguardar(['--version'], {
      tempoLimiteMs: TEMPO_LIMITE_DA_CHECAGEM_DO_DAEMON_MS,
    });
    return true;
  } catch (erro) {
    return !(erro instanceof DockerAusenteError);
  }
}

/** Container, volume ou rede com esse nome já existe (o `inspect` falha quando não existe). */
export async function objetoDockerExiste(
  tipo: 'container' | 'volume' | 'network',
  nome: string,
): Promise<boolean> {
  try {
    await executarEAguardar([tipo, 'inspect', nome]);
    return true;
  } catch (erro) {
    if (erro instanceof DockerComandoFalhouError) return false;
    throw erro;
  }
}

/**
 * Roda um comando e repassa cada pedaço da saída (stdout e stderr) assim que
 * chega — é o que deixa a tela acompanhar um `docker pull` de vários minutos.
 */
export function executarComSaida(
  argumentos: string[],
  aoReceber: (trecho: string) => void,
  ambiente?: NodeJS.ProcessEnv,
): Promise<void> {
  return new Promise((resolver, rejeitar) => {
    const processo = spawn('docker', argumentos, {
      windowsHide: true,
      env: ambiente ? { ...process.env, ...ambiente } : undefined,
    });
    let ultimoTrecho = '';
    const repassar = (dado: Buffer) => {
      ultimoTrecho = dado.toString();
      aoReceber(ultimoTrecho);
    };
    processo.stdout?.on('data', repassar);
    processo.stderr?.on('data', repassar);
    processo.once('error', (erro) => rejeitar(traduzirFalhaDoSpawn(erro)));
    processo.once('close', (codigo) => {
      if (codigo === 0) resolver();
      else rejeitar(new DockerComandoFalhouError(argumentos.join(' '), ultimoTrecho.trim()));
    });
  });
}

export interface SinaisDoLog {
  pronto: RegExp;
  falha?: RegExp;
}

/**
 * Acompanha o `docker logs -f` do container até aparecer o sinal de pronto.
 * Falha quando aparece o sinal de falha, quando o container para (o `logs -f`
 * termina sozinho) ou quando estoura o tempo limite.
 */
export function acompanharLogAtePronto(
  container: string,
  sinais: SinaisDoLog,
  aoReceber: (trecho: string) => void,
  tempoLimiteMs: number,
): Promise<void> {
  return new Promise((resolver, rejeitar) => {
    const processo = spawn('docker', ['logs', '-f', container], { windowsHide: true });
    let acumulado = '';
    let terminado = false;

    const terminar = (erro?: Error) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(temporizador);
      processo.kill();
      if (erro) rejeitar(erro);
      else resolver();
    };

    const temporizador = setTimeout(
      () =>
        terminar(new DockerComandoFalhouError(`docker logs ${container}`, 'tempo limite excedido')),
      tempoLimiteMs,
    );

    const tratar = (dado: Buffer) => {
      const trecho = dado.toString();
      aoReceber(trecho);
      // Só o final do acumulado importa: o sinal pode vir partido entre dois pedaços.
      acumulado = (acumulado + trecho).slice(-TAMANHO_DA_JANELA_DE_SINAL);
      if (sinais.falha?.test(acumulado)) {
        terminar(new DockerComandoFalhouError(`docker logs ${container}`, acumulado.trim()));
      } else if (sinais.pronto.test(acumulado)) {
        terminar();
      }
    };
    processo.stdout?.on('data', tratar);
    processo.stderr?.on('data', tratar);
    processo.once('error', (erro) => terminar(traduzirFalhaDoSpawn(erro)));
    processo.once('close', () =>
      terminar(
        new DockerComandoFalhouError(
          `docker logs ${container}`,
          'o container parou antes de ficar pronto',
        ),
      ),
    );
  });
}

/**
 * `docker logs -f` repassando cada pedaço; devolve a função que para de seguir.
 * `desdeSegundos` (epoch) retoma de onde a tela parou, como a posição em bytes do `server.log`.
 */
export function seguirLogDoContainer(
  container: string,
  desdeSegundos: number | undefined,
  aoReceber: (trecho: string) => void,
  aoFalhar: (mensagem: string) => void,
): () => void {
  const argumentos =
    desdeSegundos === undefined
      ? ['logs', '-f', '--tail', String(LINHAS_INICIAIS_DO_LOG), container]
      : ['logs', '-f', '--since', String(desdeSegundos), container];
  const processo = spawn('docker', argumentos, { windowsHide: true });
  const repassar = (dado: Buffer) => aoReceber(dado.toString());
  processo.stdout?.on('data', repassar);
  processo.stderr?.on('data', repassar);
  processo.once('error', (erro) => aoFalhar(traduzirFalhaDoSpawn(erro).message));
  return () => processo.kill();
}

export function lerLogDoContainer(container: string): Promise<string> {
  return executarEAguardar(['logs', container]);
}

/**
 * Remove o container e os volumes que o HUB SNK criou para ele. Container ou
 * volume que já não existe não é erro: o usuário pode ter apagado à mão.
 */
export async function removerContainerEVolumes(
  container: string,
  volumes: string[],
): Promise<void> {
  await garantirDaemonAtivo();
  const redes = await redesProprias(container);
  await executarEAguardar(['rm', '-f', '-v', container]).catch(ignorarInexistente);
  for (const volume of volumes) {
    await executarEAguardar(['volume', 'rm', volume]).catch(ignorarInexistente);
  }
  for (const rede of redes) {
    // Ainda usada pelo outro container do par: sai junto com o último.
    await executarEAguardar(['network', 'rm', rede]).catch(() => undefined);
  }
}

const REDES_DO_DOCKER = ['bridge', 'host', 'none'];

/** Redes criadas para o container (a do par banco + WildFly), fora as que o Docker traz. */
async function redesProprias(container: string): Promise<string[]> {
  try {
    const saida = await executarEAguardar([
      'inspect',
      '--format',
      '{{range $nome, $rede := .NetworkSettings.Networks}}{{$nome}} {{end}}',
      container,
    ]);
    return saida.split(' ').filter((rede) => rede && !REDES_DO_DOCKER.includes(rede));
  } catch {
    return [];
  }
}

function ignorarInexistente(erro: unknown): void {
  if (erro instanceof DockerComandoFalhouError && /no such/i.test(erro.message)) return;
  throw erro;
}

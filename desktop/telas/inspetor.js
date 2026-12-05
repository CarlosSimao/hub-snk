/*
 * Inspetor de campos do Sankhya Om — ver `desktop/src/interface/inspetor.ts`.
 *
 * Injetado pelo processo principal no mundo da página, porque só ali o AngularJS do Sankhya
 * fica visível. Só lê: usa os metadados que a tela já carregou e, quando faltam, consulta o
 * dicionário de dados por SELECT no DbExplorer, com a sessão e as permissões de quem está
 * logado. Nada sai para fora do próprio Sankhya.
 *
 * O processo principal fala com o script por `window.__hubSnkInspetor`:
 * `inspecionar()` no clique do menu de contexto e `configurar()` ao mudar uma chave.
 */
(() => {
  'use strict';

  const configRecebida = window.__hubSnkInspetorConfig;
  delete window.__hubSnkInspetorConfig;
  if (window.__hubSnkInspetor) return;

  const config = { raioX: false, objetosDoBanco: false, tema: 'escuro', ...configRecebida };

  /** Única forma de valor que entra numa consulta: barra aspas e qualquer outra sintaxe. */
  const NOME_FISICO = /^[A-Za-z0-9_]+$/;
  /** O resourceID tem pontos (`br.com.sankhya...`); continua sem aspas nem espaço. */
  const NOME_COM_PONTOS = /^[A-Za-z0-9_.]+$/;
  const NOME_DE_ENTIDADE = /^[A-Z][A-Za-z0-9_]*$/;
  const ATRIBUTOS_DE_CAMPO = [
    'sk-field-name',
    'field-name',
    'data-field-name',
    'fieldname',
    'data-field',
  ];
  const ATRIBUTOS_DE_ENTIDADE = ['sk-entity-name', 'entity-name', 'data-entity-name'];
  const CHAVES_DO_DATASET_NO_ESCOPO = ['skDataset', 'dataset', 'ds', 'skDs'];
  /** Colunas da grade que não são campo: seleção, numeração e agrupamento. */
  const COLUNAS_SEM_CAMPO = /^(ag-Grid-AutoColumn|checkbox|cbx|0)$/i;
  const SELETOR_DA_GRADE = 'sk-datagrid, [sk-datagrid]';
  /** Nas células da grade o Sankhya cancela o clique direito sem mostrar menu nenhum. */
  const PREFIXO_DOS_ELEMENTOS_DO_RUFFLE = 'ruffle-';
  const SELETOR_DO_CLIQUE_CANCELADO = '.ag-cell, .ag-row, .ag-header-cell, .ag-body-viewport';
  /** Recusa do Sankhya a quem não tem acesso à tela DbExplorer. */
  const SEM_ACESSO_AO_DBEXPLORER = /requer acesso a tela DbExplorer/i;
  const ANCESTRAIS_CONSULTADOS = 60;
  const TEMPO_MAXIMO_DA_CONSULTA_MS = 15000;
  const ETIQUETAS_DO_RAIO_X = 400;
  const INTERVALO_DO_RAIO_X_MS = 1500;
  const ALTURA_DA_ETIQUETA = 20;
  const LINHAS_PARA_DESVIAR = 3;
  /** Média de uma letra maiúscula em Arial 12px negrito, para saber se a etiqueta cabe. */
  const LARGURA_POR_CARACTERE = 8;
  const TIPOS_DE_CAMPO = {
    I: 'Inteiro',
    F: 'Decimal',
    S: 'Texto',
    D: 'Data',
    H: 'Data e hora',
    T: 'Hora',
    C: 'Texto longo (CLOB)',
    B: 'Binário (BLOB)',
  };

  let ultimoClique = { caminho: [], x: 40, y: 40 };

  // ---------- leitura do AngularJS ----------

  function semErro(funcao) {
    try {
      return funcao();
    } catch {
      return null;
    }
  }

  function escoposDe(elemento) {
    const angular = window.angular;
    if (!elemento || typeof angular?.element !== 'function') return [];
    const envoltorio = semErro(() => angular.element(elemento));
    if (!envoltorio) return [];
    const isolado = semErro(() => envoltorio.isolateScope?.());
    const comum = semErro(() => envoltorio.scope?.());
    return [isolado, comum].filter(
      (escopo, indice, lista) => escopo && lista.indexOf(escopo) === indice,
    );
  }

  function ehDataset(valor) {
    return typeof valor?.getEntityName === 'function';
  }

  function datasetDoEscopo(escopo) {
    return CHAVES_DO_DATASET_NO_ESCOPO.map((chave) => escopo?.[chave]).find(ehDataset) ?? null;
  }

  function datasetDoElemento(elemento) {
    for (const escopo of escoposDe(elemento)) {
      const dataset = datasetDoEscopo(escopo);
      if (dataset) return dataset;
    }
    return null;
  }

  function datasetNoCaminho(caminho) {
    for (const elemento of caminho.slice(0, ANCESTRAIS_CONSULTADOS)) {
      const dataset = datasetDoElemento(elemento);
      if (dataset) return dataset;
    }
    return null;
  }

  function datasetDaGrade(elemento) {
    const grade = elemento.closest?.(SELETOR_DA_GRADE);
    return grade ? datasetDoElemento(grade) : null;
  }

  function metadadosDoCampo(dataset, nomeDoCampo) {
    if (!nomeDoCampo || typeof dataset?.getFieldMetadata !== 'function') return null;
    return semErro(() => dataset.getFieldMetadata(nomeDoCampo));
  }

  function entidadeDoDataset(dataset) {
    return dataset ? semErro(() => dataset.getEntityName()) : null;
  }

  function descricaoDaEntidade(dataset) {
    return typeof dataset?.getEntityDescription === 'function'
      ? semErro(() => dataset.getEntityDescription())
      : null;
  }

  // ---------- campo sob o cursor ----------

  function campoDoFormulario(elemento) {
    if (elemento.localName !== 'sk-form-item') return null;
    const escopo = escoposDe(elemento)[0];
    const propriedades = escopo?.properties;
    if (!propriedades?.fieldName) return null;
    return {
      nome: propriedades.fieldName,
      rotulo: propriedades.description ?? null,
      dataset: datasetDoEscopo(escopo),
      origem: 'formulário',
    };
  }

  function campoDaGrade(elemento) {
    const coluna = elemento.getAttribute?.('col-id');
    if (!coluna || COLUNAS_SEM_CAMPO.test(coluna)) return null;
    return { nome: coluna, rotulo: null, dataset: datasetDaGrade(elemento), origem: 'grade' };
  }

  function campoDoComponente(elemento) {
    const doAtributo = ATRIBUTOS_DE_CAMPO.map((nome) => elemento.getAttribute?.(nome)).find(
      Boolean,
    );
    const nome = doAtributo ?? (typeof elemento.fieldName === 'string' ? elemento.fieldName : null);
    if (!nome || !NOME_COM_PONTOS.test(nome)) return null;
    return { nome, rotulo: null, dataset: null, origem: 'componente' };
  }

  function campoNoCaminho(caminho) {
    for (const elemento of caminho.slice(0, ANCESTRAIS_CONSULTADOS)) {
      const campo =
        campoDoFormulario(elemento) ?? campoDaGrade(elemento) ?? campoDoComponente(elemento);
      if (campo) return campo;
    }
    return null;
  }

  function entidadeNoCaminho(caminho) {
    for (const elemento of caminho) {
      const doAtributo = ATRIBUTOS_DE_ENTIDADE.map((nome) => elemento.getAttribute?.(nome)).find(
        Boolean,
      );
      const candidata =
        doAtributo ?? (typeof elemento.entityName === 'string' ? elemento.entityName : null);
      if (candidata && NOME_DE_ENTIDADE.test(candidata) && candidata !== 'entityName')
        return candidata;
      const daUnidade = /dd:\/\/([A-Za-z0-9_]+)/.exec(elemento.dataUnit?.name ?? '');
      if (daUnidade) return daUnidade[1];
    }
    return null;
  }

  /** Clique fora de qualquer campo: a entidade raiz da tela. */
  function entidadeDaTela() {
    const formulario = document.querySelector('sk-dynaform, [sk-dynaform]');
    const dataset = formulario ? datasetDoElemento(formulario) : null;
    if (dataset)
      return { nome: entidadeDoDataset(dataset), descricao: descricaoDaEntidade(dataset) };
    const doFormulario = formulario?.getAttribute('sk-entity-name');
    if (doFormulario && NOME_DE_ENTIDADE.test(doFormulario))
      return { nome: doFormulario, descricao: null };
    const doDataset = document
      .querySelector('sk-dataset[entity-name]')
      ?.getAttribute('entity-name');
    return doDataset ? { nome: doDataset, descricao: null } : null;
  }

  function resourceIdDaTela() {
    return new URLSearchParams(location.search).get('resourceID');
  }

  // ---------- dicionário de dados (DbExplorer, só SELECT) ----------

  const consultasFeitas = new Map();

  function literal(valor, formato = NOME_FISICO) {
    if (typeof valor !== 'string' || !formato.test(valor)) {
      throw new Error(`nome inválido para consulta: ${valor}`);
    }
    return `'${valor}'`;
  }

  async function executarConsulta(sql) {
    const endereco = `${location.origin}/mge/service.sbr?serviceName=DbExplorerSP.executeQuery&outputType=json`;
    const resposta = await fetch(endereco, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json; charset=UTF-8', Accept: 'application/json' },
      body: JSON.stringify({ serviceName: 'DbExplorerSP.executeQuery', requestBody: { sql } }),
    });
    const corpo = await resposta.json();
    if (String(corpo.status) !== '1')
      throw new Error(corpo.statusMessage || 'o Sankhya recusou a consulta');
    const { fieldsMetadata = [], rows = [] } = corpo.responseBody ?? {};
    const colunas = fieldsMetadata.map((coluna) => String(coluna.name).toUpperCase());
    return rows.map((linha) => Object.fromEntries(colunas.map((coluna, i) => [coluna, linha[i]])));
  }

  /** A mesma pergunta se repete a cada clique no mesmo campo; a que falhou pode tentar de novo. */
  function consultar(sql) {
    if (!consultasFeitas.has(sql)) {
      const promessa = executarConsulta(sql);
      promessa.catch(() => consultasFeitas.delete(sql));
      consultasFeitas.set(sql, promessa);
    }
    return consultasFeitas.get(sql);
  }

  async function primeiraLinha(sql) {
    return (await consultar(sql))[0] ?? null;
  }

  function instanciaPeloNome(instancia) {
    return primeiraLinha(
      `SELECT NOMETAB, DESCRINSTANCIA FROM TDDINS WHERE NOMEINSTANCIA = ${literal(instancia)}`,
    );
  }

  function instanciaPeloResourceId(resourceId) {
    return primeiraLinha(
      `SELECT NOMEINSTANCIA, NOMETAB, DESCRINSTANCIA FROM TDDINS WHERE RESOURCEID = ${literal(resourceId, NOME_COM_PONTOS)} ORDER BY NUINSTANCIA`,
    );
  }

  function campoNoDicionario(tabela, coluna) {
    return primeiraLinha(
      `SELECT DESCRCAMPO, TIPCAMPO, CALCULADO, ADICIONAL FROM TDDCAM WHERE NOMETAB = ${literal(tabela)} AND NOMECAMPO = ${literal(coluna)}`,
    );
  }

  async function opcoesNoDicionario(tabela, coluna) {
    const linhas = await consultar(
      `SELECT OPC.VALOR, OPC.OPCAO FROM TDDOPC OPC JOIN TDDCAM CAM ON CAM.NUCAMPO = OPC.NUCAMPO WHERE CAM.NOMETAB = ${literal(tabela)} AND CAM.NOMECAMPO = ${literal(coluna)}`,
    );
    return linhas
      .map((linha) => ({ valor: String(linha.VALOR ?? ''), descricao: String(linha.OPCAO ?? '') }))
      .sort((a, b) => a.valor.localeCompare(b.valor, 'pt-BR', { numeric: true }));
  }

  function opcoesDosMetadados(metadados) {
    if (!Array.isArray(metadados?.options)) return [];
    return metadados.options
      .map((opcao) => {
        if (opcao === null || typeof opcao !== 'object')
          return { valor: String(opcao), descricao: '' };
        // Sankhya Om: `{ data: 'F', value: 'Física' }`; outros componentes: `{ value, label }`.
        if (opcao.data !== undefined) {
          return { valor: String(opcao.data), descricao: String(opcao.value ?? '') };
        }
        return { valor: String(opcao.value ?? ''), descricao: String(opcao.label ?? '') };
      })
      .filter((opcao) => opcao.valor || opcao.descricao);
  }

  // ---------- objetos do banco ----------

  let bancoDetectado = null;

  /** Só o Oracle tem a DUAL: a consulta que falha diz que o banco é SQL Server. */
  function tipoDoBanco() {
    bancoDetectado ??= consultar('SELECT 1 AS UM FROM DUAL').then(
      () => 'Oracle',
      () => consultar('SELECT @@VERSION AS VERSAO').then(() => 'SQL Server'),
    );
    bancoDetectado.catch(() => {
      bancoDetectado = null;
    });
    return bancoDetectado;
  }

  function consultasDeObjetos(banco, tabela) {
    const nome = literal(tabela);
    if (banco === 'Oracle') {
      return {
        triggers: `SELECT TRG.TRIGGER_NAME AS NOME, TRG.TRIGGER_TYPE AS MOMENTO, TRG.TRIGGERING_EVENT AS EVENTO,
            TRG.STATUS AS SITUACAO, OBJ.STATUS AS VALIDADE
          FROM USER_TRIGGERS TRG
          LEFT JOIN USER_OBJECTS OBJ ON OBJ.OBJECT_NAME = TRG.TRIGGER_NAME AND OBJ.OBJECT_TYPE = 'TRIGGER'
          WHERE TRG.TABLE_NAME = ${nome} ORDER BY TRG.TRIGGER_NAME`,
        dependentes: `SELECT DEP.NAME AS NOME, DEP.TYPE AS TIPO, OBJ.STATUS AS VALIDADE
          FROM USER_DEPENDENCIES DEP
          LEFT JOIN USER_OBJECTS OBJ ON OBJ.OBJECT_NAME = DEP.NAME AND OBJ.OBJECT_TYPE = DEP.TYPE
          WHERE DEP.REFERENCED_NAME = ${nome} AND DEP.REFERENCED_TYPE = 'TABLE' ORDER BY DEP.TYPE, DEP.NAME`,
      };
    }
    return {
      triggers: `SELECT TRG.NAME AS NOME, CASE TRG.IS_INSTEAD_OF_TRIGGER WHEN 1 THEN 'INSTEAD OF' ELSE 'AFTER' END AS MOMENTO,
          EVT.TYPE_DESC AS EVENTO, CASE TRG.IS_DISABLED WHEN 1 THEN 'DISABLED' ELSE 'ENABLED' END AS SITUACAO,
          'VALID' AS VALIDADE
        FROM SYS.TRIGGERS TRG
        JOIN SYS.TRIGGER_EVENTS EVT ON EVT.OBJECT_ID = TRG.OBJECT_ID
        WHERE TRG.PARENT_ID = OBJECT_ID(${nome}) ORDER BY TRG.NAME`,
      dependentes: `SELECT DISTINCT OBJ.NAME AS NOME, OBJ.TYPE_DESC AS TIPO, 'VALID' AS VALIDADE
        FROM SYS.SQL_EXPRESSION_DEPENDENCIES DEP
        JOIN SYS.OBJECTS OBJ ON OBJ.OBJECT_ID = DEP.REFERENCING_ID
        WHERE DEP.REFERENCED_ID = OBJECT_ID(${nome}) ORDER BY OBJ.TYPE_DESC, OBJ.NAME`,
    };
  }

  /** O SQL Server devolve uma linha por evento da mesma trigger. */
  function agruparTriggers(linhas) {
    const porNome = new Map();
    for (const linha of linhas) {
      const existente = porNome.get(linha.NOME);
      if (existente) {
        existente.evento += ` OR ${linha.EVENTO}`;
        continue;
      }
      porNome.set(linha.NOME, {
        nome: linha.NOME,
        momento: linha.MOMENTO ?? '',
        evento: linha.EVENTO ?? '',
        ativa: linha.SITUACAO === 'ENABLED',
        valida: linha.VALIDADE !== 'INVALID',
      });
    }
    return [...porNome.values()];
  }

  async function objetosDoBanco(tabela) {
    const banco = await tipoDoBanco();
    const consultas = consultasDeObjetos(banco, tabela);
    const [linhasDeTriggers, linhasDeDependentes] = await Promise.all([
      consultar(consultas.triggers),
      consultar(consultas.dependentes),
    ]);
    const triggers = agruparTriggers(linhasDeTriggers);
    const nomesDasTriggers = new Set(triggers.map((trigger) => trigger.nome));
    const dependentes = linhasDeDependentes
      .filter((linha) => !nomesDasTriggers.has(linha.NOME))
      .map((linha) => ({
        nome: linha.NOME,
        tipo: String(linha.TIPO ?? '').replaceAll('_', ' '),
        valido: linha.VALIDADE !== 'INVALID',
      }));
    return { banco, tabela, triggers, dependentes };
  }

  // ---------- identificação ----------

  function preencherPelosMetadados(resultado, campo, dataset) {
    const partes = campo.nome.split('.');
    resultado.coluna = partes.at(-1);
    resultado.ligacao = partes.length > 1 ? partes[0] : null;
    resultado.rotulo = campo.rotulo;
    const metadados = metadadosDoCampo(dataset, campo.nome);
    if (!metadados) return;

    resultado.fonte = 'metadados da tela';
    resultado.tabela = metadados.tableName ?? null;
    resultado.coluna = metadados.id ?? resultado.coluna;
    resultado.rotulo = metadados.description ?? resultado.rotulo;
    const tipoDeUsuario = metadados.userType !== 'ENTITY' ? metadados.userType : null;
    resultado.tipo = tipoDeUsuario ?? metadados.dataType ?? metadados.userType ?? null;
    resultado.calculado = Boolean(metadados.calculated);
    resultado.adicional = Boolean(metadados.isUserField) || /^AD_/.test(resultado.coluna);
    resultado.opcoesDaTela = opcoesDosMetadados(metadados);

    const chaveEstrangeira = metadados.fk;
    if (chaveEstrangeira?.entity) {
      const tabelaReferenciada = chaveEstrangeira.fmdPresentation?.tableName;
      const destino = [tabelaReferenciada, chaveEstrangeira.targetField].filter(Boolean).join('.');
      resultado.referencia = `${destino} (${chaveEstrangeira.entity})`;
    }
    if (resultado.ligacao) {
      resultado.campoDeLigacao = metadados.codeFieldName ?? null;
      resultado.tabelaDeOrigem =
        metadadosDoCampo(dataset, metadados.codeFieldName)?.tableName ?? null;
      resultado.entidadeDaLigacao = metadados.relationEntityName ?? null;
    }
  }

  async function completarInstancia(resultado) {
    if (resultado.instancia) {
      if (resultado.tabela || resultado.ligacao) return;
      const linha = await instanciaPeloNome(resultado.instancia);
      if (!linha) return;
      resultado.tabela = linha.NOMETAB;
      resultado.descricaoInstancia ??= linha.DESCRINSTANCIA;
      resultado.fonte ??= 'dicionário (TDDINS)';
      return;
    }
    const daTela = entidadeDaTela();
    if (daTela?.nome) {
      resultado.instancia = daTela.nome;
      resultado.descricaoInstancia = daTela.descricao;
      const linha = await instanciaPeloNome(daTela.nome);
      resultado.tabela = linha?.NOMETAB ?? null;
      resultado.fonte = 'dicionário (TDDINS)';
      return;
    }
    if (!resultado.resourceID) return;
    const linha = await instanciaPeloResourceId(resultado.resourceID);
    if (!linha) return;
    resultado.instancia = linha.NOMEINSTANCIA;
    resultado.tabela = linha.NOMETAB;
    resultado.descricaoInstancia = linha.DESCRINSTANCIA;
    resultado.fonte = 'dicionário (TDDINS pelo resourceID)';
  }

  async function completarCampo(resultado, temCampo) {
    if (!resultado.tabela || !resultado.coluna || (resultado.rotulo && resultado.tipo)) return;
    const linha = await campoNoDicionario(resultado.tabela, resultado.coluna);
    if (!linha) {
      if (temCampo) {
        resultado.avisos.push(
          `Campo não encontrado no TDDCAM da tabela ${resultado.tabela} (pode ser campo virtual da tela).`,
        );
      }
      return;
    }
    resultado.rotulo ??= linha.DESCRCAMPO;
    resultado.tipo ??= linha.TIPCAMPO;
    resultado.calculado ||= linha.CALCULADO === 'S';
    resultado.adicional ||= linha.ADICIONAL === 'S';
  }

  /** O TDDOPC é a lista completa; a da tela fica de reserva para quando o banco recusar. */
  async function completarOpcoes(resultado) {
    const reserva = resultado.opcoesDaTela ?? [];
    let doDicionario = [];
    try {
      doDicionario = await opcoesNoDicionario(resultado.tabela, resultado.coluna);
    } catch (erro) {
      if (!reserva.length) throw erro;
    }
    if (doDicionario.length) {
      resultado.opcoes = doDicionario;
      resultado.fonteDasOpcoes = 'TDDOPC';
    } else if (reserva.length) {
      resultado.opcoes = reserva;
      resultado.fonteDasOpcoes = 'metadados da tela';
    }
  }

  async function etapa(resultado, descricao, tarefa) {
    try {
      await tarefa();
    } catch (erro) {
      const mensagem = String(erro?.message ?? erro);
      const aviso = SEM_ACESSO_AO_DBEXPLORER.test(mensagem)
        ? 'Sem acesso à tela DbExplorer: o painel mostra só o que a própria tela carregou.'
        : `${descricao} falhou: ${mensagem}`;
      // Sem o DbExplorer todas as etapas falham pelo mesmo motivo: um aviso basta.
      if (!resultado.avisos.includes(aviso)) resultado.avisos.push(aviso);
    }
  }

  function diagnostico(caminho) {
    const LIMITE_DE_ELEMENTOS = 15;
    const LIMITE_DE_ATRIBUTOS = 12;
    const LIMITE_DO_VALOR = 40;
    return {
      url: location.href,
      angular: Boolean(window.angular),
      caminho: caminho.slice(0, LIMITE_DE_ELEMENTOS).map((elemento) => {
        const atributos = [...(elemento.attributes ?? [])]
          .filter((atributo) => atributo.name !== 'style')
          .slice(0, LIMITE_DE_ATRIBUTOS)
          .map((atributo) => `${atributo.name}=${atributo.value.slice(0, LIMITE_DO_VALOR)}`);
        return `${elemento.localName}${atributos.length ? ` [${atributos.join(' | ')}]` : ''}`;
      }),
    };
  }

  async function identificar(caminho) {
    const campo = campoNoCaminho(caminho);
    const dataset = campo?.dataset ?? datasetNoCaminho(caminho);
    const resultado = {
      campo: campo?.nome ?? null,
      instancia: entidadeDoDataset(dataset) ?? entidadeNoCaminho(caminho),
      descricaoInstancia: descricaoDaEntidade(dataset),
      resourceID: resourceIdDaTela(),
      tabela: null,
      coluna: null,
      rotulo: null,
      tipo: null,
      fonte: null,
      ligacao: null,
      calculado: false,
      adicional: false,
      avisos: [],
    };
    if (campo) preencherPelosMetadados(resultado, campo, dataset);

    await etapa(resultado, 'Consulta ao dicionário', async () => {
      await completarInstancia(resultado);
      await completarCampo(resultado, Boolean(campo));
    });
    if (campo && resultado.tabela && resultado.coluna) {
      await etapa(resultado, 'Lista de opções', () => completarOpcoes(resultado));
    }
    if (config.objetosDoBanco && resultado.tabela) {
      await etapa(resultado, 'Objetos do banco', async () => {
        resultado.objetos = await objetosDoBanco(resultado.tabela);
      });
    }

    if (!campo) resultado.avisos.push('Nenhum campo sob o cursor: mostrando a tela.');
    if (campo && !dataset)
      resultado.avisos.push('Dataset do campo não localizado: tabela deduzida pela instância.');
    if (resultado.calculado)
      resultado.avisos.push('Campo calculado: não existe como coluna física.');
    if (!resultado.tabela) resultado.diagnostico = diagnostico(caminho);
    return resultado;
  }

  // ---------- área de transferência ----------

  /** Base em http não é contexto seguro: sem a API nova, só o `execCommand` copia. */
  async function copiarTexto(texto) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(texto);
      return;
    }
    const campoTemporario = document.createElement('textarea');
    campoTemporario.value = texto;
    campoTemporario.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.documentElement.appendChild(campoTemporario);
    campoTemporario.select();
    const copiou = document.execCommand('copy');
    campoTemporario.remove();
    if (!copiou) throw new Error('o navegador recusou copiar');
  }

  // ---------- painel ----------

  /** Cores do HUB SNK (`public/css/styles.css`), escuro por padrão e claro pelo tema. */
  const CORES_DO_HUB = `
    :host {
      all: initial;
      --fundo: #131c30; --fundo-suave: #0d1425; --texto: #e8eefc; --texto-fraco: #97a5c0;
      --borda: rgba(148, 163, 184, .14); --borda-forte: rgba(148, 163, 184, .26);
      --marca: #66cb66; --destaque: #60a5fa; --aviso: #f59e0b; --perigo: #ef4444;
      --sombra: 0 20px 50px -24px rgba(0, 0, 0, .85);
      --sans: Arial, 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
      --mono: Consolas, 'Cascadia Mono', monospace;
    }
    :host([data-tema='claro']) {
      --fundo: #ffffff; --fundo-suave: #f1f5f9; --texto: #0f172a; --texto-fraco: #475569;
      --borda: rgba(15, 23, 42, .1); --borda-forte: rgba(15, 23, 42, .18);
      --marca: #2f8f3a; --destaque: #2563eb; --aviso: #b45309; --perigo: #dc2626;
      --sombra: 0 18px 40px -28px rgba(15, 23, 42, .5);
    }
  `;

  const ESTILO_DO_PAINEL = `${CORES_DO_HUB}
    .painel { position: fixed; z-index: 2147483647; width: max-content; min-width: 320px; max-width: 480px;
      max-height: calc(100vh - 16px); display: flex; flex-direction: column; overflow: hidden;
      background: var(--fundo); color: var(--texto); border: 1px solid var(--borda-forte); border-radius: 16px;
      box-shadow: var(--sombra), 0 4px 14px rgba(0, 0, 0, .18); font: 13px/1.5 var(--sans); }
    .topo { display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 10px 14px; border-bottom: 1px solid var(--borda); font-weight: 700; }
    .topo span::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 8px;
      border-radius: 50%; background: var(--marca); vertical-align: 1px; }
    .fechar { all: unset; cursor: pointer; padding: 0 6px; border-radius: 6px; color: var(--texto-fraco);
      font-size: 20px; line-height: 1.2; }
    .fechar:hover, .fechar:focus-visible { color: var(--texto); background: var(--fundo-suave); }
    .corpo { padding: 12px 14px; overflow: auto; }
    .principal { margin-bottom: 10px; font: 700 16px/1.3 var(--mono); color: var(--marca); word-break: break-all; }
    table { border-collapse: collapse; width: 100%; }
    td { padding: 3px 0; vertical-align: top; }
    .chave { padding-right: 14px; color: var(--texto-fraco); white-space: nowrap; }
    .valor { font-family: var(--mono); word-break: break-all; }
    .secao { margin-top: 12px; }
    .titulo-da-secao { margin-bottom: 6px; font-weight: 700; }
    .titulo-da-secao small { font-weight: 400; color: var(--texto-fraco); }
    .lista { max-height: 200px; overflow: auto; border: 1px solid var(--borda-forte); border-radius: 10px; }
    .lista td { padding: 4px 10px; border-bottom: 1px solid var(--borda); }
    .lista tr:last-child td { border-bottom: 0; }
    .codigo { font-family: var(--mono); font-weight: 700; color: var(--destaque); white-space: nowrap; }
    .codigo.inativo { color: var(--texto-fraco); text-decoration: line-through; }
    .subtitulo { background: var(--fundo-suave); color: var(--texto-fraco); font-size: 12px; font-weight: 700; }
    .selo { display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 6px; font-size: 11px;
      color: var(--perigo); background: color-mix(in srgb, var(--perigo) 14%, transparent); }
    .aviso { margin-top: 10px; padding: 8px 10px; border-radius: 10px; font-size: 12px; color: var(--aviso);
      border: 1px solid color-mix(in srgb, var(--aviso) 45%, transparent);
      background: color-mix(in srgb, var(--aviso) 12%, transparent); }
    .copias { padding: 10px 14px; border-top: 1px solid var(--borda); background: var(--fundo-suave); }
    .titulo-das-copias { margin-bottom: 6px; color: var(--texto-fraco); font-size: 11px; font-weight: 700;
      letter-spacing: .6px; text-transform: uppercase; }
    .acoes { display: flex; flex-wrap: wrap; gap: 6px; }
    .botao { all: unset; cursor: pointer; padding: 5px 10px; border: 1px solid var(--borda-forte); border-radius: 10px;
      background: var(--fundo); color: var(--texto); font: 600 12px/1.3 var(--sans); }
    .botao:hover, .botao:focus-visible { border-color: var(--destaque);
      background: color-mix(in srgb, var(--destaque) 12%, var(--fundo)); }
    .retorno { align-self: center; color: var(--marca); font-size: 12px; font-weight: 600; }
    .busca { box-sizing: border-box; width: 100%; margin-bottom: 10px; padding: 7px 10px; border-radius: 10px;
      border: 1px solid var(--borda-forte); background: var(--fundo-suave); color: var(--texto); font: 13px var(--sans); }
    .busca:focus { outline: 2px solid var(--destaque); outline-offset: 1px; }
    .painel.largo { width: min(640px, calc(100vw - 16px)); max-width: none; }
    .lista-flex { max-height: min(440px, 58vh); overflow: auto; border: 1px solid var(--borda-forte); border-radius: 12px; }
    .entidade-flex { position: sticky; top: 0; z-index: 1; display: flex; align-items: baseline; gap: 10px;
      padding: 10px 14px; background: var(--fundo-suave); border-bottom: 1px solid var(--borda-forte); }
    .entidade-flex + .campo-flex { border-top: 0; }
    .entidade-flex .nome { font-weight: 700; font-size: 14px; }
    .entidade-flex small { color: var(--texto-fraco); font: 12px var(--mono); }
    .entidade-flex .quantidade { margin-left: auto; color: var(--texto-fraco); font-size: 12px; white-space: nowrap; }
    .campo-flex { all: unset; box-sizing: border-box; display: grid; grid-template-columns: 170px 1fr auto;
      align-items: baseline; gap: 4px 14px; width: 100%; padding: 9px 14px; border-top: 1px solid var(--borda);
      cursor: copy; font: 13px/1.45 var(--sans); }
    .campo-flex:hover, .campo-flex:focus-visible { background: color-mix(in srgb, var(--destaque) 12%, var(--fundo)); }
    .campo-flex .codigo { word-break: break-all; font-size: 12.5px; }
    .campo-flex .tipo { padding: 1px 8px; border: 1px solid var(--borda-forte); border-radius: 999px;
      color: var(--texto-fraco); font-size: 11px; white-space: nowrap; }
    .campo-flex .detalhe { grid-column: 2 / -1; color: var(--texto-fraco); font-size: 12px; }
    .campo-flex .detalhe b { font-weight: 600; color: var(--texto); }
    .rodape-flex { display: flex; justify-content: space-between; gap: 12px; margin-top: 10px; }
    [hidden] { display: none !important; }
  `;

  let painelAberto = null;

  function criar(tag, classe, texto) {
    const elemento = document.createElement(tag);
    if (classe) elemento.className = classe;
    if (texto !== undefined && texto !== null) elemento.textContent = String(texto);
    return elemento;
  }

  function fecharPainel() {
    painelAberto?.remove();
    painelAberto = null;
    document.removeEventListener('keydown', fecharComEsc, true);
    document.removeEventListener('mousedown', fecharAoClicarFora, true);
  }

  function fecharComEsc(evento) {
    if (evento.key === 'Escape') fecharPainel();
  }

  function fecharAoClicarFora(evento) {
    if (painelAberto && !evento.composedPath().includes(painelAberto)) fecharPainel();
  }

  /** Shadow DOM: o CSS do Sankhya não alcança o painel, e o do painel não vaza para a tela. */
  function abrirPainel(titulo) {
    fecharPainel();
    painelAberto = document.createElement('hub-snk-inspetor');
    painelAberto.dataset.tema = config.tema;
    const raiz = painelAberto.attachShadow({ mode: 'open' });
    raiz.appendChild(criar('style', null, ESTILO_DO_PAINEL));
    const painel = criar('div', 'painel');
    painel.setAttribute('role', 'dialog');
    painel.setAttribute('aria-label', titulo);
    const topo = criar('div', 'topo');
    topo.appendChild(criar('span', null, titulo));
    const fechar = criar('button', 'fechar', '×');
    fechar.title = 'Fechar (Esc)';
    fechar.setAttribute('aria-label', 'Fechar');
    fechar.addEventListener('click', fecharPainel);
    topo.appendChild(fechar);
    painel.appendChild(topo);
    raiz.appendChild(painel);
    document.documentElement.appendChild(painelAberto);
    document.addEventListener('keydown', fecharComEsc, true);
    // Depois do clique atual: o mesmo mousedown que abriu não pode fechar.
    setTimeout(() => document.addEventListener('mousedown', fecharAoClicarFora, true), 0);
    return painel;
  }

  function posicionarPainel(painel) {
    const MARGEM = 8;
    const x = Math.min(ultimoClique.x + MARGEM, window.innerWidth - painel.offsetWidth - MARGEM);
    const y = Math.min(ultimoClique.y + MARGEM, window.innerHeight - painel.offsetHeight - MARGEM);
    painel.style.left = `${Math.max(MARGEM, x)}px`;
    painel.style.top = `${Math.max(MARGEM, y)}px`;
  }

  function mostrarConsultando() {
    const painel = abrirPainel('Inspetor de campos');
    painel.appendChild(criar('div', 'corpo', 'Consultando...'));
    posicionarPainel(painel);
  }

  function descricaoDoTipo(tipo) {
    if (!tipo) return null;
    return TIPOS_DE_CAMPO[tipo] ? `${tipo} - ${TIPOS_DE_CAMPO[tipo]}` : tipo;
  }

  function tabelaDeDetalhes(resultado) {
    const tabela = criar('table');
    const linha = (chave, valor) => {
      if (valor === null || valor === undefined || valor === '') return;
      const tr = criar('tr');
      tr.append(criar('td', 'chave', chave), criar('td', 'valor', valor));
      tabela.appendChild(tr);
    };
    const instancia =
      resultado.instancia &&
      resultado.descricaoInstancia &&
      resultado.descricaoInstancia !== resultado.instancia
        ? `${resultado.instancia} (${resultado.descricaoInstancia})`
        : resultado.instancia;
    linha('Descrição', resultado.rotulo);
    linha('Tabela', resultado.tabela);
    linha('Coluna', resultado.coluna);
    if (resultado.campo !== resultado.coluna) linha('Campo na tela', resultado.campo);
    linha('Tipo', descricaoDoTipo(resultado.tipo));
    linha('Referência', resultado.referencia);
    if (resultado.ligacao) {
      linha(
        'Ligação',
        resultado.entidadeDaLigacao
          ? `${resultado.ligacao} (${resultado.entidadeDaLigacao})`
          : resultado.ligacao,
      );
    }
    if (resultado.campoDeLigacao) {
      linha(
        'Pelo campo',
        [resultado.tabelaDeOrigem, resultado.campoDeLigacao].filter(Boolean).join('.'),
      );
    }
    linha('Instância', instancia);
    if (resultado.adicional) linha('Campo adicional', 'Sim');
    linha('Tela (resourceID)', resultado.resourceID);
    linha('Fonte', resultado.fonte);
    return tabela;
  }

  function secaoComLista(titulo, complemento) {
    const secao = criar('div', 'secao');
    const cabecalho = criar('div', 'titulo-da-secao', `${titulo} `);
    cabecalho.appendChild(criar('small', null, complemento));
    const lista = criar('div', 'lista');
    const tabela = criar('table');
    lista.appendChild(tabela);
    secao.append(cabecalho, lista);
    return { secao, tabela };
  }

  function secaoDeOpcoes(resultado) {
    const { secao, tabela } = secaoComLista(
      `Opções (${resultado.opcoes.length})`,
      resultado.fonteDasOpcoes,
    );
    for (const opcao of resultado.opcoes) {
      const tr = criar('tr');
      tr.append(criar('td', 'codigo', opcao.valor), criar('td', null, opcao.descricao));
      tabela.appendChild(tr);
    }
    return secao;
  }

  function linhaDeObjeto(tabela, nome, detalhe, selos) {
    const tr = criar('tr');
    tr.appendChild(criar('td', `codigo${selos.length ? ' inativo' : ''}`, nome));
    const celula = criar('td', null, detalhe);
    for (const selo of selos) celula.appendChild(criar('span', 'selo', selo));
    tr.appendChild(celula);
    tabela.appendChild(tr);
  }

  function subtitulo(tabela, texto) {
    const tr = criar('tr');
    const celula = criar('td', 'subtitulo', texto);
    celula.colSpan = 2;
    tr.appendChild(celula);
    tabela.appendChild(tr);
  }

  function secaoDeObjetos({ banco, tabela: nomeDaTabela, triggers, dependentes }) {
    const { secao, tabela } = secaoComLista(`Objetos do banco - ${nomeDaTabela}`, banco);
    subtitulo(tabela, `Triggers (${triggers.length})`);
    if (!triggers.length) linhaDeObjeto(tabela, '-', 'nenhuma', []);
    for (const trigger of triggers) {
      const selos = [!trigger.ativa && 'desativada', !trigger.valida && 'inválida'].filter(Boolean);
      linhaDeObjeto(tabela, trigger.nome, `${trigger.momento} ${trigger.evento}`.trim(), selos);
    }
    subtitulo(tabela, `Dependentes (${dependentes.length})`);
    if (!dependentes.length) linhaDeObjeto(tabela, '-', 'nenhum', []);
    for (const dependente of dependentes) {
      linhaDeObjeto(
        tabela,
        dependente.nome,
        dependente.tipo,
        dependente.valido ? [] : ['inválido'],
      );
    }
    return secao;
  }

  function textoDoCase(resultado) {
    const aspas = (texto) => `'${String(texto).replaceAll("'", "''")}'`;
    const quando = resultado.opcoes.map(
      (opcao) => `  WHEN ${aspas(opcao.valor)} THEN ${aspas(opcao.descricao)}`,
    );
    return [`CASE ${resultado.tabela}.${resultado.coluna}`, ...quando, 'END'].join('\n');
  }

  function textoDosObjetos({ banco, tabela, triggers, dependentes }) {
    const marcas = (...lista) =>
      lista
        .filter(Boolean)
        .map((marca) => ` [${marca}]`)
        .join('');
    const linhasDeTriggers = triggers.map(
      (trigger) =>
        `  ${trigger.nome} - ${trigger.momento} ${trigger.evento}${marcas(!trigger.ativa && 'desativada', !trigger.valida && 'inválida')}`,
    );
    const linhasDeDependentes = dependentes.map(
      (dependente) =>
        `  ${dependente.tipo} ${dependente.nome}${marcas(!dependente.valido && 'inválido')}`,
    );
    return [
      `Triggers de ${tabela} (${banco}):`,
      ...(linhasDeTriggers.length ? linhasDeTriggers : ['  (nenhuma)']),
      'Dependentes:',
      ...(linhasDeDependentes.length ? linhasDeDependentes : ['  (nenhum)']),
    ].join('\n');
  }

  function copiasDisponiveis(resultado) {
    const copias = [];
    const incluir = (rotulo, texto) => {
      if (texto) copias.push({ rotulo, texto });
    };
    if (resultado.tabela && resultado.coluna)
      incluir('Tabela.Campo', `${resultado.tabela}.${resultado.coluna}`);
    incluir('Tabela', resultado.tabela);
    if (resultado.campo) incluir('Campo', resultado.coluna);
    incluir('Instância', resultado.instancia);
    if (resultado.opcoes?.length) {
      incluir(
        'Opções',
        resultado.opcoes.map((opcao) => `${opcao.valor} = ${opcao.descricao}`).join('\n'),
      );
      incluir('Case', textoDoCase(resultado));
    }
    if (resultado.objetos) incluir('Objetos', textoDosObjetos(resultado.objetos));
    if (resultado.diagnostico)
      incluir('Diagnóstico', JSON.stringify(resultado.diagnostico, null, 1));
    return copias;
  }

  function barraDeCopias(resultado) {
    const secao = criar('div', 'copias');
    const titulo = criar('div', 'titulo-das-copias', 'Copiar');
    titulo.id = 'titulo-das-copias';
    const barra = criar('div', 'acoes');
    barra.setAttribute('role', 'group');
    barra.setAttribute('aria-labelledby', titulo.id);
    const retorno = criar('span', 'retorno');
    retorno.setAttribute('aria-live', 'polite');
    for (const { rotulo, texto } of copiasDisponiveis(resultado)) {
      const botao = criar('button', 'botao', rotulo);
      botao.title = `Copiar ${rotulo}`;
      botao.addEventListener('click', () => {
        copiarTexto(texto).then(
          () => (retorno.textContent = 'Copiado.'),
          (erro) => (retorno.textContent = `Não foi possível copiar: ${erro.message}`),
        );
      });
      barra.appendChild(botao);
    }
    barra.appendChild(retorno);
    secao.append(titulo, barra);
    return secao;
  }

  function mostrarResultado(resultado) {
    const painel = abrirPainel(resultado.campo ? 'Campo do Sankhya' : 'Tela do Sankhya');
    const corpo = criar('div', 'corpo');
    const principal = resultado.tabela
      ? [resultado.tabela, resultado.coluna].filter(Boolean).join('.')
      : (resultado.instancia ?? resultado.campo ?? 'Não identificado');
    corpo.append(criar('div', 'principal', principal), tabelaDeDetalhes(resultado));
    if (resultado.opcoes?.length) corpo.appendChild(secaoDeOpcoes(resultado));
    if (resultado.objetos) corpo.appendChild(secaoDeObjetos(resultado.objetos));
    if (resultado.avisos.length)
      corpo.appendChild(criar('div', 'aviso', resultado.avisos.join(' ')));
    painel.append(corpo, barraDeCopias(resultado));
    posicionarPainel(painel);
  }

  function semResposta() {
    return new Promise((resolver) => {
      setTimeout(
        () => resolver({ avisos: ['O Sankhya não respondeu a tempo.'], campo: null }),
        TEMPO_MAXIMO_DA_CONSULTA_MS,
      );
    });
  }

  async function inspecionar() {
    if (EH_TELA_FLEX) {
      await mostrarCamposDaTelaFlex();
      return;
    }
    mostrarConsultando();
    try {
      mostrarResultado(await Promise.race([identificar(ultimoClique.caminho), semResposta()]));
    } catch (erro) {
      mostrarResultado({ campo: null, avisos: [`Falha ao identificar: ${erro?.message ?? erro}`] });
    }
  }

  // ---------- telas Flex ----------
  //
  // A tela Flex é desenhada pelo Ruffle numa área só, sem campo para ler. O que dá para saber
  // é o que ela pediu ao servidor: cada `CRUDServiceProvider.getMetadados` devolve, em XML,
  // as entidades e os campos que a tela usa. O painel lista esses campos com uma busca.

  const EH_TELA_FLEX = /\.flex$/i.test(location.pathname);
  const SERVICO_DE_METADADOS = /serviceName=CRUDServiceProvider\.getMetadados/;
  /** O Sankhya responde os metadados em ISO-8859-1: decodificar como UTF-8 estraga os acentos. */
  const CODIFICACAO_DOS_METADADOS = 'iso-8859-1';
  /** Entidades pedidas pela tela, por instância: `{ descricao, campos: Map<nome, campo> }`. */
  const entidadesDaTelaFlex = new Map();

  function camposDaEntidade(entidade) {
    return [...entidade.children]
      .filter((filho) => filho.localName === 'field')
      .map((campo) => ({
        nome: campo.getAttribute('name'),
        descricao: campo.getAttribute('description') ?? '',
        tipo: campo.getAttribute('type'),
        referencia: campo.getAttribute('fkTargetEntityName'),
        opcoes: [...campo.children]
          .filter((filho) => filho.localName === 'option')
          .map((opcao) => ({
            valor: opcao.getAttribute('key'),
            descricao: opcao.getAttribute('value'),
          })),
      }));
  }

  /** Entidade de ligação vem com o nome da relação (`Parceiro2`): a instância é o alvo da chave. */
  function registrarMetadados(conteudo) {
    const texto = new TextDecoder(CODIFICACAO_DOS_METADADOS).decode(conteudo);
    const xml = new DOMParser().parseFromString(texto, 'text/xml');
    const alvoDaRelacao = new Map(
      [...xml.querySelectorAll('field[fkRelationName]')].map((campo) => [
        campo.getAttribute('fkRelationName'),
        campo.getAttribute('fkTargetEntityName'),
      ]),
    );
    for (const entidade of xml.querySelectorAll('entity')) {
      const nome = entidade.getAttribute('name');
      const instancia = entidade.hasAttribute('path') ? (alvoDaRelacao.get(nome) ?? nome) : nome;
      if (!instancia || !NOME_FISICO.test(instancia)) continue;
      const registrada = entidadesDaTelaFlex.get(instancia) ?? {
        descricao: entidade.getAttribute('description') ?? '',
        campos: new Map(),
      };
      for (const campo of camposDaEntidade(entidade)) registrada.campos.set(campo.nome, campo);
      entidadesDaTelaFlex.set(instancia, registrada);
    }
  }

  /** O Ruffle busca tudo pelo `fetch` da página: a cópia da resposta é lida sem atrasar a tela. */
  function observarMetadadosDoFlex() {
    const fetchOriginal = window.fetch;
    window.fetch = async function (entrada) {
      const resposta = await fetchOriginal.apply(window, arguments);
      const endereco = typeof entrada === 'string' ? entrada : String(entrada?.url ?? '');
      if (SERVICO_DE_METADADOS.test(endereco)) {
        resposta
          .clone()
          .arrayBuffer()
          .then(registrarMetadados)
          .catch((erro) => console.warn('HUB SNK: metadados da tela Flex não lidos', erro));
      }
      return resposta;
    };
  }

  async function tabelasDasInstancias(instancias) {
    const linhas = await consultar(
      `SELECT NOMEINSTANCIA, NOMETAB FROM TDDINS WHERE NOMEINSTANCIA IN (${instancias.map((nome) => literal(nome)).join(', ')})`,
    );
    return new Map(linhas.map((linha) => [linha.NOMEINSTANCIA, linha.NOMETAB]));
  }

  function textoDeBusca(campo, entidade) {
    return `${campo.nome} ${campo.descricao} ${entidade.descricao}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function linhaDoCampoFlex(campo, prefixo, retorno) {
    const linha = criar('button', 'campo-flex');
    linha.title = `Copiar ${prefixo}.${campo.nome}`;
    linha.append(
      criar('span', 'codigo', campo.nome),
      criar('span', null, campo.descricao),
      criar('span', 'tipo', TIPOS_DE_CAMPO[campo.tipo] ?? campo.tipo ?? ''),
    );
    const detalhe = (rotulo, texto) => {
      const elemento = criar('span', 'detalhe');
      elemento.append(criar('b', null, `${rotulo}: `), texto);
      linha.appendChild(elemento);
    };
    if (campo.referencia) detalhe('Referência', campo.referencia);
    if (campo.opcoes.length) {
      detalhe(
        'Opções',
        campo.opcoes.map((opcao) => `${opcao.valor} = ${opcao.descricao}`).join(' · '),
      );
    }
    linha.addEventListener('click', () => {
      copiarTexto(`${prefixo}.${campo.nome}`).then(
        () => (retorno.textContent = `Copiado: ${prefixo}.${campo.nome}`),
        (erro) => (retorno.textContent = `Não foi possível copiar: ${erro.message}`),
      );
    });
    return linha;
  }

  function listaDeCamposFlex(tabelas, retorno) {
    const lista = criar('div', 'lista-flex');
    const grupos = [...entidadesDaTelaFlex].map(([instancia, entidade]) => {
      const prefixo = tabelas.get(instancia) ?? instancia;
      const titulo = criar('div', 'entidade-flex');
      titulo.append(
        criar('span', 'nome', entidade.descricao || instancia),
        criar('small', null, tabelas.has(instancia) ? `${prefixo} · ${instancia}` : instancia),
        criar('span', 'quantidade', `${entidade.campos.size} campos`),
      );
      const linhas = [...entidade.campos.values()].map((campo) => ({
        elemento: linhaDoCampoFlex(campo, prefixo, retorno),
        busca: textoDeBusca(campo, entidade),
      }));
      lista.append(titulo, ...linhas.map((linha) => linha.elemento));
      return { titulo, linhas };
    });
    const filtrar = (termo) => {
      const procurado = textoDeBusca({ nome: termo, descricao: '' }, { descricao: '' }).trim();
      for (const { titulo, linhas } of grupos) {
        let algumVisivel = false;
        for (const { elemento, busca } of linhas) {
          elemento.hidden = !busca.includes(procurado);
          algumVisivel ||= !elemento.hidden;
        }
        titulo.hidden = !algumVisivel;
      }
    };
    return { lista, filtrar };
  }

  async function mostrarCamposDaTelaFlex() {
    if (!entidadesDaTelaFlex.size) {
      mostrarResultado({
        campo: null,
        resourceID: resourceIdDaTela(),
        avisos: [
          'A tela Flex ainda não pediu os campos ao Sankhya. Espere ela terminar de abrir (pode levar quase um minuto) e tente de novo. Se ela foi aberta antes de ligar o Inspetor, feche e abra a tela.',
        ],
      });
      return;
    }
    mostrarConsultando();
    const avisos = [];
    let tabelas = new Map();
    try {
      tabelas = await tabelasDasInstancias([...entidadesDaTelaFlex.keys()]);
    } catch (erro) {
      const mensagem = String(erro?.message ?? erro);
      avisos.push(
        SEM_ACESSO_AO_DBEXPLORER.test(mensagem)
          ? 'Sem acesso à tela DbExplorer: os campos aparecem pela instância, sem a tabela.'
          : `Tabelas não consultadas: ${mensagem}`,
      );
    }
    const painel = abrirPainel('Tela Flex do Sankhya');
    painel.classList.add('largo');
    const corpo = criar('div', 'corpo');
    const busca = criar('input', 'busca');
    busca.type = 'search';
    busca.placeholder = 'Buscar pelo nome que aparece na tela';
    busca.setAttribute('aria-label', 'Buscar campo');
    const retorno = criar('div', 'retorno');
    retorno.setAttribute('aria-live', 'polite');
    const { lista, filtrar } = listaDeCamposFlex(tabelas, retorno);
    busca.addEventListener('input', () => filtrar(busca.value));
    corpo.append(busca, lista);
    if (avisos.length) corpo.appendChild(criar('div', 'aviso', avisos.join(' ')));
    // Na tela Flex não dá para saber o campo clicado: a lista inteira fica à disposição.
    const rodape = criar('div', 'rodape-flex');
    rodape.append(criar('span', 'chave', 'Clique num campo para copiar TABELA.CAMPO.'), retorno);
    corpo.appendChild(rodape);
    painel.appendChild(corpo);
    posicionarPainel(painel);
    busca.focus();
  }

  if (EH_TELA_FLEX) observarMetadadosDoFlex();

  // ---------- raio-x ----------

  /** Fundo sólido e letra de 12px: a etiqueta fica legível sobre qualquer tela do Sankhya. */
  const ESTILO_DO_RAIO_X = `${CORES_DO_HUB}
    .camada { position: fixed; inset: 0; z-index: 2147483646; pointer-events: none; }
    .etiqueta { position: fixed; pointer-events: auto; cursor: copy; padding: 0 7px 0 6px; border-radius: 6px;
      white-space: nowrap; color: var(--texto); background: var(--fundo); border: 1px solid var(--borda-forte);
      border-left: 4px solid var(--marca); box-shadow: 0 2px 6px rgba(0, 0, 0, .3);
      font: 700 12px/${ALTURA_DA_ETIQUETA - 2}px var(--sans); letter-spacing: .2px; }
    .etiqueta.ligacao { border-left-color: var(--destaque); }
    .etiqueta.calculado { border-left-color: var(--texto-fraco); color: var(--texto-fraco); }
    .etiqueta:hover { outline: 2px solid var(--destaque); outline-offset: 1px; }
    .etiqueta.copiada { color: #0f172a; background: var(--marca); }
  `;

  const raioX = { host: null, camada: null, agendado: false, observador: null, intervalo: null };

  /** Ponto visível de verdade: nem cortado por rolagem, nem coberto por pop-up do Sankhya. */
  function pontoMostraElemento(x, y, elemento) {
    if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return false;
    const noTopo = document.elementFromPoint(x, y);
    return Boolean(noTopo) && (elemento === noTopo || elemento.contains(noTopo));
  }

  function informacaoDaEtiqueta(nomeDoCampo, dataset) {
    const metadados = metadadosDoCampo(dataset, nomeDoCampo);
    const coluna = metadados?.id ?? nomeDoCampo.split('.').at(-1);
    return {
      coluna,
      completo: [metadados?.tableName, coluna].filter(Boolean).join('.'),
      descricao: metadados?.description ?? null,
      ligacao: nomeDoCampo.includes('.') ? nomeDoCampo.split('.')[0] : null,
      calculado: Boolean(metadados?.calculated),
    };
  }

  function retanguloDoRotulo(itemDoFormulario) {
    const rotulo = itemDoFormulario.querySelector('label');
    const retangulo = rotulo?.getBoundingClientRect();
    if (retangulo?.width) return { retangulo, alvo: rotulo };
    const entrada = itemDoFormulario.querySelector(
      'input, textarea, select, sk-switch, [contenteditable]',
    );
    const daEntrada = entrada?.getBoundingClientRect();
    if (!daEntrada?.width) return null;
    // Sem rótulo visível, a etiqueta fica logo acima do campo.
    return {
      retangulo: {
        left: daEntrada.left,
        right: daEntrada.left,
        top: daEntrada.top - ALTURA_DA_ETIQUETA,
        height: ALTURA_DA_ETIQUETA,
      },
      alvo: entrada,
      pontoDeTeste: { x: daEntrada.left + 2, y: daEntrada.top + 2 },
    };
  }

  function etiquetasDoFormulario() {
    const etiquetas = [];
    for (const item of document.querySelectorAll('sk-form-item')) {
      const escopo = escoposDe(item)[0];
      const nomeDoCampo = escopo?.properties?.fieldName;
      const ancora = nomeDoCampo ? retanguloDoRotulo(item) : null;
      if (!ancora) continue;
      const { retangulo, alvo, pontoDeTeste } = ancora;
      const ponto = pontoDeTeste ?? {
        x: retangulo.left + 2,
        y: retangulo.top + retangulo.height / 2,
      };
      if (!pontoMostraElemento(ponto.x, ponto.y, alvo)) continue;
      etiquetas.push({
        info: informacaoDaEtiqueta(nomeDoCampo, datasetDoEscopo(escopo)),
        x: retangulo.right + 4,
        y: retangulo.top + Math.max(0, (retangulo.height - ALTURA_DA_ETIQUETA) / 2),
      });
    }
    return etiquetas;
  }

  function etiquetasDaGrade() {
    const etiquetas = [];
    for (const cabecalho of document.querySelectorAll('.ag-header-cell[col-id]')) {
      const coluna = cabecalho.getAttribute('col-id');
      if (COLUNAS_SEM_CAMPO.test(coluna)) continue;
      const retangulo = cabecalho.getBoundingClientRect();
      if (
        !retangulo.width ||
        !pontoMostraElemento(retangulo.left + 4, retangulo.top + retangulo.height / 2, cabecalho)
      )
        continue;
      const info = informacaoDaEtiqueta(coluna, datasetDaGrade(cabecalho));
      const texto = cabecalho.querySelector('.ag-header-cell-text')?.getBoundingClientRect();
      const larguraDaEtiqueta = info.coluna.length * LARGURA_POR_CARACTERE + 10;
      const cabeDepoisDoTexto =
        texto?.width && texto.right + 4 + larguraDaEtiqueta <= retangulo.right - 4;
      etiquetas.push(
        cabeDepoisDoTexto
          ? { info, x: texto.right + 4, y: texto.top + (texto.height - ALTURA_DA_ETIQUETA) / 2 }
          : { info, x: retangulo.left + 2, y: retangulo.top - ALTURA_DA_ETIQUETA / 2 },
      );
    }
    return etiquetas;
  }

  function sobrepoe(a, b) {
    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  }

  /** Colunas estreitas da grade: a etiqueta que bateria na vizinha desce uma linha. */
  function afastarDasOutras(etiqueta, ocupadas) {
    for (let tentativa = 0; tentativa < LINHAS_PARA_DESVIAR; tentativa++) {
      const retangulo = etiqueta.getBoundingClientRect();
      if (!ocupadas.some((ocupada) => sobrepoe(retangulo, ocupada))) break;
      etiqueta.style.top = `${retangulo.top + ALTURA_DA_ETIQUETA + 2}px`;
    }
    ocupadas.push(etiqueta.getBoundingClientRect());
  }

  function desenharEtiqueta({ info, x, y }, ocupadas) {
    const etiqueta = criar('span', 'etiqueta', info.coluna);
    if (info.ligacao) etiqueta.classList.add('ligacao');
    if (info.calculado) etiqueta.classList.add('calculado');
    const detalhes = [
      info.descricao && ` - ${info.descricao}`,
      info.ligacao && ` (ligação ${info.ligacao})`,
      info.calculado && ' (calculado)',
    ].filter(Boolean);
    etiqueta.title = `${info.completo}${detalhes.join('')}\nClique para copiar.`;
    etiqueta.style.left = `${Math.max(0, Math.min(x, window.innerWidth - 80))}px`;
    etiqueta.style.top = `${Math.max(0, y)}px`;
    etiqueta.addEventListener('click', (evento) => {
      evento.preventDefault();
      evento.stopPropagation();
      copiarTexto(info.completo).then(
        () => {
          etiqueta.classList.add('copiada');
          setTimeout(() => etiqueta.classList.remove('copiada'), 700);
        },
        (erro) => console.warn('HUB SNK: o raio-x não copiou', erro),
      );
    });
    raioX.camada.appendChild(etiqueta);
    afastarDasOutras(etiqueta, ocupadas);
  }

  function desenharRaioX() {
    raioX.agendado = false;
    if (!raioX.camada) return;
    // Esvaziar antes de medir: as etiquetas antigas confundiriam o `elementFromPoint`.
    raioX.camada.replaceChildren();
    const etiquetas = [...etiquetasDoFormulario(), ...etiquetasDaGrade()].slice(
      0,
      ETIQUETAS_DO_RAIO_X,
    );
    const ocupadas = [];
    for (const etiqueta of etiquetas) desenharEtiqueta(etiqueta, ocupadas);
  }

  function agendarRaioX() {
    if (raioX.agendado || !raioX.camada) return;
    raioX.agendado = true;
    requestAnimationFrame(desenharRaioX);
  }

  function ligarRaioX() {
    if (raioX.host) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', aplicarRaioX, { once: true });
      return;
    }
    raioX.host = document.createElement('hub-snk-raio-x');
    raioX.host.dataset.tema = config.tema;
    const raiz = raioX.host.attachShadow({ mode: 'open' });
    raiz.appendChild(criar('style', null, ESTILO_DO_RAIO_X));
    raioX.camada = criar('div', 'camada');
    raiz.appendChild(raioX.camada);
    document.documentElement.appendChild(raioX.host);
    window.addEventListener('scroll', agendarRaioX, true);
    window.addEventListener('resize', agendarRaioX);
    // As etiquetas ficam fora do body: desenhá-las não dispara o próprio observador.
    raioX.observador = new MutationObserver(agendarRaioX);
    raioX.observador.observe(document.body, { childList: true, subtree: true });
    // Troca de aba do Sankhya só muda visibilidade, sem nó novo para o observador ver.
    raioX.intervalo = setInterval(agendarRaioX, INTERVALO_DO_RAIO_X_MS);
    agendarRaioX();
  }

  function desligarRaioX() {
    if (!raioX.host) return;
    window.removeEventListener('scroll', agendarRaioX, true);
    window.removeEventListener('resize', agendarRaioX);
    raioX.observador.disconnect();
    clearInterval(raioX.intervalo);
    raioX.host.remove();
    Object.assign(raioX, {
      host: null,
      camada: null,
      agendado: false,
      observador: null,
      intervalo: null,
    });
  }

  function aplicarRaioX() {
    if (config.raioX) ligarRaioX();
    else desligarRaioX();
    // O tema do HUB pode ter mudado desde que o Raio-x ou o painel abriram.
    if (raioX.host) raioX.host.dataset.tema = config.tema;
    if (painelAberto) painelAberto.dataset.tema = config.tema;
  }

  // ---------- ligação com a página e com o HUB ----------

  window.addEventListener(
    'contextmenu',
    (evento) => {
      const caminho = evento.composedPath().filter((no) => no.nodeType === Node.ELEMENT_NODE);
      ultimoClique = { caminho, x: evento.clientX, y: evento.clientY };
      // As células da grade e o Ruffle (mesmo com o menu dele desligado) cancelam o clique
      // direito: sem isto, o menu do HUB nunca aparece ali.
      const cancelado =
        caminho[0]?.closest?.(SELETOR_DO_CLIQUE_CANCELADO) ||
        caminho.some((no) => no.localName.startsWith(PREFIXO_DOS_ELEMENTOS_DO_RUFFLE));
      if (cancelado) {
        Object.defineProperty(evento, 'preventDefault', { value: () => {}, configurable: true });
      }
    },
    true,
  );

  Object.defineProperty(window, '__hubSnkInspetor', {
    value: Object.freeze({
      inspecionar,
      configurar(novaConfig) {
        Object.assign(config, novaConfig);
        aplicarRaioX();
      },
    }),
    writable: false,
    configurable: false,
  });

  aplicarRaioX();
})();

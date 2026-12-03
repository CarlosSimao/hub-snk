import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { RepositorioConfiguracao } from '../repositorio/repositorioConfiguracao.ts';
import { ehSistemaValido, type Credenciais } from '../sankhya/credenciais.ts';
import type { Experience } from '../sankhya/experience.ts';
import type { SessaoDoDesktop } from '../sankhya/sessaoDoDesktop.ts';
import { SISTEMAS_SANKHYA } from '../tipos.ts';
import { requisicaoVeioDoShell } from './seguranca/autenticacaoDoShell.ts';
import { responderErroDoShell } from './comum/respostasDoShell.ts';

/** Único sistema cuja sessão o shell empurra: o ERP é consultado dentro da guia. */
const SISTEMA_COM_SESSAO_EMPURRADA = 'sankhya-experience';

/** Rotas de integração com o Sankhya ERP/Experience, via shell desktop. */

const esquemaDaSessaoEmpurrada = z.object({
  usuario: z.string(),
  token: z.string().min(1),
  expira: z.string().optional().default(''),
});

/**
 * Só o shell desktop empurra sessão: sem o token dele, qualquer processo da
 * máquina poderia trocar o JWT que o backend usa no Experience.
 */
function registrarRotasDeSessaoDoDesktop(
  servidor: FastifyInstance,
  sessaoDoDesktop: SessaoDoDesktop,
  arquivoTokenDoDesktop: string,
  experience: Experience,
  repositorioDeConfiguracao: RepositorioConfiguracao,
): void {
  const caminho = '/api/sankhya/desktop/sessao/:sistema';

  servidor.post<{ Params: { sistema: string } }>(caminho, async (requisicao, resposta) => {
    if (!requisicaoVeioDoShell(requisicao, resposta, arquivoTokenDoDesktop)) {
      return resposta;
    }
    if (requisicao.params.sistema !== SISTEMA_COM_SESSAO_EMPURRADA) {
      return resposta
        .status(404)
        .send({ mensagem: `sistema "${requisicao.params.sistema}" não aceita sessão empurrada` });
    }

    const sessao = esquemaDaSessaoEmpurrada.safeParse(requisicao.body);
    if (!sessao.success) {
      return resposta.status(400).send({ mensagem: 'Envie { usuario, token, expira? }.' });
    }

    /*
     * O shell empurra a cada 15s mesmo sem mudança nenhuma (ver `desktop/src/main.ts`):
     * só redescobre o `person_id` quando o token muda de verdade (login, renovação,
     * ou backend reiniciado sem sessão em memória), senão vira uma chamada ao Experience
     * a cada tick, para sempre.
     */
    const tokenAnterior = sessaoDoDesktop.obter()?.token;
    sessaoDoDesktop.definir(sessao.data);
    if (sessao.data.token !== tokenAnterior) {
      await atualizarExperiencePersonId(experience, repositorioDeConfiguracao);
    }
    return { ok: true };
  });

  servidor.delete<{ Params: { sistema: string } }>(caminho, async (requisicao, resposta) => {
    if (!requisicaoVeioDoShell(requisicao, resposta, arquivoTokenDoDesktop)) {
      return resposta;
    }
    if (requisicao.params.sistema !== SISTEMA_COM_SESSAO_EMPURRADA) {
      return resposta
        .status(404)
        .send({ mensagem: `sistema "${requisicao.params.sistema}" não aceita sessão empurrada` });
    }

    sessaoDoDesktop.limpar();
    return { ok: true };
  });
}

/**
 * Best-effort: se o Experience estiver fora do ar ou o token ainda não valer,
 * a captura da sessão continua ok — só o `person_id` fica para a próxima.
 */
async function atualizarExperiencePersonId(
  experience: Experience,
  repositorioDeConfiguracao: RepositorioConfiguracao,
): Promise<void> {
  try {
    const personId = await experience.descobrirPersonId();
    if (personId !== null) {
      await repositorioDeConfiguracao.definirExperiencePersonId(String(personId));
    }
  } catch {
    // Sem sessão, sem rede: a aba OS só reflete o valor antigo até a próxima captura.
  }
}

export function registrarRotasDeSankhya(
  servidor: FastifyInstance,
  credenciais: Credenciais,
  sessaoDoDesktop: SessaoDoDesktop,
  arquivoTokenDoDesktop: string,
  experience: Experience,
  repositorioDeConfiguracao: RepositorioConfiguracao,
): void {
  registrarRotasDeSessaoDoDesktop(
    servidor,
    sessaoDoDesktop,
    arquivoTokenDoDesktop,
    experience,
    repositorioDeConfiguracao,
  );

  servidor.get('/api/sankhya/shell', async () => ({ disponivel: await credenciais.disponivel() }));

  /**
   * Estado do Sankhya ID e da sessão de cada sistema. Nunca devolve senha — só o nome de
   * usuário e se há valor guardado. O usuário e o aviso são os mesmos nos dois itens.
   */
  servidor.get('/api/sankhya/credenciais', async (_requisicao, resposta) => {
    try {
      return { credenciais: await Promise.all(SISTEMAS_SANKHYA.map((s) => credenciais.status(s))) };
    } catch (erro) {
      return responderErroDoShell(resposta, erro);
    }
  });

  /**
   * A senha em claro, para a janela do Sankhya ID mostrar. Mesma exposição das
   * senhas de base do cadastro: a API local não tem autenticação além da
   * proteção de origem.
   */
  servidor.get('/api/sankhya/id/senha', async (_requisicao, resposta) => {
    try {
      return { senha: await credenciais.revelarSenha() };
    } catch (erro) {
      return responderErroDoShell(resposta, erro);
    }
  });

  servidor.post<{ Body: { usuario?: unknown; senha?: unknown } }>(
    '/api/sankhya/id',
    async (requisicao, resposta) => {
      const { usuario, senha = '' } = requisicao.body ?? {};
      // Só o e-mail é obrigatório: a senha é do Experience, e o SankhyaOm entra pelo Google.
      if (typeof usuario !== 'string' || typeof senha !== 'string' || !usuario.trim()) {
        return resposta.status(400).send({ mensagem: 'Informe o e-mail.' });
      }

      try {
        return await credenciais.gravar(usuario.trim(), senha);
      } catch (erro) {
        return responderErroDoShell(resposta, erro);
      }
    },
  );

  servidor.delete('/api/sankhya/id', async (_requisicao, resposta) => {
    try {
      return await credenciais.remover();
    } catch (erro) {
      return responderErroDoShell(resposta, erro);
    }
  });

  /*
   * Abre a janela "Entrar com Google" no shell e espera a pessoa terminar o login nela.
   * Só o SankhyaOm entra pelo Google.
   */
  servidor.post('/api/sankhya/navegador/google/sankhya-erp', async (_requisicao, resposta) => {
    try {
      const resultado = await credenciais.entrarComGoogle();
      if (!resultado.ok) {
        return resposta.status(409).send({ mensagem: resultado.erro ?? 'O login não terminou.' });
      }
      return resultado;
    } catch (erro) {
      return responderErroDoShell(resposta, erro);
    }
  });

  /* Loga sozinho na guia do sistema com a credencial do cofre e captura a sessão em seguida. */
  servidor.post<{ Params: { sistema: string } }>(
    '/api/sankhya/navegador/autologin/:sistema',
    async (requisicao, resposta) => {
      const { sistema } = requisicao.params;
      if (!ehSistemaValido(sistema)) {
        return resposta.status(404).send({ mensagem: `sistema "${sistema}" não existe` });
      }

      try {
        const resultado = await credenciais.autoLoginSankhya(sistema);
        if (!resultado.ok) {
          return resposta.status(409).send({ mensagem: resultado.erro ?? 'O login não terminou.' });
        }
        if (sistema === 'sankhya-experience') {
          await atualizarExperiencePersonId(experience, repositorioDeConfiguracao);
        }
        return resultado;
      } catch (erro) {
        return responderErroDoShell(resposta, erro);
      }
    },
  );
}

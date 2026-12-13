// Roteador mínimo, sem depender de Node nem de navegador: o mesmo `despachar`
// atende a função da Vercel, o servidor local e o modo demonstração (que roda
// as rotas dentro do navegador, em cima do repositório em memória).

/** Erro com status HTTP. `extra` vai junto no corpo da resposta. */
export class Falha extends Error {
  constructor(status, mensagem, extra = {}) {
    super(mensagem);
    this.status = status;
    this.extra = extra;
  }
}

const FORMATOS = {
  dia: '(\\d{4}-\\d{2}-\\d{2})',
  id: '([\\w.-]{1,80})',
};

/** "GET /dia/:dia/lancamentos/:id" → { metodo, regex, nomes } */
function compilar(assinatura) {
  const [metodo, caminho] = assinatura.split(' ');
  const nomes = [];
  const regex = caminho.replace(/:(\w+)/g, (_, nome) => {
    nomes.push(nome);
    return FORMATOS[nome] ?? FORMATOS.id;
  });
  return { metodo, regex: new RegExp(`^${regex}$`), nomes };
}

export function criarRoteador() {
  const rotas = [];

  return {
    /**
     * Registra uma rota. Opções:
     *   livre: true  → quem entrou com o Google mas ainda não foi autorizado também pode chamar
     *   admin: true  → só o dono (SHAPE_ADMINS)
     */
    em(assinatura, fn, opcoes = {}) {
      rotas.push({ ...compilar(assinatura), fn, opcoes });
    },

    /**
     * pedido = { metodo, rota, consulta, corpo, idem }
     * ctx    = { repo, pessoa, admins, servicos, agora }
     * → { status, corpo }
     */
    async despachar(pedido, ctx) {
      try {
        let achou = null;
        let params = {};
        let rotaExiste = false;
        for (const r of rotas) {
          const m = r.regex.exec(pedido.rota);
          if (!m) continue;
          rotaExiste = true;
          if (r.metodo !== pedido.metodo) continue;
          achou = r;
          params = Object.fromEntries(r.nomes.map((nome, i) => [nome, m[i + 1]]));
          break;
        }
        if (!achou) throw new Falha(rotaExiste ? 405 : 404, rotaExiste ? 'método não aceito nesta rota' : 'rota desconhecida');
        if (!ctx.pessoa) throw new Falha(401, 'Entre com o Google pra usar o Shape.', { erro: 'entrar' });

        const admin = ehAdmin(ctx.pessoa, ctx.admins);
        const acesso = admin ? 'autorizado' : ctx.pessoa.acesso;
        if (achou.opcoes.admin && !admin) throw new Falha(403, 'Só o dono vê isso.');
        if (!achou.opcoes.livre && acesso !== 'autorizado') throw new Falha(403, 'Seu acesso ainda não foi liberado.', { erro: 'sem-acesso', acesso });

        const resultado = await achou.fn({
          params,
          corpo: pedido.corpo ?? {},
          consulta: pedido.consulta ?? {},
          idem: pedido.idem ?? null,
          pessoa: ctx.pessoa,
          admin,
          acesso,
          repo: ctx.repo,
          servicos: ctx.servicos ?? {},
          agora: ctx.agora ?? (() => new Date()),
        });
        return { status: 200, corpo: resultado ?? { ok: true } };
      } catch (erro) {
        if (erro instanceof Falha) return { status: erro.status, corpo: { erro: erro.extra.erro ?? 'falha', mensagem: erro.message, ...erro.extra } };
        throw erro;
      }
    },
  };
}

export function ehAdmin(pessoa, admins) {
  return !!pessoa && !!admins && admins.has(String(pessoa.email).toLowerCase());
}

/** "a@x.com, B@x.com" → Set em minúsculas. */
export function lerAdmins(texto) {
  return new Set(String(texto ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean));
}

// Repositório em memória. Mesma interface do repo-pg.js, sem banco:
//   - modo demonstração (roda dentro do navegador);
//   - testes;
//   - servidor local (npm run dev), que grava o estado num arquivo via `aoMudar`.
//
// Tudo que o app guarda de uma pessoa é um "doc" JSON com tipo e chave
// (ex.: tipo "dia", chave "2026-12-13"). Só pessoas e chaves de integração têm
// formato próprio.

const copia = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const minusculo = (email) => String(email ?? '').trim().toLowerCase();

export function criarRepoMemoria({ inicial = null, aoMudar = null, agora = () => new Date() } = {}) {
  const e = inicial ?? { seq: 1, pessoas: [], docs: {}, chaves: [] };
  e.seq ??= 1;
  e.pessoas ??= [];
  e.docs ??= {};
  e.chaves ??= [];

  const mudou = () => aoMudar?.(e);
  const k = (pessoaId, tipo, chave) => `${pessoaId}|${tipo}|${chave}`;
  const iso = () => agora().toISOString();

  return {
    /** Estado cru (pro servidor local gravar em arquivo e pros testes olharem). */
    estado: e,

    async pronto() {},

    /**
     * Acha (ou cria) a pessoa do token do login. Procura pelo `sub`; se não
     * achar, liga pelo e-mail: é assim que um e-mail autorizado de antemão pelo
     * admin encontra o dono no primeiro login.
     */
    async pessoaDoToken(t) {
      const email = minusculo(t.email);
      let p = e.pessoas.find((x) => x.sub === t.sub) ?? e.pessoas.find((x) => x.email === email);
      if (!p) {
        p = { id: e.seq++, sub: t.sub, email, nome: t.nome ?? null, foto: t.foto ?? null, acesso: 'pendente', acessoEm: null, acessoPor: null, criadoEm: iso(), primeiroLogin: iso(), ultimoAcesso: iso() };
        e.pessoas.push(p);
      } else {
        Object.assign(p, { sub: t.sub, email, nome: t.nome ?? p.nome, foto: t.foto ?? p.foto, primeiroLogin: p.primeiroLogin ?? iso(), ultimoAcesso: iso() });
      }
      mudou();
      return copia(p);
    },

    async pessoas() {
      return copia([...e.pessoas].sort((a, b) => String(b.ultimoAcesso ?? '').localeCompare(String(a.ultimoAcesso ?? ''))));
    },

    /** O admin libera, nega ou tira o acesso de um e-mail (mesmo que a pessoa ainda não tenha entrado). */
    async definirAcesso(email, acesso, por) {
      const alvo = minusculo(email);
      let p = e.pessoas.find((x) => x.email === alvo);
      if (!p) {
        p = { id: e.seq++, sub: null, email: alvo, nome: null, foto: null, acesso: 'pendente', acessoEm: null, acessoPor: null, criadoEm: iso(), primeiroLogin: null, ultimoAcesso: null };
        e.pessoas.push(p);
      }
      Object.assign(p, { acesso, acessoEm: iso(), acessoPor: minusculo(por) });
      mudou();
      return copia(p);
    },

    async ler(pessoaId, tipo, chave = '') {
      return copia(e.docs[k(pessoaId, tipo, chave)]?.doc ?? null);
    },

    /**
     * Lê, altera e grava de uma vez só. `fn` recebe o doc atual (ou null) e
     * devolve o novo; `null` apaga e `undefined` deixa como está.
     */
    async alterar(pessoaId, tipo, chave, fn) {
      const id = k(pessoaId, tipo, chave);
      const atual = copia(e.docs[id]?.doc ?? null);
      const novo = fn(atual);
      if (novo === undefined) return atual;
      if (novo === null) delete e.docs[id];
      else e.docs[id] = { pessoaId, tipo, chave, doc: copia(novo), atualizadoEm: iso() };
      mudou();
      return copia(novo);
    },

    /** Docs de um tipo, em ordem de chave. `de`/`ate` filtram a chave (inclusive); `limite` pega os últimos. */
    async listar(pessoaId, tipo, { de = null, ate = null, limite = null } = {}) {
      let itens = Object.values(e.docs)
        .filter((d) => d.pessoaId === pessoaId && d.tipo === tipo && (de == null || d.chave >= de) && (ate == null || d.chave <= ate))
        .sort((a, b) => (a.chave < b.chave ? -1 : a.chave > b.chave ? 1 : 0));
      if (limite != null) itens = itens.slice(-limite);
      return itens.map((d) => ({ chave: d.chave, doc: copia(d.doc) }));
    },

    // ---- chaves de integração (o bandejão manda refeições com uma delas) ----

    async criarChave(pessoaId, tipo, hash, rotulo = null) {
      const c = { id: e.seq++, pessoaId, tipo, hash, rotulo, criadoEm: iso(), usadoEm: null };
      e.chaves.push(c);
      mudou();
      return { id: c.id, tipo, rotulo, criadoEm: c.criadoEm, usadoEm: null };
    },

    async pessoaDaChave(hash) {
      const c = e.chaves.find((x) => x.hash === hash);
      if (!c) return null;
      c.usadoEm = iso();
      mudou();
      const p = e.pessoas.find((x) => x.id === c.pessoaId);
      return p ? { pessoa: copia(p), chave: { id: c.id, tipo: c.tipo } } : null;
    },

    async chaves(pessoaId) {
      return e.chaves.filter((c) => c.pessoaId === pessoaId).map(({ hash, pessoaId: _, ...resto }) => copia(resto));
    },

    async apagarChave(pessoaId, id) {
      const antes = e.chaves.length;
      e.chaves = e.chaves.filter((c) => !(c.pessoaId === pessoaId && c.id === Number(id)));
      mudou();
      return e.chaves.length < antes;
    },
  };
}

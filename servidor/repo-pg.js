// Repositório em Postgres (Neon, na versão publicada). Mesma interface do
// repo-memoria.js. Recebe uma "conexão" pequena, pra rodar igual sobre o `pg`
// (produção) e sobre o PGlite (testes, sem servidor de banco):
//
//   conexao = { consulta(sql, params) → { rows }, executar(sqlVarios), transacao(fn) }
//
// `transacao(fn)` chama fn({ consulta }) dentro de BEGIN/COMMIT.

const MIGRACAO = `
CREATE TABLE IF NOT EXISTS pessoas (
  id SERIAL PRIMARY KEY,
  sub TEXT UNIQUE,
  email TEXT UNIQUE NOT NULL,
  nome TEXT,
  foto TEXT,
  acesso TEXT NOT NULL DEFAULT 'pendente',
  acesso_em TIMESTAMPTZ,
  acesso_por TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  primeiro_login TIMESTAMPTZ,
  ultimo_acesso TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS docs (
  pessoa_id INTEGER NOT NULL REFERENCES pessoas(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,
  chave TEXT COLLATE "C" NOT NULL,
  doc JSONB NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (pessoa_id, tipo, chave)
);
CREATE TABLE IF NOT EXISTS chaves (
  id SERIAL PRIMARY KEY,
  pessoa_id INTEGER NOT NULL REFERENCES pessoas(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,
  hash TEXT UNIQUE NOT NULL,
  rotulo TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  usado_em TIMESTAMPTZ
);
`;

const minusculo = (email) => String(email ?? '').trim().toLowerCase();
const iso = (d) => (d == null ? null : d instanceof Date ? d.toISOString() : String(d));

const pessoa = (r) =>
  r && {
    id: r.id,
    sub: r.sub,
    email: r.email,
    nome: r.nome,
    foto: r.foto,
    acesso: r.acesso,
    acessoEm: iso(r.acesso_em),
    acessoPor: r.acesso_por,
    criadoEm: iso(r.criado_em),
    primeiroLogin: iso(r.primeiro_login),
    ultimoAcesso: iso(r.ultimo_acesso),
  };

export function criarRepoPg(conexao) {
  let migrado = null;
  const pronto = () =>
    (migrado ??= conexao.executar(MIGRACAO).catch((erro) => {
      migrado = null;
      throw erro;
    }));
  const q = async (sql, params = []) => {
    await pronto();
    return conexao.consulta(sql, params);
  };

  return {
    pronto,

    async pessoaDoToken(t) {
      const email = minusculo(t.email);
      const porSub = (await q('SELECT * FROM pessoas WHERE sub = $1', [t.sub])).rows[0];
      if (porSub) {
        // grava só o que mudou; o "último acesso" anda no máximo a cada 10 min (poupa escrita)
        const velho = !porSub.ultimo_acesso || Date.now() - new Date(porSub.ultimo_acesso).getTime() > 600_000;
        if (velho || porSub.email !== email || porSub.nome !== (t.nome ?? null) || porSub.foto !== (t.foto ?? null)) {
          const r = await q('UPDATE pessoas SET email = $2, nome = $3, foto = $4, ultimo_acesso = now() WHERE id = $1 RETURNING *', [porSub.id, email, t.nome ?? null, t.foto ?? null]);
          return pessoa(r.rows[0]);
        }
        return pessoa(porSub);
      }
      const r = await q(
        `INSERT INTO pessoas (sub, email, nome, foto, primeiro_login, ultimo_acesso) VALUES ($1, $2, $3, $4, now(), now())
         ON CONFLICT (email) DO UPDATE SET sub = EXCLUDED.sub, nome = EXCLUDED.nome, foto = EXCLUDED.foto,
           primeiro_login = COALESCE(pessoas.primeiro_login, now()), ultimo_acesso = now()
         RETURNING *`,
        [t.sub, email, t.nome ?? null, t.foto ?? null],
      );
      return pessoa(r.rows[0]);
    },

    async pessoas() {
      return (await q('SELECT * FROM pessoas ORDER BY ultimo_acesso DESC NULLS LAST, id')).rows.map(pessoa);
    },

    async definirAcesso(email, acesso, por) {
      const r = await q(
        `INSERT INTO pessoas (email, acesso, acesso_em, acesso_por) VALUES ($1, $2, now(), $3)
         ON CONFLICT (email) DO UPDATE SET acesso = EXCLUDED.acesso, acesso_em = now(), acesso_por = EXCLUDED.acesso_por
         RETURNING *`,
        [minusculo(email), acesso, minusculo(por)],
      );
      return pessoa(r.rows[0]);
    },

    async ler(pessoaId, tipo, chave = '') {
      return (await q('SELECT doc FROM docs WHERE pessoa_id = $1 AND tipo = $2 AND chave = $3', [pessoaId, tipo, chave])).rows[0]?.doc ?? null;
    },

    async alterar(pessoaId, tipo, chave, fn) {
      await pronto();
      return conexao.transacao(async (c) => {
        // trava por (pessoa, tipo, chave): duas escritas no mesmo doc entram em fila
        // (o app no celular e o bandejão mandando a refeição ao mesmo tempo, por exemplo)
        await c.consulta('SELECT pg_advisory_xact_lock(hashtext($1))', [`${pessoaId}|${tipo}|${chave}`]);
        const atual = (await c.consulta('SELECT doc FROM docs WHERE pessoa_id = $1 AND tipo = $2 AND chave = $3', [pessoaId, tipo, chave])).rows[0]?.doc ?? null;
        const novo = fn(atual);
        if (novo === undefined) return atual;
        if (novo === null) {
          await c.consulta('DELETE FROM docs WHERE pessoa_id = $1 AND tipo = $2 AND chave = $3', [pessoaId, tipo, chave]);
          return null;
        }
        await c.consulta(
          `INSERT INTO docs (pessoa_id, tipo, chave, doc) VALUES ($1, $2, $3, $4::jsonb)
           ON CONFLICT (pessoa_id, tipo, chave) DO UPDATE SET doc = EXCLUDED.doc, atualizado_em = now()`,
          [pessoaId, tipo, chave, JSON.stringify(novo)],
        );
        return novo;
      });
    },

    async listar(pessoaId, tipo, { de = null, ate = null, limite = null } = {}) {
      const r = await q(
        `SELECT chave, doc FROM (
           SELECT chave, doc FROM docs
           WHERE pessoa_id = $1 AND tipo = $2 AND ($3::text IS NULL OR chave >= $3) AND ($4::text IS NULL OR chave <= $4)
           ORDER BY chave DESC LIMIT $5
         ) ultimos ORDER BY chave`,
        [pessoaId, tipo, de, ate, limite ?? 100000],
      );
      return r.rows.map((x) => ({ chave: x.chave, doc: x.doc }));
    },

    async criarChave(pessoaId, tipo, hash, rotulo = null) {
      const r = (await q('INSERT INTO chaves (pessoa_id, tipo, hash, rotulo) VALUES ($1, $2, $3, $4) RETURNING id, tipo, rotulo, criado_em', [pessoaId, tipo, hash, rotulo])).rows[0];
      return { id: r.id, tipo: r.tipo, rotulo: r.rotulo, criadoEm: iso(r.criado_em), usadoEm: null };
    },

    async pessoaDaChave(hash) {
      const c = (await q('UPDATE chaves SET usado_em = now() WHERE hash = $1 RETURNING id, tipo, pessoa_id', [hash])).rows[0];
      if (!c) return null;
      const p = (await q('SELECT * FROM pessoas WHERE id = $1', [c.pessoa_id])).rows[0];
      return p ? { pessoa: pessoa(p), chave: { id: c.id, tipo: c.tipo } } : null;
    },

    async chaves(pessoaId) {
      return (await q('SELECT id, tipo, rotulo, criado_em, usado_em FROM chaves WHERE pessoa_id = $1 ORDER BY id', [pessoaId])).rows.map((r) => ({
        id: r.id,
        tipo: r.tipo,
        rotulo: r.rotulo,
        criadoEm: iso(r.criado_em),
        usadoEm: iso(r.usado_em),
      }));
    },

    async apagarChave(pessoaId, id) {
      return (await q('DELETE FROM chaves WHERE pessoa_id = $1 AND id = $2 RETURNING id', [pessoaId, Number(id)])).rows.length > 0;
    },
  };
}

/** Conexão de produção, sobre um Pool do `pg`. */
// conexão que cai no meio de um pedido: o erro já chega pela query; o 'error' solto não pode derrubar o processo
const calar = () => {};

export function conexaoPg(pool) {
  return {
    consulta: (sql, params) => pool.query(sql, params),
    async executar(sql) {
      const c = await pool.connect();
      c.on('error', calar);
      try {
        // uma função fria por vez cria as tabelas (várias sobem juntas depois de um deploy).
        // Trava de transação, e não de sessão: funciona também atrás do pooler do Neon.
        await c.query('BEGIN');
        await c.query(`SET LOCAL lock_timeout = '15s'`);
        await c.query('SELECT pg_advisory_xact_lock(4343)');
        await c.query(sql);
        await c.query('COMMIT');
      } catch (erro) {
        await c.query('ROLLBACK').catch(() => {});
        throw erro;
      } finally {
        c.off('error', calar);
        c.release();
      }
    },
    async transacao(fn) {
      const c = await pool.connect();
      c.on('error', calar);
      try {
        await c.query('BEGIN');
        const r = await fn({ consulta: (sql, params) => c.query(sql, params) });
        await c.query('COMMIT');
        return r;
      } catch (erro) {
        await c.query('ROLLBACK').catch(() => {});
        throw erro;
      } finally {
        c.off('error', calar);
        c.release();
      }
    },
  };
}

/** Conexão dos testes, sobre uma instância do PGlite (Postgres em WASM, em memória). */
export function conexaoPglite(db) {
  return {
    consulta: (sql, params) => db.query(sql, params),
    executar: (sql) => db.exec(sql),
    transacao: (fn) => db.transaction((tx) => fn({ consulta: (sql, params) => tx.query(sql, params) })),
  };
}

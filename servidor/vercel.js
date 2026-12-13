// Função da Vercel: toda a /api da versão publicada, sobre o Postgres do Neon.
import pg from 'pg';
import { ADMINS_PADRAO, criarApp } from './app.js';
import { sha256Hex } from './cripto.js';
import { criarTratador } from './http.js';
import { conexaoPg, criarRepoPg } from './repo-pg.js';
import { lerAdmins } from './roteador.js';
import { criarServicos } from './servicos.js';

let tratar = null;

/**
 * Deixa uma tarefa terminar depois de a resposta já ter saído (a Vercel mantém a função
 * viva até lá). É o que faz o envio pra Ofensiva não atrasar cada toque no app.
 * Devolve false se a plataforma não oferecer isso: aí quem chamou espera a tarefa.
 */
function adiar(tarefa) {
  const contexto = globalThis[Symbol.for('@vercel/request-context')]?.get?.();
  if (typeof contexto?.waitUntil !== 'function') return false;
  contexto.waitUntil(tarefa);
  return true;
}

function montar() {
  const url = process.env.DATABASE_URL;
  if (!url) throw Object.assign(new Error('DATABASE_URL não configurada'), { status: 503 });
  const pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.SHAPE_PG_CONEXOES) || 3, // cada função da Vercel tem o próprio pool
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: /sslmode=disable/.test(url) ? false : { rejectUnauthorized: true },
  });
  // o Neon fecha conexões paradas (a função congelada não vê o tempo passar): sem
  // este ouvinte, o 'error' da conexão ociosa derruba o processo inteiro
  pool.on('error', (erro) => console.error('[shape] pg', erro.message));
  const app = criarApp({
    repo: criarRepoPg(conexaoPg(pool)),
    admins: lerAdmins(process.env.SHAPE_ADMINS || ADMINS_PADRAO),
    servicos: { ...criarServicos(process.env), adiar },
  });
  return criarTratador({ app, hashDaChave: sha256Hex });
}

export default function handler(req, res) {
  try {
    tratar ??= montar();
  } catch (erro) {
    res.statusCode = erro.status ?? 500;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ erro: 'configuracao', mensagem: erro.message }));
  }
  return tratar(req, res);
}

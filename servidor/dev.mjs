// Servidor local (npm run dev): o site reconstruído a cada mudança + a /api
// em cima do repositório em memória, gravado em dados-locais/estado.json.
// Não tem login: você entra como SHAPE_DEV_EMAIL (padrão voce@local), que é
// o dono aqui. Nada do que está neste arquivo vai pra versão publicada.
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { construir, RAIZ } from '../scripts/build.mjs';
import { criarApp } from './app.js';
import { sha256Hex } from './cripto.js';
import { criarTratador } from './http.js';
import { criarRepoMemoria } from './repo-memoria.js';
import { lerAdmins } from './roteador.js';
import { criarServicos } from './servicos.js';

const PORTA = Number(process.env.PORTA) || 4343;
const EMAIL = (process.env.SHAPE_DEV_EMAIL || 'voce@local').toLowerCase();
const PASTA = process.env.SHAPE_DADOS || join(RAIZ, 'dados-locais');
const ARQUIVO = join(PASTA, 'estado.json');
const SITE = join(RAIZ, 'dist');

mkdirSync(PASTA, { recursive: true });
const inicial = existsSync(ARQUIVO) ? JSON.parse(readFileSync(ARQUIVO, 'utf8')) : null;

// grava no máximo uma vez a cada 300 ms, sempre por arquivo temporário + troca
let espera = null;
function gravar(estado) {
  clearTimeout(espera);
  espera = setTimeout(() => {
    writeFileSync(`${ARQUIVO}.tmp`, JSON.stringify(estado));
    renameSync(`${ARQUIVO}.tmp`, ARQUIVO);
  }, 300);
}

const app = criarApp({
  repo: criarRepoMemoria({ inicial, aoMudar: gravar }),
  admins: lerAdmins(EMAIL),
  servicos: criarServicos(process.env),
});
const api = criarTratador({ app, hashDaChave: sha256Hex, devEmail: EMAIL });

await construir({ saida: SITE, modo: 'local', minificar: false, vigiar: true });

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function estatico(req, res) {
  const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let arquivo = normalize(join(SITE, caminho));
  if (!arquivo.startsWith(SITE)) arquivo = join(SITE, 'index.html');
  if (!existsSync(arquivo) || statSync(arquivo).isDirectory()) arquivo = join(SITE, 'index.html');
  res.statusCode = 200;
  res.setHeader('content-type', TIPOS[extname(arquivo)] ?? 'application/octet-stream');
  res.setHeader('cache-control', 'no-store');
  createReadStream(arquivo).pipe(res);
}

createServer((req, res) => (req.url.startsWith('/api') ? api(req, res) : estatico(req, res))).listen(PORTA, '127.0.0.1', () => {
  console.log(`Shape local: http://localhost:${PORTA}  (você é ${EMAIL}; dados em ${ARQUIVO})`);
});

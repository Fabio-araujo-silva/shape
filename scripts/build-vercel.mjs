// Monta .vercel/output (Build Output API v3):
//   - o site estático, em modo "nuvem" (com o login da vitrine);
//   - a /api inteira numa função Node (servidor/vercel.js), empacotada com esbuild.
// A Vercel roda isto a cada push na main (vercel.json → npm run build:vercel).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { construir, RAIZ } from './build.mjs';

const saida = join(RAIZ, '.vercel', 'output');
const funcao = join(saida, 'functions', 'api.func');
rmSync(saida, { recursive: true, force: true });
mkdirSync(funcao, { recursive: true });

// 1. o site
await construir({ saida: join(saida, 'static'), modo: 'nuvem', minificar: true });

// 2. a API numa função (em São Paulo, ao lado do banco)
await build({
  absWorkingDir: RAIZ,
  entryPoints: [join(RAIZ, 'servidor', 'vercel.js')],
  outfile: join(funcao, 'index.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['pg-native'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
writeFileSync(
  join(funcao, '.vc-config.json'),
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 60, regions: ['gru1'] }, null, 2),
);

// 3. rotas e cabeçalhos
const SEGURANCA = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(self), microphone=(self), geolocation=()',
};
writeFileSync(
  join(saida, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/(.*)$', headers: SEGURANCA, continue: true },
        // arquivos com hash no nome nunca mudam: o navegador pode guardar pra sempre
        { src: '^/assets/(.*)$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
        { src: '^/sw\\.js$', headers: { 'cache-control': 'no-cache' }, continue: true },
        { src: '^/api(/.*)?$', dest: '/api' },
        { handle: 'filesystem' },
        { src: '^/(.*)$', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);
console.log('pronto:', saida);

// Monta o site (HTML + JS + CSS) numa pasta.
//
//   node scripts/build.mjs                 → dist/ em modo "nuvem" (com login), minificado
//   import { construir } from './build.mjs' → usado pelo servidor local e pelo build da Vercel
//
// O JS sai em módulos ES com divisão de código: o corpo em 3D (three.js) e o
// modo demonstração só são baixados quando alguém abre essas partes.
//
// A versão minificada ganha um service worker (sw.js, a partir do molde
// web/sw.js) com a lista exata dos arquivos daquela construção: é o que faz o
// app abrir na hora e sem internet depois da primeira visita.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(RAIZ, 'web');
// defer: roda antes do app (os dois esperam a página ser lida, na ordem), mas sem segurar a primeira pintura
const LOGIN = '<script defer src="https://fabio-araujo.vercel.app/login.js"></script>';

function opcoes({ saida, minificar }) {
  return {
    absWorkingDir: RAIZ,
    entryPoints: { app: join(WEB, 'src', 'main.js'), estilo: join(WEB, 'estilo.css') },
    outdir: join(saida, 'assets'),
    bundle: true,
    splitting: true,
    format: 'esm',
    target: ['es2022', 'chrome109', 'safari16', 'firefox115'],
    minify: minificar,
    sourcemap: minificar ? false : 'linked',
    entryNames: minificar ? '[name]-[hash]' : '[name]',
    chunkNames: minificar ? 'p-[hash]' : 'p-[name]-[hash]',
    assetNames: '[name]-[hash]',
    metafile: true,
    legalComments: 'none',
    logLevel: 'warning',
    define: { 'process.env.NODE_ENV': minificar ? '"production"' : '"development"' },
  };
}

/** Escreve o index.html apontando pros arquivos que o esbuild acabou de gerar. */
function escreverIndice({ saida, modo, metafile }) {
  const saidas = Object.entries(metafile.outputs);
  const achar = (entrada) => {
    const [arquivo] = saidas.find(([, s]) => s.entryPoint && resolve(RAIZ, s.entryPoint) === entrada) ?? [];
    if (!arquivo) throw new Error(`build sem saída pra ${entrada}`);
    return '/' + relative(saida, resolve(RAIZ, arquivo)).replace(/\\/g, '/');
  };
  const js = achar(join(WEB, 'src', 'main.js'));
  const css = achar(join(WEB, 'estilo.css'));
  const indice = readFileSync(join(WEB, 'index.html'), 'utf8')
    .replace('%MODO%', modo)
    .replace('%LOGIN%', modo === 'nuvem' ? LOGIN : '')
    .replace('%CSS%', css)
    .replace('%JS%', js);
  writeFileSync(join(saida, 'index.html'), indice);
  return { js, css };
}

function copiarPublico(saida) {
  const publico = join(WEB, 'publico');
  if (existsSync(publico)) cpSync(publico, saida, { recursive: true });
}

/** Os arquivos de uma pasta (com as subpastas), como caminhos do site: ['/icone.svg', …]. */
function listarSite(pasta, prefixo = '') {
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listarSite(join(pasta, e.name), `${prefixo}/${e.name}`) : [`${prefixo}/${e.name}`]));
}

/**
 * Escreve o sw.js daquela construção: a lista de tudo que a casca do app usa
 * e uma versão que muda quando qualquer um desses arquivos muda.
 */
function escreverServiceWorker({ saida, metafile }) {
  const gerados = Object.keys(metafile.outputs)
    .filter((arquivo) => !arquivo.endsWith('.map'))
    .map((arquivo) => '/' + relative(saida, resolve(RAIZ, arquivo)).replace(/\\/g, '/'));
  const arquivos = ['/', ...new Set([...gerados, ...listarSite(join(WEB, 'publico'))])].sort();
  const molde = readFileSync(join(WEB, 'sw.js'), 'utf8');
  const digest = createHash('sha256').update(molde);
  for (const caminho of arquivos) digest.update(caminho).update(readFileSync(join(saida, caminho === '/' ? 'index.html' : caminho)));
  const versao = digest.digest('hex').slice(0, 12);
  const MARCAS = ["'__VERSAO__'", '[/* __ARQUIVOS__ */]'];
  for (const marca of MARCAS) if (molde.split(marca).length !== 2) throw new Error(`web/sw.js: a marca ${marca} precisa aparecer uma vez`);
  writeFileSync(join(saida, 'sw.js'), molde.replace(MARCAS[0], () => JSON.stringify(versao)).replace(MARCAS[1], () => JSON.stringify(arquivos)));
  return { versao, arquivos };
}

/**
 * construir({ saida, modo: 'nuvem' | 'local', minificar, vigiar })
 * Com `vigiar`, reconstrói a cada mudança e devolve { parar }.
 */
export async function construir({ saida = join(RAIZ, 'dist'), modo = 'nuvem', minificar = true, vigiar = false, aoConstruir = null } = {}) {
  rmSync(saida, { recursive: true, force: true });
  mkdirSync(saida, { recursive: true });
  copiarPublico(saida);
  const base = opcoes({ saida, minificar });

  if (!vigiar) {
    const r = await esbuild.build(base);
    const indice = escreverIndice({ saida, modo, metafile: r.metafile });
    // só a versão minificada tem hash no nome dos arquivos; sem hash, guardar a casca serviria código velho
    const sw = minificar ? escreverServiceWorker({ saida, metafile: r.metafile }) : null;
    return { ...indice, sw, metafile: r.metafile };
  }

  const contexto = await esbuild.context({
    ...base,
    plugins: [
      {
        name: 'indice',
        setup(b) {
          b.onEnd((r) => {
            if (r.errors.length) return;
            copiarPublico(saida);
            escreverIndice({ saida, modo, metafile: r.metafile });
            aoConstruir?.();
          });
        },
      },
    ],
  });
  await contexto.rebuild();
  await contexto.watch();
  return { parar: () => contexto.dispose() };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const r = await construir({ modo: process.argv.includes('--local') ? 'local' : 'nuvem' });
  const kb = (b) => `${(b / 1024).toFixed(1)} kB`;
  for (const [arquivo, s] of Object.entries(r.metafile.outputs)) console.log(kb(s.bytes).padStart(10), arquivo);
  if (r.sw) console.log(`service worker: versão ${r.sw.versao}, ${r.sw.arquivos.length} arquivos`);
}

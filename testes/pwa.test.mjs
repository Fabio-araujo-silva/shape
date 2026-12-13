// O app instalável: o service worker que o build gera, o aviso de versão nova,
// o manifesto com os ícones e o jeito de instalar em cada celular.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import vm from 'node:vm';
import { construir, RAIZ } from '../scripts/build.mjs';
import { ehIos, jeitoDeInstalar, rodandoComoApp } from '../web/src/instalar.js';
import { ligarServiceWorker } from '../web/src/versao.js';

let pasta;
let build;
before(async () => {
  pasta = mkdtempSync(join(tmpdir(), 'shape-pwa-'));
  build = await construir({ saida: pasta, modo: 'nuvem', minificar: true });
});
after(() => rmSync(pasta, { recursive: true, force: true }));

test('build: o service worker lista a casca inteira daquela construção, e só ela', () => {
  const sw = readFileSync(join(pasta, 'sw.js'), 'utf8');
  assert.ok(!sw.includes('__VERSAO__') && !sw.includes('__ARQUIVOS__'), 'sobrou marca do molde');
  assert.match(build.sw.versao, /^[0-9a-f]{12}$/);
  assert.ok(sw.includes(`const VERSAO = "${build.sw.versao}";`));

  const { arquivos } = build.sw;
  assert.equal(arquivos[0], '/');
  assert.ok(arquivos.includes(build.js) && arquivos.includes(build.css), 'a entrada do app e o estilo estão na lista');
  for (const fixo of ['/manifest.webmanifest', '/icone.svg', '/icone-192.png', '/icone-512.png', '/icone-mascara-512.png', '/apple-touch-icon.png']) assert.ok(arquivos.includes(fixo), fixo);
  // todo pedaço de JS que o build gerou está lá: o corpo em 3D e a demonstração abrem sem internet
  const gerados = Object.keys(build.metafile.outputs).filter((a) => a.endsWith('.js') || a.endsWith('.css'));
  assert.ok(gerados.length > 10);
  assert.equal(arquivos.filter((a) => a.startsWith('/assets/')).length, gerados.length);
  for (const caminho of arquivos) assert.ok(existsSync(join(pasta, caminho === '/' ? 'index.html' : caminho)), `${caminho} não existe no site`);
  assert.ok(!arquivos.includes('/sw.js') && !arquivos.some((a) => a.endsWith('.map')));
});

test('build: a mesma entrada dá a mesma versão; mexer num arquivo muda', async () => {
  const outra = mkdtempSync(join(tmpdir(), 'shape-pwa-'));
  try {
    const igual = await construir({ saida: outra, modo: 'nuvem', minificar: true });
    assert.equal(igual.sw.versao, build.sw.versao);
    // o modo local muda o index.html (sem o login): outra versão, mesmo com o JS igual
    const local = await construir({ saida: outra, modo: 'local', minificar: true });
    assert.notEqual(local.sw.versao, build.sw.versao);
    // sem minificar (servidor local) os nomes não têm hash: nada de service worker
    const dev = await construir({ saida: outra, modo: 'local', minificar: false });
    assert.equal(dev.sw, null);
    assert.ok(!existsSync(join(outra, 'sw.js')));
  } finally {
    rmSync(outra, { recursive: true, force: true });
  }
});

test('página: login da vitrine sem segurar a pintura, manifesto e ícone do iPhone', () => {
  const html = readFileSync(join(pasta, 'index.html'), 'utf8');
  assert.match(html, /<script defer src="https:\/\/fabio-araujo\.vercel\.app\/login\.js"><\/script>/);
  assert.ok(html.indexOf('login.js') < html.indexOf('type="module"'), 'o login vem antes do app');
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest">/);
  assert.match(html, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png">/);
  assert.ok(!/%[A-Z]+%/.test(html), 'sobrou marca do molde');
});

test('manifesto: ícones que existem, um mascarável, e os atalhos de água e comida', () => {
  const m = JSON.parse(readFileSync(join(RAIZ, 'web', 'publico', 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, '/');
  const png = (arquivo) => {
    const b = readFileSync(join(RAIZ, 'web', 'publico', arquivo));
    assert.equal(b.subarray(1, 4).toString(), 'PNG', arquivo);
    return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; // largura e altura moram no cabeçalho IHDR
  };
  for (const i of m.icons.filter((x) => x.type === 'image/png')) assert.equal(png(i.src), i.sizes, i.src);
  assert.ok(m.icons.some((i) => i.sizes === '192x192') && m.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
  assert.equal(m.icons.filter((i) => i.purpose === 'maskable').length, 1);
  assert.equal(png('/apple-touch-icon.png'), '180x180');
  assert.deepEqual(m.shortcuts.map((s) => s.url), ['/?atalho=agua', '/?atalho=comida']);
  for (const s of m.shortcuts) assert.equal(png(s.icons[0].src), s.icons[0].sizes);
});

// ---------- o service worker rodando de mentira ----------

/** Um mundo mínimo pro sw.js: caixas (Cache Storage), rede e os eventos. */
function mundo({ rede = () => new Response('da rede') } = {}) {
  const caixas = new Map(); // nome → Map(caminho → Response)
  const ouvintes = {};
  const pedidos = []; // o que foi buscado na rede
  const caminhoDe = (alvo) => new URL(typeof alvo === 'string' ? alvo : alvo.url, 'https://shape.test').pathname;
  const buscar = async (alvo) => {
    pedidos.push({ caminho: caminhoDe(alvo), cache: typeof alvo === 'string' ? 'default' : alvo.cache });
    return rede(caminhoDe(alvo));
  };
  const estado = { pulou: 0, assumiu: 0 };
  const self = {
    location: { origin: 'https://shape.test' },
    addEventListener: (tipo, fn) => (ouvintes[tipo] = fn),
    skipWaiting: () => estado.pulou++,
    clients: { claim: async () => estado.assumiu++ },
  };
  const caches = {
    open: async (nome) => {
      if (!caixas.has(nome)) caixas.set(nome, new Map());
      const itens = caixas.get(nome);
      return {
        addAll: async (lista) => {
          const respostas = await Promise.all(lista.map(buscar));
          if (respostas.some((r) => !r.ok)) throw new TypeError('falhou um arquivo');
          lista.forEach((p, i) => itens.set(caminhoDe(p), respostas[i]));
        },
        match: async (alvo) => itens.get(caminhoDe(alvo))?.clone(), // a caixa de verdade entrega uma cópia a cada leitura
      };
    },
    keys: async () => [...caixas.keys()],
    delete: async (nome) => caixas.delete(nome),
  };
  const Pedido = class {
    constructor(url, { cache = 'default' } = {}) {
      this.url = new URL(url, 'https://shape.test').href;
      this.cache = cache;
    }
  };
  vm.runInNewContext(readFileSync(join(pasta, 'sw.js'), 'utf8'), { self, caches, fetch: buscar, Request: Pedido, URL, Response });
  const disparar = async (tipo, extra = {}) => {
    let espera = null;
    ouvintes[tipo]({ waitUntil: (p) => (espera = p), ...extra });
    await espera;
  };
  /** Um pedido da página. → a resposta do service worker, ou null se ele deixou passar direto. */
  const pedir = async (caminho, { modo = 'cors', metodo = 'GET', origem = 'https://shape.test' } = {}) => {
    let resposta = null;
    ouvintes.fetch({ request: { url: origem + caminho, method: metodo, mode: modo }, respondWith: (p) => (resposta = p) });
    return resposta;
  };
  return { caixas, pedidos, estado, disparar, pedir };
}

test('service worker: instala a casca inteira; a página e os arquivos saem da caixa, sem rede', async () => {
  const m = mundo({ rede: (caminho) => new Response(`conteúdo de ${caminho}`) });
  await m.disparar('install');
  const caixa = m.caixas.get(`shape-${build.sw.versao}`);
  assert.deepEqual([...caixa.keys()].sort(), build.sw.arquivos);
  // a página e os ícones (sem hash no nome) vêm frescos da rede; o que tem hash pode vir do cache do navegador
  assert.equal(m.pedidos.find((p) => p.caminho === '/').cache, 'reload');
  assert.equal(m.pedidos.find((p) => p.caminho === '/manifest.webmanifest').cache, 'reload');
  assert.equal(m.pedidos.find((p) => p.caminho === build.js).cache, 'default');

  m.pedidos.length = 0;
  // qualquer endereço de página (demonstração, atalho de água) é a mesma casca
  for (const endereco of ['/', '/?demo', '/?atalho=agua']) assert.equal(await (await m.pedir(endereco, { modo: 'navigate' })).text(), 'conteúdo de /');
  assert.equal(await (await m.pedir(build.js)).text(), `conteúdo de ${build.js}`);
  assert.equal(await (await m.pedir('/icone-192.png')).text(), 'conteúdo de /icone-192.png');
  assert.equal(m.pedidos.length, 0, 'nada disso foi à rede');
});

test('service worker: dados, escritas e outros sites passam direto; o que não está na caixa vai à rede', async () => {
  const m = mundo();
  await m.disparar('install');
  m.pedidos.length = 0;
  assert.equal(await m.pedir('/api/eu'), null);
  assert.equal(await m.pedir('/api/dia/2026-12-13'), null);
  assert.equal(await m.pedir('/api'), null);
  assert.equal(await m.pedir('/', { metodo: 'POST' }), null);
  assert.equal(await m.pedir('/login.js', { origem: 'https://fabio-araujo.vercel.app' }), null);
  assert.equal(await m.pedir('/gsi/client', { origem: 'https://accounts.google.com' }), null);
  assert.equal(m.pedidos.length, 0);
  // um arquivo fora da lista (não devia acontecer) ainda funciona, pela rede
  assert.equal(await (await m.pedir('/assets/p-OUTRO.js')).text(), 'da rede');
  // abrir um arquivo direto na barra de endereço não devolve a página do app
  assert.equal(await (await m.pedir('/outro.png', { modo: 'navigate' })).text(), 'da rede');
  assert.deepEqual(m.pedidos.map((p) => p.caminho), ['/assets/p-OUTRO.js', '/outro.png']);
});

test('service worker: um arquivo que falha derruba a instalação inteira (nada de casca pela metade)', async () => {
  const m = mundo({ rede: (caminho) => (caminho === '/icone.svg' ? new Response('', { status: 404 }) : new Response('ok')) });
  await assert.rejects(m.disparar('install'));
});

test('service worker: ao assumir, apaga as caixas das versões antigas e só troca na hora se a página pedir', async () => {
  const m = mundo();
  m.caixas.set('shape-versaovelha01', new Map([['/', new Response('velho')]]));
  m.caixas.set('outra-coisa', new Map());
  await m.disparar('install');
  assert.equal(m.estado.pulou, 0, 'a versão nova espera a vez dela');
  m.disparar('message', { data: 'qualquer coisa' });
  assert.equal(m.estado.pulou, 0);
  m.disparar('message', { data: 'trocar' });
  assert.equal(m.estado.pulou, 1);
  await m.disparar('activate');
  assert.deepEqual([...m.caixas.keys()].sort(), ['outra-coisa', `shape-${build.sw.versao}`]);
  assert.equal(m.estado.assumiu, 1);
});

// ---------- a página: registro e aviso de versão nova ----------

function navegadorDeMentira({ comando = null, esperando = null } = {}) {
  const ouvintes = {};
  const registro = {
    waiting: esperando,
    installing: null,
    atualizacoes: 0,
    ouvintes: {},
    addEventListener: (tipo, fn) => (registro.ouvintes[tipo] = fn),
    update: async () => registro.atualizacoes++,
  };
  const sw = {
    controller: comando,
    registros: [],
    addEventListener: (tipo, fn) => (ouvintes[tipo] = fn),
    register: async (url, opcoes) => {
      sw.registros.push([url, opcoes]);
      return registro;
    },
  };
  const pagina = { visibilityState: 'visible', ouvintes: {}, addEventListener: (tipo, fn) => (pagina.ouvintes[tipo] = fn) };
  const janela = { recargas: 0, location: { reload: () => janela.recargas++ } };
  const avisos = [];
  const ligar = (producao = true) => ligarServiceWorker({ navegador: { serviceWorker: sw }, pagina, janela, producao, avisar: (texto, opcoes) => avisos.push({ texto, ...opcoes }) });
  return { sw, registro, pagina, janela, avisos, ouvintes, ligar };
}

/** Uma versão nova chegando: o navegador baixa, instala e deixa esperando. */
function chegarVersao(n) {
  const novo = { state: 'installing', recados: [], postMessage: (m) => novo.recados.push(m), addEventListener: (_, fn) => (novo.mudou = fn) };
  n.registro.installing = novo;
  n.registro.ouvintes.updatefound();
  novo.state = 'installed';
  novo.mudou();
  return novo;
}

test('versão: fora do site publicado (ou sem suporte) nada é registrado', async () => {
  const n = navegadorDeMentira();
  assert.equal(n.ligar(false), null);
  assert.equal(n.sw.registros.length, 0);
  assert.equal(ligarServiceWorker({ navegador: {}, producao: true }), null);
});

test('versão: na primeira visita instala calado, sem aviso e sem recarregar', async () => {
  const n = navegadorDeMentira();
  await n.ligar();
  assert.deepEqual(n.sw.registros, [['/sw.js', { updateViaCache: 'none' }]]);
  chegarVersao(n); // a primeira instalação também passa por "installed", mas não há versão antiga no comando
  n.ouvintes.controllerchange(); // o service worker assume a página pela primeira vez
  assert.equal(n.avisos.length, 0);
  assert.equal(n.janela.recargas, 0);
});

test('versão: quando sai uma nova, avisa; tocar em Atualizar troca e recarrega uma vez só', async () => {
  const n = navegadorDeMentira({ comando: {} });
  await n.ligar();
  const novo = chegarVersao(n);
  assert.equal(n.avisos.length, 1);
  assert.equal(n.avisos[0].acao.rotulo, 'Atualizar');
  assert.equal(n.janela.recargas, 0, 'ninguém recarrega sem a pessoa pedir');
  n.avisos[0].acao.fn();
  assert.deepEqual(novo.recados, ['trocar']);
  n.ouvintes.controllerchange();
  n.ouvintes.controllerchange();
  assert.equal(n.janela.recargas, 1);
});

test('versão: abrir o app com uma versão já esperando também avisa', async () => {
  const esperando = { recados: [], postMessage: (m) => esperando.recados.push(m) };
  const n = navegadorDeMentira({ comando: {}, esperando });
  await n.ligar();
  assert.equal(n.avisos.length, 1);
  n.avisos[0].acao.fn();
  assert.deepEqual(esperando.recados, ['trocar']);
});

test('versão: ao voltar pro app depois de mais de uma hora, procura atualização (e não a cada volta)', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-13T12:00:00Z') });
  const n = navegadorDeMentira({ comando: {} });
  await n.ligar();
  n.pagina.ouvintes.visibilitychange();
  assert.equal(n.registro.atualizacoes, 0);
  t.mock.timers.tick(61 * 60 * 1000);
  n.pagina.visibilityState = 'hidden';
  n.pagina.ouvintes.visibilitychange();
  assert.equal(n.registro.atualizacoes, 0, 'indo pro fundo não procura');
  n.pagina.visibilityState = 'visible';
  n.pagina.ouvintes.visibilitychange();
  n.pagina.ouvintes.visibilitychange();
  assert.equal(n.registro.atualizacoes, 1);
});

// ---------- instalar ----------

test('instalar: reconhece iPhone e iPad (que se apresenta como Mac com tela de toque)', () => {
  assert.equal(ehIos({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1' }), true);
  assert.equal(ehIos({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 5 }), true);
  assert.equal(ehIos({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 0 }), false);
  assert.equal(ehIos({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36', platform: 'Linux armv81', maxTouchPoints: 5 }), false);
  assert.equal(ehIos(), false);
});

test('instalar: no iPhone mostra o caminho; aberto pelo ícone, não oferece mais; no computador sem convite, nada', () => {
  const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 };
  const noNavegador = { matchMedia: () => ({ matches: false }), navigator: iphone };
  assert.equal(jeitoDeInstalar(noNavegador), 'ios');
  assert.equal(rodandoComoApp(noNavegador), false);
  assert.equal(jeitoDeInstalar({ matchMedia: () => ({ matches: true }), navigator: iphone }), null);
  assert.equal(jeitoDeInstalar({ matchMedia: () => ({ matches: false }), navigator: { ...iphone, standalone: true } }), null);
  assert.equal(jeitoDeInstalar({ matchMedia: () => ({ matches: false }), navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0', platform: 'Win32', maxTouchPoints: 0 } }), null);
});

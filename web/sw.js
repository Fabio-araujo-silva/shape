// Service worker do Shape: guarda a casca do app (a página, o JS, o CSS e os
// ícones) pra ela abrir na hora e também sem internet. Os dados não passam por
// aqui: tudo de /api vai sempre direto pra rede.
//
// Este arquivo é um molde. O build (scripts/build.mjs) troca as duas marcas
// abaixo pela versão e pela lista de arquivos daquela construção. Cada versão
// tem a sua caixa, inteira e coerente: a página guardada só pede arquivos que
// estão na mesma caixa. Uma versão nova fica esperando e só assume quando o
// app fecha ou quando a pessoa toca em "Atualizar" (web/src/versao.js).
const VERSAO = '__VERSAO__';
const ARQUIVOS = [/* __ARQUIVOS__ */];
const CAIXA = `shape-${VERSAO}`;

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    (async () => {
      const caixa = await caches.open(CAIXA);
      // o que tem hash no nome nunca muda e pode vir do cache do navegador; o resto vem fresco da rede
      await caixa.addAll(ARQUIVOS.map((caminho) => new Request(caminho, { cache: caminho.startsWith('/assets/') ? 'default' : 'reload' })));
    })(),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    (async () => {
      for (const nome of await caches.keys()) {
        if (nome.startsWith('shape-') && nome !== CAIXA) await caches.delete(nome);
      }
      await self.clients.claim();
    })(),
  );
});

// a página pede pra versão nova assumir já (botão "Atualizar")
self.addEventListener('message', (evento) => {
  if (evento.data === 'trocar') self.skipWaiting();
});

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  if (pedido.method !== 'GET') return;
  const url = new URL(pedido.url);
  if (url.origin !== self.location.origin) return; // login do Google e da vitrine: direto
  if (/^\/api(\/|$)/.test(url.pathname)) return; // dados: sempre da rede
  // as telas moram no # do endereço, então toda navegação é a mesma página
  const ehPagina = pedido.mode === 'navigate' && !/\.[a-z0-9]+$/i.test(url.pathname);
  evento.respondWith(responder(pedido, ehPagina ? '/' : url.pathname));
});

async function responder(pedido, caminho) {
  const caixa = await caches.open(CAIXA);
  return (await caixa.match(caminho, { ignoreVary: true })) ?? fetch(pedido);
}

// Liga o service worker (a casca do app guardada no aparelho) e avisa quando
// sai versão nova. Só no site publicado: no servidor local os arquivos não têm
// hash no nome, e guardar a casca serviria código velho.
import { avisar as avisarNaTela } from './avisos.js';

const UMA_HORA = 60 * 60 * 1000;

export function ligarServiceWorker({
  navegador = globalThis.navigator,
  pagina = globalThis.document,
  janela = globalThis,
  producao = process.env.NODE_ENV === 'production',
  avisar = avisarNaTela,
} = {}) {
  const sw = navegador?.serviceWorker;
  if (!producao || !sw) return null;

  // já havia uma versão no comando? então o que vier depois é atualização, não a primeira instalação
  const tinhaComando = !!sw.controller;
  let recarregou = false;
  sw.addEventListener('controllerchange', () => {
    // a versão nova assumiu: as abas abertas ainda rodam o código antigo, cujos pedaços já saíram do ar
    if (!tinhaComando || recarregou) return;
    recarregou = true;
    janela.location.reload();
  });

  const oferecer = (novo) =>
    avisar('Saiu uma versão nova do Shape.', {
      tempo: 20000,
      acao: { rotulo: 'Atualizar', fn: () => novo.postMessage('trocar') },
    });

  return sw
    .register('/sw.js', { updateViaCache: 'none' })
    .then((registro) => {
      if (registro.waiting && sw.controller) oferecer(registro.waiting);
      registro.addEventListener('updatefound', () => {
        const novo = registro.installing;
        novo?.addEventListener('statechange', () => {
          if (novo.state === 'installed' && sw.controller) oferecer(novo);
        });
      });
      // o app fica dias aberto no celular: ao voltar pra frente, confere se saiu versão (no máximo uma vez por hora)
      let ultima = Date.now();
      pagina.addEventListener('visibilitychange', () => {
        if (pagina.visibilityState !== 'visible' || Date.now() - ultima < UMA_HORA) return;
        ultima = Date.now();
        registro.update().catch(() => {});
      });
      return registro;
    })
    .catch(() => null); // sem service worker o app funciona igual, só não abre offline
}

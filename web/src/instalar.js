// Instalar o Shape na tela inicial do celular.
//   Android (Chrome, Edge, Samsung): o navegador avisa que dá pra instalar e a
//     gente guarda esse convite pra usar quando a pessoa tocar em "Instalar".
//   iPhone e iPad: não existe convite; instala-se pelo menu Compartilhar, então
//     o app mostra o caminho.

let convite = null; // o evento beforeinstallprompt guardado
const ouvintes = new Set();
const publicar = () => {
  for (const fn of [...ouvintes]) fn();
};

/** Chamado uma vez, na partida: o navegador manda o convite logo depois de carregar a página. */
export function vigiarInstalacao(janela = globalThis) {
  janela.addEventListener?.('beforeinstallprompt', (evento) => {
    evento.preventDefault(); // sem a faixa do navegador: quem oferece é a tela Mais
    convite = evento;
    publicar();
  });
  janela.addEventListener?.('appinstalled', () => {
    convite = null;
    publicar();
  });
}

/** Avisa quando o jeito de instalar muda (o convite chegou, o app foi instalado). → função pra parar */
export function assinarInstalacao(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

/** Já está rodando como app (aberto pelo ícone da tela inicial)? */
export const rodandoComoApp = (janela = globalThis) => janela.matchMedia?.('(display-mode: standalone)').matches === true || janela.navigator?.standalone === true;

/** iPhone, iPod ou iPad (o iPad se apresenta como Mac; o que o entrega é a tela de toque). */
export function ehIos({ userAgent = '', platform = '', maxTouchPoints = 0 } = {}) {
  return /iPhone|iPad|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
}

/** Como dá pra instalar aqui: 'convite' (um toque), 'ios' (pelo Compartilhar) ou null (já instalado, ou não dá). */
export function jeitoDeInstalar(janela = globalThis) {
  if (rodandoComoApp(janela)) return null;
  if (convite) return 'convite';
  return ehIos(janela.navigator ?? {}) ? 'ios' : null;
}

/** Mostra o convite do navegador. → 'aceitou' | 'recusou' | null (não havia convite) */
export async function instalar() {
  if (!convite) return null;
  const evento = convite;
  convite = null; // cada convite só pode ser usado uma vez
  publicar();
  await evento.prompt();
  const { outcome } = await evento.userChoice;
  return outcome === 'accepted' ? 'aceitou' : 'recusou';
}

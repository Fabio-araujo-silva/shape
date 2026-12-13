// Folhas: painéis que sobem de baixo (adicionar comida, marcar treino, editar).
// Cada folha entra no histórico do navegador, então o botão "voltar" do
// celular fecha a folha em vez de sair do app.
import { delegar, html, pintar } from './dom.js';
import { icone } from './icones.js';

const pilha = [];
let ouvindo = false;
// Fechar pelo código desmonta na hora e só depois anda o histórico pra trás
// (o navegador faz isso com atraso). Esses "voltar" nossos não fecham nada.
let voltasNossas = 0;

function aoVoltar() {
  if (voltasNossas > 0) {
    voltasNossas--;
    return;
  }
  const topo = pilha.pop();
  if (topo) topo.desmontar();
}

/**
 * abrirFolha({ titulo, conteudo, cheia, acoes, aoFechar }) → { el, corpo, fechar, repintar }
 *   conteudo  modelo html do miolo
 *   cheia     ocupa a tela inteira (busca de alimentos)
 *   acoes     { nome: fn(elemento, evento) } pros data-acao de dentro
 */
export function abrirFolha({ titulo = '', conteudo = '', cheia = false, acoes = {}, aoFechar = null, classe = '' }) {
  if (!ouvindo) {
    addEventListener('popstate', aoVoltar);
    ouvindo = true;
  }
  const anterior = document.activeElement;
  const fundo = document.createElement('div');
  fundo.className = `folha-fundo${cheia ? ' cheia' : ''}`;
  fundo.innerHTML = `<section class="folha ${classe}" role="dialog" aria-modal="true" tabindex="-1">
    <header class="folha-topo">
      <h2></h2>
      <button class="redondo" data-acao="fechar-folha" aria-label="Fechar">${icone('fechar', 22)}</button>
    </header>
    <div class="folha-corpo"></div>
  </section>`;
  const el = fundo.querySelector('.folha');
  const corpo = fundo.querySelector('.folha-corpo');
  el.querySelector('h2').textContent = titulo;
  pintar(corpo, conteudo);
  document.body.append(fundo);
  document.documentElement.classList.add('com-folha');
  requestAnimationFrame(() => fundo.classList.add('aberta'));
  el.focus({ preventScroll: true });

  let fechada = false;
  const folha = {
    el,
    corpo,
    repintar: (modelo) => pintar(corpo, modelo),
    titulo: (texto) => {
      el.querySelector('h2').textContent = texto;
    },
    /** Fecha agora. Dá pra abrir outra folha logo em seguida sem confusão no histórico. */
    fechar: () => {
      if (fechada) return;
      const i = pilha.indexOf(folha);
      if (i >= 0) pilha.splice(i, 1);
      folha.desmontar();
      voltasNossas++;
      history.back();
    },
    desmontar: () => {
      if (fechada) return;
      fechada = true;
      fundo.classList.remove('aberta');
      setTimeout(() => fundo.remove(), 220);
      if (!pilha.length) document.documentElement.classList.remove('com-folha');
      aoFechar?.();
      anterior?.focus?.({ preventScroll: true });
    },
  };

  delegar(fundo, { 'fechar-folha': () => folha.fechar(), ...acoes });
  fundo.addEventListener('click', (e) => {
    if (e.target === fundo) folha.fechar();
  });
  fundo.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') folha.fechar();
  });

  pilha.push(folha);
  history.pushState({ folha: pilha.length }, '');
  return folha;
}

/** Fecha todas (ao trocar de aba pelo endereço, por exemplo). */
export function fecharFolhas() {
  for (const folha of [...pilha].reverse()) folha.fechar();
}

export const temFolha = () => pilha.length > 0;

/** Uma pergunta de sim ou não numa folha pequena. → Promise<boolean> */
export function confirmar({ titulo, texto = '', sim = 'Confirmar', perigo = false }) {
  return new Promise((resolver) => {
    let resposta = false;
    const folha = abrirFolha({
      titulo,
      // pelo html``: texto comum é escapado na hora de pintar e os botões não existiriam
      conteudo: html`<p class="suave folha-texto"></p><div class="folha-acoes"><button class="botao ${perigo ? 'perigo' : ''} largo" data-acao="sim"></button><button class="botao suave largo" data-acao="fechar-folha">Cancelar</button></div>`,
      acoes: {
        sim: () => {
          resposta = true;
          folha.fechar();
        },
      },
      aoFechar: () => resolver(resposta),
    });
    folha.corpo.querySelector('.folha-texto').textContent = texto;
    folha.corpo.querySelector('[data-acao="sim"]').textContent = sim;
  });
}

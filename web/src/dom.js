// Ajudantes de DOM. O app é feito de modelos em texto: `html` escapa tudo que
// é interpolado, então nome de alimento vindo da internet ou da IA nunca vira
// marcação. Só passa cru o que vier de outro `html` ou de `cru()`.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (texto) => String(texto).replace(/[&<>"']/g, (c) => ESCAPES[c]);

class Marcacao {
  constructor(texto) {
    this.texto = texto;
  }
  toString() {
    return this.texto;
  }
}

/** Marca um texto como HTML de confiança (ícones SVG nossos, por exemplo). */
export const cru = (texto) => new Marcacao(String(texto ?? ''));

function valor(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Marcacao) return v.texto;
  if (Array.isArray(v)) return v.map(valor).join('');
  return esc(v);
}

/**
 * Modelo com escape automático: html`<b>${nome}</b>`
 * Booleano solto some (pra escrever `${tem && html`…`}`); dentro de um
 * atributo vira texto: aria-pressed="${ativo}" sai "true" ou "false".
 */
export function html(partes, ...valores) {
  let saida = partes[0];
  for (let i = 0; i < valores.length; i++) {
    const v = valores[i];
    saida += (typeof v === 'boolean' && /=\s*["']$/.test(partes[i]) ? String(v) : valor(v)) + partes[i + 1];
  }
  return new Marcacao(saida);
}

/** Troca o conteúdo de um elemento por um modelo. */
export function pintar(el, modelo) {
  el.innerHTML = modelo instanceof Marcacao ? modelo.texto : valor(modelo);
  return el;
}

/**
 * Troca a tela inteira: um container novo dentro de #app, pra os ouvintes da
 * tela anterior morrerem junto com ela.
 */
export function trocarTela(modelo, classe = '') {
  const el = document.createElement('div');
  if (classe) el.className = classe;
  pintar(el, modelo);
  document.getElementById('app').replaceChildren(el);
  return el;
}

export const $ = (seletor, raiz = document) => raiz.querySelector(seletor);
export const $$ = (seletor, raiz = document) => [...raiz.querySelectorAll(seletor)];

/**
 * Um ouvinte por container: cliques em qualquer coisa com data-acao="nome"
 * chamam acoes.nome(elemento, evento). Sobrevive a repinturas do conteúdo.
 */
export function delegar(raiz, acoes, tipo = 'click') {
  const ouvinte = (evento) => {
    const alvo = evento.target.closest?.('[data-acao]');
    if (!alvo || !raiz.contains(alvo)) return;
    const fn = acoes[alvo.dataset.acao];
    if (fn) fn(alvo, evento);
  };
  raiz.addEventListener(tipo, ouvinte);
  return () => raiz.removeEventListener(tipo, ouvinte);
}

// ---------- números e datas, em português ----------

const NF = [];
/** O formatador de N casas, criado na primeira vez que alguém pede. */
const nf = (casas) => (NF[casas] ??= new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }));

/** 1234.5 → "1.235" (ou com casas: num(0.0462, 3) → "0,046"). */
export const num = (n, casas = 0) => (Number.isFinite(n) ? nf(casas).format(n) : '–');

/** Gramas de macro: inteiro acima de 10, uma casa abaixo. */
export const gramas = (n) => (Number.isFinite(n) ? (Math.abs(n) >= 10 ? nf(0).format(n) : nf(1).format(n).replace(/,0$/, '')) : '–');

/** 950 → "950 ml"; 2850 → "2,85 L" */
export const litros = (ml) => (ml >= 1000 ? `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(ml / 1000)} L` : `${num(ml)} ml`);

/**
 * Lê número digitado à brasileira: "1.234,5" → 1234.5, "10.000" → 10000 (ponto
 * de milhar, como o app mesmo mostra) e "84.5" → 84.5 (ponto de quem digitou decimal).
 */
export function lerNumero(texto) {
  const t = String(texto ?? '').trim().replace(/\s/g, '');
  if (!t) return null;
  const limpo = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "2026-12-13" → "domingo, 13 dez" */
export function diaPorExtenso(dia) {
  const [a, m, d] = dia.split('-').map(Number);
  const data = new Date(a, m - 1, d);
  return `${DIAS[data.getDay()]}, ${d} ${MESES[m - 1]}`;
}

/** "2026-12-13" → "13/12" */
export const diaCurto = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

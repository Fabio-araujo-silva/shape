// Rampa de cores da ativação muscular: um matiz só, do apagado ao aceso.
//
//   0     → cor base do corpo (grafite-azulado)
//   baixa → barro apagado (o mesmo matiz do coral, escuro e quase sem cor)
//   alta  → coral (e começa a "brilhar")
//
// Quantidade se lê por claro/escuro e por força da cor, nunca por troca de matiz: um
// arco-íris faria "pouco" e "muito" parecerem coisas diferentes, e quem não distingue
// vermelho de verde perderia a ordem. A mistura é feita no espaço OKLab, numa linha reta
// entre duas cores de mesmo matiz. JavaScript puro.

/** Cor base do corpo como aparece iluminada (sRGB 0..1). É a cor da ativação zero. */
export const COR_BASE = hex('#3f4654');

/** O topo da rampa: a mesma cor do token --ativacao do app. */
export const COR_ALTA = hex('#ff7a52');

function hex(s) {
  const n = parseInt(s.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** sRGB (0..1) → linear. */
export const paraLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** linear → sRGB (0..1). */
export const paraSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** sRGB (0..1) → OKLab [L, a, b]. */
export function paraOklab([r, g, b]) {
  const lr = paraLinear(r);
  const lg = paraLinear(g);
  const lb = paraLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** OKLab → RGB linear (0..1, cortado). */
function deOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const corta = (v) => Math.min(1, Math.max(0, v));
  return [corta(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), corta(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), corta(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}

const ALTA_LAB = paraOklab(COR_ALTA);
// o pé da rampa: mesmo matiz (mesma direção a/b), escuro e com um sexto da cor
const BAIXA_LAB = [0.42, ALTA_LAB[1] * 0.17, ALTA_LAB[2] * 0.17];
const suave = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Rampa completa para um valor de ativação.
 * @param {number} v ativação 0..1
 * @returns {{cor: number[], mistura: number, brilho: number}} cor de calor em RGB LINEAR,
 *   quanto ela cobre a cor base (0..1) e quanto brilha por conta própria (0..1)
 */
export function rampa(v) {
  const x = Math.min(1, Math.max(0, Number.isFinite(+v) ? +v : 0));
  const lab = [BAIXA_LAB[0] + (ALTA_LAB[0] - BAIXA_LAB[0]) * x, BAIXA_LAB[1] + (ALTA_LAB[1] - BAIXA_LAB[1]) * x, BAIXA_LAB[2] + (ALTA_LAB[2] - BAIXA_LAB[2]) * x];
  return { cor: deOklab(lab), mistura: suave(0.015, 0.2, x), brilho: suave(0.5, 1, x) };
}

/**
 * Cor CSS de uma ativação, a mesma rampa usada na malha (para desenhar a legenda).
 * @param {number} v ativação 0..1
 * @returns {string} `rgb(r, g, b)`
 */
export function corDaAtivacao(v) {
  const { cor, mistura } = rampa(v);
  const canal = (i) => Math.round(255 * paraSrgb(paraLinear(COR_BASE[i]) * (1 - mistura) + cor[i] * mistura));
  return `rgb(${canal(0)}, ${canal(1)}, ${canal(2)})`;
}

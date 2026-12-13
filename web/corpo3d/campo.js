// Campo implícito do corpo.
//
// O corpo é descrito por primitivas arredondadas. Cada primitiva i contribui com
// exp(−s_i(p)), em que s_i é um "expoente" que vale 0 na superfície da primitiva, é negativo
// por dentro e cresce para fora. O campo é a soma delas (união suave exponencial):
//
//     E(p) = Σ exp(−s_i(p))         F(p) = −ln E(p)
//
// A pele do corpo é a superfície F = 0 (E = 1); dentro F < 0. Há dois tipos de primitiva:
//
//   • cone redondo (cápsula com um raio em cada ponta): s = k · distância exata. Emenda de
//     dureza k (1/m) em toda a volta. Serve para ossos, pescoço, dedos.
//   • elipsoide "bolha" (gaussiana de Blinn): s = κ · (q − 1), com q = (x/rx)² + (y/ry)² + (z/rz)²
//     nos eixos da peça. A superfície é o elipsoide exato, mas a emenda é dura no eixo fino e
//     macia nas pontas — um músculo em fuso afina devagar, uma lâmina sobre o tronco some sem
//     deixar degrau. κ = k · r_ref / 2 dá dureza k (1/m) no eixo de raio r_ref.
//   • tubo de seção variável: corre de A a B e, em cada altura, a seção é uma elipse de quatro
//     raios (fora, dentro, frente, trás) dados por estações ao longo do caminho. É ele que
//     desenha a silhueta do tronco e dos membros; a conta é a da bolha, com q medido na seção.
//
// Quanto maior o k, mais seca a emenda entre duas primitivas; k baixo arredonda tudo (é assim
// que a gordura alisa o corpo). Além de s = CORTE a primitiva não contribui (a contribuição
// cai a zero de forma contínua), e esse alcance é uma caixa exata: cada primitiva é
// "carimbada" só nos nós da grade dentro da caixa de influência dela.
//
// Este arquivo é JavaScript puro (sem three, sem DOM): roda igual no navegador e no Node.

/** Papéis de uma primitiva na hora de pintar os músculos. */
export const MUSCULO = 0; // pertence a um grupo muscular e disputa a cor do ponto
export const PELE = 1; // não é músculo (cabeça, mão, joelho…) mas disputa a cor: fica neutra
export const ESTRUTURA = 2; // volume que fica por baixo dos músculos; não disputa a cor

export const ELIPSOIDE = 0;
export const CONE = 1;
export const TUBO = 2;

/** Além de s = CORTE a primitiva não contribui mais (a contribuição cai a zero, contínua). */
export const CORTE = 5;
const EPS = Math.exp(-CORTE);
/**
 * Teto do relevo: as peças marcadas com `relevo` (músculos deitados sobre um volume) somam à
 * parte e entram no campo saturadas — nunca valem mais que o teto vezes o campo dos volumes
 * naquele ponto. Assim um músculo só consegue estufar a pele até ln(1 + teto)/k (uns 8 mm) e a
 * ponta de uma lâmina que escape da superfície não vira uma aba solta no ar.
 * Este é o teto padrão; uma lista de primitivas pode trazer o seu em `lista.teto` (o corpo usa
 * isso para o relevo dos músculos sumir debaixo da gordura).
 */
export const TETO_RELEVO = 1.2;
/** Teto do relevo de uma lista de primitivas. */
export const tetoDe = (prims) => (prims.teto > 0 ? prims.teto : TETO_RELEVO);
/** Campo total a partir do campo dos volumes (e0) e da soma das peças de relevo (r). */
export function juntarRelevo(e0, r, fator = TETO_RELEVO) {
  if (!(r > 0) || !(e0 > 0)) return e0;
  const teto = fator * e0;
  return e0 + teto * (1 - Math.exp(-r / teto));
}
const TETO = 30; // expoente máximo: bem dentro do corpo o valor só precisa ser "muito dentro"
const E_TETO = Math.exp(TETO);

/** Valor de F onde nenhuma primitiva chega (bem fora do corpo). */
export const FORA = 40;

/** Dureza do corte no plano do chão (as solas ficam planas em y = 0). */
const K_CHAO = 160;

// ───────────────────────────── primitivas ─────────────────────────────

class Primitiva {
  constructor() {
    this.tipo = ELIPSOIDE;
    this.grupo = -1;
    this.papel = ESTRUTURA;
    this.k = 100;
    // quanto da contribuição entra no campo: 1 = inteira; 0 = a peça só serve para dar cor
    this.peso = 1;
    // peça de relevo: soma à parte e entra saturada (ver TETO_RELEVO)
    this.relevo = false;
    // lâmina de músculo deitada na pele: na disputa de cor vale a "sombra" dela (ver expoente)
    this.lamina = false;
    // contorno da sombra da lâmina: 2 = elipse; maior = retângulo de cantos redondos
    this.quadra = 2;
    // laje: altura nominal da pele sobre o plano médio (em raios) e meia-largura da passagem (ver fazerLaje)
    this.w0 = 0;
    this.bl = 0;
    // elipsoide: centro; cone: ponta A
    this.cx = 0;
    this.cy = 0;
    this.cz = 0;
    // elipsoide: matriz mundo→local com cada linha já dividida pelo raio daquele eixo
    this.m00 = 1;
    this.m01 = 0;
    this.m02 = 0;
    this.m10 = 0;
    this.m11 = 1;
    this.m12 = 0;
    this.m20 = 0;
    this.m21 = 0;
    this.m22 = 1;
    // elipsoide: inversos dos raios, menor raio, κ e fator distância→expoente (= k)
    this.ix = 1;
    this.iy = 1;
    this.iz = 1;
    this.rmin = 1;
    this.kq = 1;
    // cone: eixo unitário A→B, comprimento, raios nas pontas, seno/cosseno da inclinação da lateral
    this.ux = 0;
    this.uy = 1;
    this.uz = 0;
    this.comp = 1;
    this.r1 = 1;
    this.r2 = 1;
    this.sn = 0;
    this.cs = 1;
    // tubo: eixo em (ux, uy, uz), "lado" em (m00, m01, m02), "frente" em (m20, m21, m22),
    // comprimento em comp, tampas em r1 e r2, expoente da seção e tabelas das estações
    this.n = 2;
    this.tab = null;
    // caixa que envolve a superfície (sem margem)
    this.x0 = 0;
    this.x1 = 0;
    this.y0 = 0;
    this.y1 = 0;
    this.z0 = 0;
    this.z1 = 0;
    // caixa de influência: fora dela a contribuição é exatamente zero
    this.ax0 = 0;
    this.ax1 = 0;
    this.ay0 = 0;
    this.ay1 = 0;
    this.az0 = 0;
    this.az1 = 0;
  }
}

/**
 * Elipsoide orientado.
 * @param {number[]} centro [x, y, z]
 * @param {number[]} raios  [rx, ry, rz] nos eixos locais
 * @param {number[][]|null} eixos três vetores unitários (eixos locais x, y, z no mundo); null = alinhado
 * @param {number} k dureza da emenda (1/m) no eixo de raio `rRef`
 * @param {number} [rRef] raio de referência da dureza (padrão: o menor raio)
 */
export function elipsoide(centro, raios, eixos, k, grupo, papel, rRef) {
  const p = new Primitiva();
  const ex = eixos ? eixos[0] : [1, 0, 0];
  const ey = eixos ? eixos[1] : [0, 1, 0];
  const ez = eixos ? eixos[2] : [0, 0, 1];
  const [rx, ry, rz] = raios;
  p.tipo = ELIPSOIDE;
  p.grupo = grupo;
  p.papel = papel;
  p.k = k;
  p.cx = centro[0];
  p.cy = centro[1];
  p.cz = centro[2];
  p.m00 = ex[0] / rx;
  p.m01 = ex[1] / rx;
  p.m02 = ex[2] / rx;
  p.m10 = ey[0] / ry;
  p.m11 = ey[1] / ry;
  p.m12 = ey[2] / ry;
  p.m20 = ez[0] / rz;
  p.m21 = ez[1] / rz;
  p.m22 = ez[2] / rz;
  p.ix = 1 / rx;
  p.iy = 1 / ry;
  p.iz = 1 / rz;
  p.rmin = Math.min(rx, ry, rz);
  p.kq = 0.5 * k * (rRef ?? p.rmin);
  // meia-extensão do elipsoide girado em cada eixo do mundo
  const hx = Math.hypot(ex[0] * rx, ey[0] * ry, ez[0] * rz);
  const hy = Math.hypot(ex[1] * rx, ey[1] * ry, ez[1] * rz);
  const hz = Math.hypot(ex[2] * rx, ey[2] * ry, ez[2] * rz);
  p.x0 = p.cx - hx;
  p.x1 = p.cx + hx;
  p.y0 = p.cy - hy;
  p.y1 = p.cy + hy;
  p.z0 = p.cz - hz;
  p.z1 = p.cz + hz;
  // a contribuição zera em q = 1 + CORTE/κ, que é este mesmo elipsoide ampliado
  const f = Math.sqrt(1 + CORTE / p.kq);
  p.ax0 = p.cx - hx * f;
  p.ax1 = p.cx + hx * f;
  p.ay0 = p.cy - hy * f;
  p.ay1 = p.cy + hy * f;
  p.az0 = p.cz - hz * f;
  p.az1 = p.cz + hz * f;
  return p;
}

/** Cone redondo: esfera de raio r1 em A, esfera de raio r2 em B e a casca que liga as duas. */
export function cone(a, b, r1, r2, k, grupo, papel) {
  const p = new Primitiva();
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const comp = Math.hypot(dx, dy, dz) || 1e-6;
  p.tipo = CONE;
  p.grupo = grupo;
  p.papel = papel;
  p.k = k;
  p.cx = a[0];
  p.cy = a[1];
  p.cz = a[2];
  p.ux = dx / comp;
  p.uy = dy / comp;
  p.uz = dz / comp;
  p.comp = comp;
  p.r1 = r1;
  p.r2 = r2;
  p.sn = Math.max(-0.98, Math.min(0.98, (r1 - r2) / comp));
  p.cs = Math.sqrt(1 - p.sn * p.sn);
  p.rmin = Math.min(r1, r2);
  p.x0 = Math.min(a[0] - r1, b[0] - r2);
  p.x1 = Math.max(a[0] + r1, b[0] + r2);
  p.y0 = Math.min(a[1] - r1, b[1] - r2);
  p.y1 = Math.max(a[1] + r1, b[1] + r2);
  p.z0 = Math.min(a[2] - r1, b[2] - r2);
  p.z1 = Math.max(a[2] + r1, b[2] + r2);
  const mg = CORTE / k;
  p.ax0 = p.x0 - mg;
  p.ax1 = p.x1 + mg;
  p.ay0 = p.y0 - mg;
  p.ay1 = p.y1 + mg;
  p.az0 = p.z0 - mg;
  p.az1 = p.z1 + mg;
  return p;
}

/** Intervalos da tabela de um tubo ao longo do comprimento. */
const AMOSTRAS = 48;
const CAMPOS_DO_TUBO = ['fora', 'dentro', 'frente', 'tras', 'cx', 'cz'];

/** Curva suave (Hermite cúbica, tangentes por diferenças) pelos pontos (xs[i], ys[i]); devolve y(x). */
function curva(xs, ys) {
  const n = xs.length;
  const tg = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    tg[i] = b > a ? (ys[b] - ys[a]) / (xs[b] - xs[a]) : 0;
  }
  // nas pontas o perfil chega "de pé": é ali que começa a tampa arredondada, e qualquer
  // inclinação viraria um vinco em volta do tubo (a normal pularia no plano da ponta)
  tg[0] = 0;
  tg[n - 1] = 0;
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * tg[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * tg[i + 1];
  };
}

/**
 * Tubo de seção variável, de A até B.
 * @param {number[]} a ponta inicial do eixo
 * @param {number[]} b ponta final
 * @param {number[]} lado  vetor unitário perpendicular ao eixo: o lado "de fora" da seção
 * @param {number[]} frente vetor unitário perpendicular ao eixo e ao lado
 * @param {{s: number, fora: number, dentro: number, frente: number, tras: number, cx?: number, cz?: number}[]} estacoes
 *   seções em frações s do comprimento (crescentes, de 0 a 1): raios para os quatro lados e,
 *   opcionalmente, deslocamento do centro da seção (cx para fora, cz para a frente)
 * @param {number} k dureza da emenda (1/m) no menor raio de cada seção
 * @param {{n?: number, tampaA?: number, tampaB?: number}} o n = expoente da seção (2 = elipse,
 *   maior = mais quadrada); tampaA/tampaB = comprimento do arredondamento de cada ponta
 */
export function tubo(a, b, lado, frente, estacoes, k, grupo, papel, o = {}) {
  const p = new Primitiva();
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const comp = Math.hypot(dx, dy, dz) || 1e-6;
  p.tipo = TUBO;
  p.grupo = grupo;
  p.papel = papel;
  p.k = k;
  p.cx = a[0];
  p.cy = a[1];
  p.cz = a[2];
  p.ux = dx / comp;
  p.uy = dy / comp;
  p.uz = dz / comp;
  p.comp = comp;
  p.m00 = lado[0];
  p.m01 = lado[1];
  p.m02 = lado[2];
  p.m20 = frente[0];
  p.m21 = frente[1];
  p.m22 = frente[2];
  p.n = o.n ?? 2;

  // tabelas: cada perfil amostrado em AMOSTRAS + 1 pontos, mais a derivada em s
  const xs = estacoes.map((e) => e.s);
  const tab = { kq: new Float64Array(AMOSTRAS + 2) };
  for (const campo of CAMPOS_DO_TUBO) {
    const f = curva(xs, estacoes.map((e) => e[campo] ?? 0));
    const v = new Float64Array(AMOSTRAS + 2);
    for (let i = 0; i <= AMOSTRAS; i++) v[i] = f(i / AMOSTRAS);
    v[AMOSTRAS + 1] = v[AMOSTRAS];
    const d = new Float64Array(AMOSTRAS + 2);
    for (let i = 0; i <= AMOSTRAS; i++) d[i] = (v[Math.min(AMOSTRAS, i + 1)] - v[Math.max(0, i - 1)]) * (AMOSTRAS / (Math.min(AMOSTRAS, i + 1) - Math.max(0, i - 1)));
    d[AMOSTRAS + 1] = d[AMOSTRAS];
    tab[campo] = v;
    tab['d' + campo] = d;
  }
  let rmin = Infinity;
  for (let i = 0; i <= AMOSTRAS + 1; i++) {
    const r = Math.max(0.004, Math.min(tab.fora[i], tab.dentro[i], tab.frente[i], tab.tras[i]));
    tab.kq[i] = 0.5 * k * r;
    if (r < rmin) rmin = r;
  }
  p.tab = tab;
  p.rmin = rmin;
  p.r1 = o.tampaA ?? Math.min(tab.fora[0], tab.dentro[0], tab.frente[0], tab.tras[0]);
  p.r2 = o.tampaB ?? Math.min(tab.fora[AMOSTRAS], tab.dentro[AMOSTRAS], tab.frente[AMOSTRAS], tab.tras[AMOSTRAS]);

  // caixas: a da superfície e a de influência (cada seção ampliada por √(1 + CORTE/κ))
  const eixo = [p.ux, p.uy, p.uz];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const amin = [Infinity, Infinity, Infinity];
  const amax = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i <= AMOSTRAS; i++) {
    const s = (i / AMOSTRAS) * comp;
    const rx = Math.max(tab.fora[i], tab.dentro[i]);
    const rz = Math.max(tab.frente[i], tab.tras[i]);
    const f = Math.sqrt(1 + CORTE / tab.kq[i]);
    for (let w = 0; w < 3; w++) {
      const c = a[w] + eixo[w] * s + lado[w] * tab.cx[i] + frente[w] * tab.cz[i];
      const tampa = i === 0 ? p.r1 : i === AMOSTRAS ? p.r2 : 0;
      const meia = Math.abs(lado[w]) * rx + Math.abs(frente[w]) * rz + Math.abs(eixo[w]) * tampa;
      min[w] = Math.min(min[w], c - meia);
      max[w] = Math.max(max[w], c + meia);
      amin[w] = Math.min(amin[w], c - meia * f);
      amax[w] = Math.max(amax[w], c + meia * f);
    }
  }
  [p.x0, p.y0, p.z0] = min;
  [p.x1, p.y1, p.z1] = max;
  [p.ax0, p.ay0, p.az0] = amin;
  [p.ax1, p.ay1, p.az1] = amax;
  return p;
}

/** Cópia espelhada no plano x = 0 (o outro lado do corpo). */
const BORDA_LAJE = 0.3; // meia-largura (em raios) da passagem suave entre a laje e a queda do campo

/**
 * Transforma um elipsoide achatado em "laje". O campo de um elipsoide é mais forte no plano médio
 * dele; numa lâmina de músculo, enterrada sob a pele, isso faz o campo CRESCER onde a pele se
 * afasta para baixo do plano da lâmina (uma quina do tronco, as pontas num membro) e o relevo vira
 * platô com degrau. Na laje, abaixo da altura nominal da pele (|w| ≤ w0, w = coordenada na
 * espessura, em raios) o campo deixa de crescer: vale o que valeria na altura nominal e só depende
 * da posição no plano. Acima dela, cai como antes. A passagem é suave (C1) e o campo novo nunca é
 * maior que o do elipsoide, então a caixa de influência continua valendo.
 * @param {Primitiva} p elipsoide
 * @param {number} w0 altura nominal da pele sobre o plano médio da lâmina ÷ raio da espessura
 */
export function fazerLaje(p, w0) {
  p.w0 = w0;
  p.bl = Math.min(BORDA_LAJE, w0);
  return p;
}

export function espelhar(o) {
  const p = Object.assign(new Primitiva(), o);
  p.cx = -o.cx;
  p.m00 = -o.m00;
  p.m10 = -o.m10;
  p.m20 = -o.m20;
  p.ux = -o.ux;
  p.x0 = -o.x1;
  p.x1 = -o.x0;
  p.ax0 = -o.ax1;
  p.ax1 = -o.ax0;
  return p;
}

// ─────────────────────── avaliação num ponto ───────────────────────

/**
 * Saída auxiliar da última chamada de `expoente`: [0..2] = gradiente de s ÷ k;
 * [3] = distância geométrica aproximada até a superfície da primitiva (para a disputa de cor).
 */
export const grad = new Float64Array(4);

/**
 * Expoente da primitiva no ponto, dividido por k (ou seja: em metros, igual à distância
 * perto da superfície). A contribuição ao campo é exp(−k · valor). Preenche `grad`.
 */
export function expoente(p, x, y, z) {
  const px = x - p.cx;
  const py = y - p.cy;
  const pz = z - p.cz;
  if (p.tipo === ELIPSOIDE) {
    const u = p.m00 * px + p.m01 * py + p.m02 * pz;
    const v = p.m10 * px + p.m11 * py + p.m12 * pz;
    const w = p.m20 * px + p.m21 * py + p.m22 * pz;
    let w2 = w * w;
    let wg = w; // metade da derivada de w2 em relação a w
    if (p.w0 > 0) {
      const b = p.bl;
      const t = Math.abs(w) - p.w0;
      if (t <= -b) {
        w2 = p.w0 * p.w0;
        wg = 0;
      } else if (t < b) {
        const d = t + b;
        w2 = p.w0 * p.w0 + ((2 * p.w0 + t) * d * d) / (4 * b);
        wg = ((w < 0 ? -1 : 1) * d * (3 * t + b + 4 * p.w0)) / (8 * b);
      }
    }
    const q = u * u + v * v + w2;
    // s = κ(q − 1); ∇s = 2κ · Mᵀ(u, v, w)
    const f = (2 * p.kq) / p.k;
    grad[0] = (p.m00 * u + p.m10 * v + p.m20 * wg) * f;
    grad[1] = (p.m01 * u + p.m11 * v + p.m21 * wg) * f;
    grad[2] = (p.m02 * u + p.m12 * v + p.m22 * wg) * f;
    // distância geométrica (aproximação de primeira ordem, boa perto da superfície)
    const a = u * p.ix;
    const b = v * p.iy;
    const c = w * p.iz;
    if (p.lamina) {
      // Lâmina fina: a distância de primeira ordem engana muito fora do plano dela (a cor
      // escorreria em dentes para além das pontas). Para a cor, a lâmina vale como a sua
      // sombra na pele: distância até o contorno medida no plano, com folga na espessura
      // (generosa para fora, onde está a pele; curta para dentro do corpo).
      const lx = u / p.ix;
      const ly = v / p.iy;
      const lz = w / p.iz;
      const ro = p.quadra === 2 ? Math.sqrt(u * u + v * v) : (Math.abs(u) ** p.quadra + Math.abs(v) ** p.quadra) ** (1 / p.quadra);
      const noPlano = ro > 1e-6 ? Math.sqrt(lx * lx + ly * ly) * (1 - 1 / ro) : -Math.min(1 / p.ix, 1 / p.iy);
      const fora = lz > 0 ? lz - 0.035 : -lz - 0.01;
      grad[3] = fora > 0 ? (noPlano > 0 ? Math.sqrt(noPlano * noPlano + fora * fora) : fora) : noPlano;
    } else {
      const k1 = Math.sqrt(a * a + b * b + c * c);
      const k0 = Math.sqrt(q);
      grad[3] = k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -p.rmin;
    }
    return (0.5 * f) * (q - 1);
  }
  if (p.tipo === TUBO) {
    const T = p.tab;
    const X = px * p.m00 + py * p.m01 + pz * p.m02;
    const Y = px * p.ux + py * p.uy + pz * p.uz;
    const Z = px * p.m20 + py * p.m21 + pz * p.m22;
    let t = (Y / p.comp) * AMOSTRAS;
    let tampa = 0;
    let dTampa = 0;
    if (t <= 0) {
      tampa = Y / p.r1;
      dTampa = (2 * tampa) / p.r1;
      t = 0;
    } else if (t >= AMOSTRAS) {
      tampa = (Y - p.comp) / p.r2;
      dTampa = (2 * tampa) / p.r2;
      t = AMOSTRAS;
    }
    const i = t >= AMOSTRAS ? AMOSTRAS : Math.floor(t);
    const f = t - i;
    const cx = T.cx[i] + (T.cx[i + 1] - T.cx[i]) * f;
    const cz = T.cz[i] + (T.cz[i + 1] - T.cz[i]) * f;
    const dxl = X - cx;
    const dzl = Z - cz;
    const fora = dxl > 0;
    const naFrente = dzl > 0;
    const Rx = fora ? T.fora : T.dentro;
    const Rz = naFrente ? T.frente : T.tras;
    const rx = Rx[i] + (Rx[i + 1] - Rx[i]) * f;
    const rz = Rz[i] + (Rz[i + 1] - Rz[i]) * f;
    const kq = T.kq[i] + (T.kq[i + 1] - T.kq[i]) * f;
    const a = dxl / rx;
    const b = dzl / rz;
    let q;
    let qa; // ∂q/∂a
    let qb;
    if (p.n === 2) {
      q = a * a + b * b;
      qa = 2 * a;
      qb = 2 * b;
    } else {
      const aa = Math.abs(a);
      const ab = Math.abs(b);
      const soma = Math.pow(aa, p.n) + Math.pow(ab, p.n);
      if (soma > 1e-12) {
        q = Math.pow(soma, 2 / p.n);
        const fator = (2 * q) / soma;
        qa = fator * Math.pow(aa, p.n - 1) * (a < 0 ? -1 : 1);
        qb = fator * Math.pow(ab, p.n - 1) * (b < 0 ? -1 : 1);
      } else {
        q = 0;
        qa = 0;
        qb = 0;
      }
    }
    q += tampa * tampa;
    // derivadas de q no sistema do tubo
    const gX = qa / rx;
    const gZ = qb / rz;
    let gY = dTampa;
    if (tampa === 0) {
      const dRx = fora ? T.dfora : T.ddentro;
      const dRz = naFrente ? T.dfrente : T.dtras;
      const dcx = T.dcx[i] + (T.dcx[i + 1] - T.dcx[i]) * f;
      const dcz = T.dcz[i] + (T.dcz[i + 1] - T.dcz[i]) * f;
      const drx = dRx[i] + (dRx[i + 1] - dRx[i]) * f;
      const drz = dRz[i] + (dRz[i + 1] - dRz[i]) * f;
      gY = (qa * (-dcx - a * drx)) / (rx * p.comp) + (qb * (-dcz - b * drz)) / (rz * p.comp);
      // a dureza κ também muda ao longo do tubo: s = κ(q − 1)/k → mais um termo, (q − 1)·κ′/κ
      if (i < AMOSTRAS) gY += ((q - 1) * (T.kq[i + 1] - T.kq[i]) * AMOSTRAS) / (kq * p.comp);
    }
    const wx = p.m00 * gX + p.ux * gY + p.m20 * gZ;
    const wy = p.m01 * gX + p.uy * gY + p.m21 * gZ;
    const wz = p.m02 * gX + p.uz * gY + p.m22 * gZ;
    const fk = kq / p.k;
    grad[0] = wx * fk;
    grad[1] = wy * fk;
    grad[2] = wz * fk;
    const gl = Math.sqrt(wx * wx + wy * wy + wz * wz);
    grad[3] = gl > 1e-9 ? (q - 1) / gl : -p.rmin;
    return fk * (q - 1);
  }
  // cone redondo, no plano (h ao longo do eixo, q distância ao eixo)
  const h = px * p.ux + py * p.uy + pz * p.uz;
  const q2 = px * px + py * py + pz * pz - h * h;
  const q = q2 > 0 ? Math.sqrt(q2) : 0;
  const s = h * p.cs - q * p.sn;
  let d;
  if (s <= 0) {
    const r = Math.sqrt(q2 > 0 ? q2 + h * h : h * h) || 1e-9;
    grad[0] = px / r;
    grad[1] = py / r;
    grad[2] = pz / r;
    d = r - p.r1;
  } else if (s >= p.comp * p.cs) {
    const bx = px - p.ux * p.comp;
    const by = py - p.uy * p.comp;
    const bz = pz - p.uz * p.comp;
    const r = Math.sqrt(bx * bx + by * by + bz * bz) || 1e-9;
    grad[0] = bx / r;
    grad[1] = by / r;
    grad[2] = bz / r;
    d = r - p.r2;
  } else {
    const iq = q > 1e-9 ? 1 / q : 0;
    const ex = (px - p.ux * h) * iq;
    const ey = (py - p.uy * h) * iq;
    const ez = (pz - p.uz * h) * iq;
    grad[0] = ex * p.cs + p.ux * p.sn;
    grad[1] = ey * p.cs + p.uy * p.sn;
    grad[2] = ez * p.cs + p.uz * p.sn;
    d = h * p.sn + q * p.cs - p.r1;
  }
  grad[3] = d;
  return d;
}

/** Valor de E num ponto, somando todas as primitivas da lista (uso: colocar músculos sobre o caroço). */
export function somaE(prims, x, y, z) {
  let e = 0;
  let r = 0;
  for (let i = 0; i < prims.length; i++) {
    const p = prims[i];
    if (x < p.ax0 || x > p.ax1 || y < p.ay0 || y > p.ay1 || z < p.az0 || z > p.az1) continue;
    if (p.peso === 0) continue;
    const a = -p.k * expoente(p, x, y, z);
    if (a > -CORTE) {
      const v = p.peso * ((a > TETO ? E_TETO : Math.exp(a)) - EPS);
      if (p.relevo) r += v;
      else e += v;
    }
  }
  return juntarRelevo(e, r, tetoDe(prims));
}

// ───────────────────────────── grade ─────────────────────────────

/**
 * Grade regular de nós. O índice de um nó é x + nx·(y + ny·z).
 * Com `simetrica`, há um plano de nós exatamente em x = 0 e só a metade x ≥ 0 é carimbada
 * (o corpo é simétrico; a outra metade é espelhada em `fecharGrade`).
 * Sem `simetrica`, a grade cobre só x > 0 com nós no centro das células (uso: medir volume).
 */
export function criarGrade(caixa, passo, simetrica, comK = false) {
  const h = passo;
  const borda = 2;
  let nx;
  let x0;
  let iMin;
  if (simetrica) {
    const meio = Math.ceil(caixa.x1 / h) + borda;
    nx = 2 * meio + 1;
    x0 = -meio * h;
    iMin = meio;
  } else {
    nx = Math.ceil(caixa.x1 / h) + borda;
    x0 = 0.5 * h;
    iMin = 0;
  }
  const j0 = Math.floor(caixa.y0 / h) - borda;
  const ny = Math.ceil(caixa.y1 / h) + borda - j0 + 1;
  const l0 = Math.floor(caixa.z0 / h) - borda;
  const nz = Math.ceil(caixa.z1 / h) + borda - l0 + 1;
  return {
    passo: h,
    nx,
    ny,
    nz,
    x0,
    y0: j0 * h,
    z0: l0 * h,
    iMin,
    simetrica,
    dados: new Float32Array(nx * ny * nz),
    dadosK: comK ? new Float32Array(nx * ny * nz) : null,
    relevo: null, // soma das peças de relevo, criada quando a primeira é carimbada
    teto: TETO_RELEVO, // teto do relevo (quem monta a grade troca pelo da lista de primitivas)
  };
}

/** Caixa que envolve todas as primitivas, já com a margem de influência de cada uma. */
export function caixaDe(prims) {
  const c = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
  const mg = 0.03; // a pele pode ficar um pouco além da superfície de cada primitiva (as emendas somam)
  for (const p of prims) {
    c.x0 = Math.min(c.x0, Math.max(p.ax0, p.x0 - mg));
    c.x1 = Math.max(c.x1, Math.min(p.ax1, p.x1 + mg));
    c.y0 = Math.min(c.y0, Math.max(p.ay0, p.y0 - mg));
    c.y1 = Math.max(c.y1, Math.min(p.ay1, p.y1 + mg));
    c.z0 = Math.min(c.z0, Math.max(p.az0, p.z0 - mg));
    c.z1 = Math.max(c.z1, Math.min(p.az1, p.z1 + mg));
  }
  c.y0 = Math.max(c.y0, -0.02); // abaixo do chão não há corpo
  return c;
}

/** Soma a contribuição de uma primitiva nos nós da grade que ela alcança. */
export function carimbar(g, p) {
  const peso = p.peso;
  if (peso === 0) return;
  const h = g.passo;
  const nx = g.nx;
  const ny = g.ny;
  const i0 = Math.max(g.iMin, Math.ceil((p.ax0 - g.x0) / h));
  const i1 = Math.min(nx - 1, Math.floor((p.ax1 - g.x0) / h));
  const j0 = Math.max(0, Math.ceil((p.ay0 - g.y0) / h));
  const j1 = Math.min(ny - 1, Math.floor((p.ay1 - g.y0) / h));
  const l0 = Math.max(0, Math.ceil((p.az0 - g.z0) / h));
  const l1 = Math.min(g.nz - 1, Math.floor((p.az1 - g.z0) / h));
  if (i0 > i1 || j0 > j1 || l0 > l1) return;
  const d = p.relevo ? (g.relevo ??= new Float32Array(g.dados.length)) : g.dados;
  const dk = p.relevo ? null : g.dadosK;
  const k = p.k;
  const pxIni = g.x0 + i0 * h - p.cx;

  if (p.tipo === ELIPSOIDE) {
    const { m00, m01, m02, m10, m11, m12, m20, m21, m22, ix, iy, iz, kq, w0, bl } = p;
    const au = m00 * h;
    const av = m10 * h;
    const aw = m20 * h;
    const qMax = 1 + CORTE / kq;
    for (let l = l0; l <= l1; l++) {
      const pz = g.z0 + l * h - p.cz;
      for (let j = j0; j <= j1; j++) {
        const py = g.y0 + j * h - p.cy;
        let u = m00 * pxIni + m01 * py + m02 * pz;
        let v = m10 * pxIni + m11 * py + m12 * pz;
        let w = m20 * pxIni + m21 * py + m22 * pz;
        let n = (l * ny + j) * nx + i0;
        for (let i = i0; i <= i1; i++, n++, u += au, v += av, w += aw) {
          let w2 = w * w;
          if (w0 > 0) {
            const t = (w < 0 ? -w : w) - w0;
            if (t <= -bl) w2 = w0 * w0;
            else if (t < bl) w2 = w0 * w0 + ((2 * w0 + t) * (t + bl) * (t + bl)) / (4 * bl);
          }
          const q = u * u + v * v + w2;
          if (q >= qMax) continue;
          const e = kq * (1 - q);
          const val = peso * ((e > TETO ? E_TETO : Math.exp(e)) - EPS);
          d[n] += val;
          if (dk !== null) {
            // dureza local: |∇s| = 2κ · |(u/rx, v/ry, w/rz)|
            const a = u * ix;
            const b = v * iy;
            const c = w * iz;
            dk[n] += 2 * kq * Math.sqrt(a * a + b * b + c * c) * val;
          }
        }
      }
    }
    return;
  }

  if (p.tipo === TUBO) {
    const T = p.tab;
    const { m00, m01, m02, m20, m21, m22, ux: ax, uy: ay, uz: az, comp: L, r1: tA, r2: tB, n: expo } = p;
    const esc = AMOSTRAS / L;
    for (let l = l0; l <= l1; l++) {
      const pz = g.z0 + l * h - p.cz;
      for (let j = j0; j <= j1; j++) {
        const py = g.y0 + j * h - p.cy;
        let X = m00 * pxIni + m01 * py + m02 * pz;
        let Y = ax * pxIni + ay * py + az * pz;
        let Z = m20 * pxIni + m21 * py + m22 * pz;
        let n = (l * ny + j) * nx + i0;
        for (let i = i0; i <= i1; i++, n++, X += m00 * h, Y += ax * h, Z += m20 * h) {
          let t = Y * esc;
          let tampa = 0;
          if (t <= 0) {
            tampa = Y / tA;
            t = 0;
          } else if (t >= AMOSTRAS) {
            tampa = (Y - L) / tB;
            t = AMOSTRAS;
          }
          const c = t >= AMOSTRAS ? AMOSTRAS : Math.floor(t);
          const f = t - c;
          const dxl = X - (T.cx[c] + (T.cx[c + 1] - T.cx[c]) * f);
          const dzl = Z - (T.cz[c] + (T.cz[c + 1] - T.cz[c]) * f);
          const Rx = dxl > 0 ? T.fora : T.dentro;
          const Rz = dzl > 0 ? T.frente : T.tras;
          const a = dxl / (Rx[c] + (Rx[c + 1] - Rx[c]) * f);
          const b = dzl / (Rz[c] + (Rz[c + 1] - Rz[c]) * f);
          const kq = T.kq[c] + (T.kq[c + 1] - T.kq[c]) * f;
          let q = expo === 2 ? a * a + b * b : Math.pow(Math.pow(Math.abs(a), expo) + Math.pow(Math.abs(b), expo), 2 / expo);
          q += tampa * tampa;
          const e = kq * (1 - q);
          if (e <= -CORTE) continue;
          const val = peso * ((e > TETO ? E_TETO : Math.exp(e)) - EPS);
          d[n] += val;
          // dureza local aproximada (só para medir volume): κ · 2·√q ÷ menor raio da seção
          if (dk !== null) dk[n] += k * Math.sqrt(q) * val;
        }
      }
    }
    return;
  }

  const { ux, uy, uz, comp, r1, r2, sn, cs } = p;
  const sFim = comp * cs;
  for (let l = l0; l <= l1; l++) {
    const pz = g.z0 + l * h - p.cz;
    for (let j = j0; j <= j1; j++) {
      const py = g.y0 + j * h - p.cy;
      let n = (l * ny + j) * nx + i0;
      let px = pxIni;
      for (let i = i0; i <= i1; i++, n++, px += h) {
        const hh = px * ux + py * uy + pz * uz;
        const r2p = px * px + py * py + pz * pz;
        const q2 = r2p - hh * hh;
        const q = q2 > 0 ? Math.sqrt(q2) : 0;
        const s = hh * cs - q * sn;
        let dist;
        if (s <= 0) dist = Math.sqrt(r2p) - r1;
        else if (s >= sFim) dist = Math.sqrt(q * q + (hh - comp) * (hh - comp)) - r2;
        else dist = hh * sn + q * cs - r1;
        const e = -k * dist;
        if (e > -CORTE) {
          const val = peso * ((e > TETO ? E_TETO : Math.exp(e)) - EPS);
          d[n] += val;
          if (dk !== null) dk[n] += k * val;
        }
      }
    }
  }
}

/** Junta ao campo dos volumes a soma (saturada) das peças de relevo. */
function somarRelevo(g) {
  const r = g.relevo;
  if (!r) return;
  const d = g.dados;
  const dk = g.dadosK;
  for (let n = 0; n < d.length; n++) {
    if (r[n] <= 0) continue;
    const e0 = d[n];
    if (e0 <= 1e-17) continue;
    const e = juntarRelevo(e0, r[n], g.teto);
    if (dk) dk[n] *= e / e0;
    d[n] = e;
  }
  g.relevo = null;
}

/**
 * Converte a grade carimbada (E) em F = −ln E, espelha a metade x < 0 e corta o corpo no
 * plano do chão (y = 0), para as solas ficarem planas.
 */
export function fecharGrade(g) {
  somarRelevo(g);
  const { nx, ny, nz, dados: d, iMin } = g;
  const h = g.passo;
  for (let l = 0; l < nz; l++) {
    for (let j = 0; j < ny; j++) {
      const linha = (l * ny + j) * nx;
      const y = g.y0 + j * h;
      const chao = -K_CHAO * y; // > 0 abaixo do chão
      for (let i = iMin; i < nx; i++) {
        const e = d[linha + i];
        let f = e > 1e-17 ? -Math.log(e) : FORA;
        if (f < chao) f = chao;
        d[linha + i] = f;
      }
      if (g.simetrica) for (let n = 1; n <= iMin; n++) d[linha + iMin - n] = d[linha + iMin + n];
    }
  }
}

/** Valor de F do corte do chão num ponto (para decidir se um vértice é da sola). */
export function campoDoChao(y) {
  return -K_CHAO * y;
}

/** Amostra trilinear de F num ponto qualquer (fora da grade devolve FORA). */
export function amostrar(g, x, y, z) {
  const ih = 1 / g.passo;
  const fx = (x - g.x0) * ih;
  const fy = (y - g.y0) * ih;
  const fz = (z - g.z0) * ih;
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const l = Math.floor(fz);
  if (i < 0 || j < 0 || l < 0 || i >= g.nx - 1 || j >= g.ny - 1 || l >= g.nz - 1) return FORA;
  const tx = fx - i;
  const ty = fy - j;
  const tz = fz - l;
  const d = g.dados;
  const nx = g.nx;
  const a = (l * g.ny + j) * nx + i;
  const b = a + nx;
  const c = a + nx * g.ny;
  const e = c + nx;
  const v00 = d[a] + (d[a + 1] - d[a]) * tx;
  const v10 = d[b] + (d[b + 1] - d[b]) * tx;
  const v01 = d[c] + (d[c + 1] - d[c]) * tx;
  const v11 = d[e] + (d[e + 1] - d[e]) * tx;
  const v0 = v00 + (v10 - v00) * ty;
  const v1 = v01 + (v11 - v01) * ty;
  return v0 + (v1 - v0) * tz;
}

/**
 * Volume (m³) do corpo descrito pelas primitivas, medido numa grade grossa.
 * Cada nó conta uma ocupação suave (0 fora, 1 dentro, rampa de um passo de largura na pele),
 * o que deixa a medida contínua quando o corpo muda um pouquinho — é o que o ajuste de
 * massa magra e de gordura precisa para convergir.
 */
export function medirVolume(prims, passo) {
  const g = criarGrade(caixaDe(prims), passo, false, true);
  g.teto = tetoDe(prims);
  for (let i = 0; i < prims.length; i++) carimbar(g, prims[i]);
  somarRelevo(g);
  const { nx, ny, nz, dados: d, dadosK: dk } = g;
  const h = g.passo;
  let soma = 0;
  for (let l = 0; l < nz; l++) {
    for (let j = 0; j < ny; j++) {
      const y = g.y0 + j * h;
      const linha = (l * ny + j) * nx;
      for (let i = 0; i < nx; i++) {
        const e = d[linha + i];
        if (e <= 1e-17) continue;
        // distância assinada aproximada: F dividido pela dureza efetiva do lugar
        let dist = -Math.log(e) / (dk[linha + i] / e);
        if (dist < -y) dist = -y; // chão
        const oc = 0.5 - dist / h;
        soma += oc >= 1 ? 1 : oc > 0 ? oc : 0;
      }
    }
  }
  return 2 * soma * h * h * h; // as duas metades
}

// ─────────────────── índice espacial das primitivas ───────────────────

/**
 * Para cada célula de um reticulado grosso, a lista das primitivas cuja influência
 * (de forma ou de cor) alcança a célula. Serve para avaliar o campo nos vértices sem
 * percorrer todas as primitivas.
 */
export function criarIndice(prims, celula, margemMinima) {
  const c = caixaDe(prims);
  const x0 = c.x0 - 0.1;
  const y0 = c.y0 - 0.1;
  const z0 = c.z0 - 0.1;
  const nx = Math.ceil((c.x1 + 0.1 - x0) / celula);
  const ny = Math.ceil((c.y1 + 0.1 - y0) / celula);
  const nz = Math.ceil((c.z1 + 0.1 - z0) / celula);
  const total = nx * ny * nz;
  const inicio = new Int32Array(total + 1);
  const mg = margemMinima;
  const faixa = (p) => [
    Math.max(0, Math.floor((Math.min(p.ax0, p.x0 - mg) - x0) / celula)),
    Math.min(nx - 1, Math.floor((Math.max(p.ax1, p.x1 + mg) - x0) / celula)),
    Math.max(0, Math.floor((Math.min(p.ay0, p.y0 - mg) - y0) / celula)),
    Math.min(ny - 1, Math.floor((Math.max(p.ay1, p.y1 + mg) - y0) / celula)),
    Math.max(0, Math.floor((Math.min(p.az0, p.z0 - mg) - z0) / celula)),
    Math.min(nz - 1, Math.floor((Math.max(p.az1, p.z1 + mg) - z0) / celula)),
  ];
  const faixas = prims.map(faixa);
  for (const f of faixas) {
    for (let l = f[4]; l <= f[5]; l++) for (let j = f[2]; j <= f[3]; j++) for (let i = f[0]; i <= f[1]; i++) inicio[(l * ny + j) * nx + i + 1]++;
  }
  for (let n = 0; n < total; n++) inicio[n + 1] += inicio[n];
  const itens = new Int32Array(inicio[total]);
  const cursor = inicio.slice(0, total);
  faixas.forEach((f, n) => {
    for (let l = f[4]; l <= f[5]; l++) for (let j = f[2]; j <= f[3]; j++) for (let i = f[0]; i <= f[1]; i++) itens[cursor[(l * ny + j) * nx + i]++] = n;
  });
  return { x0, y0, z0, nx, ny, nz, celula, inicio, itens };
}

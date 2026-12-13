// Anatomia: transforma (sexo, altura, peso, % de gordura) na lista de primitivas do corpo.
//
// O corpo é montado num espaço "normalizado" de 1,80 m de altura (y para cima, +z para a
// frente, +x para o lado esquerdo da pessoa, chão em y = 0), em pose relaxada com os braços
// um pouco afastados. Dois números dão a forma:
//
//   m — escala dos músculos (1 = adulto atlético de referência);
//   t — espessura média da camada de gordura sob a pele, em metros.
//
// `resolverMedidas` acha m e t de modo que o VOLUME do boneco bata com o da pessoa:
// primeiro o corpo magro (massa magra ÷ 1,10 kg/L), depois o corpo todo (mais gordura ÷ 0,90).
// Assim o boneco "pesa" o que a pessoa pesa, e o que muda entre 12% e 38% de gordura é o
// que muda de verdade: a camada de gordura (barriga e flancos primeiro no homem, quadril e
// coxas na mulher) e emendas mais lisas entre os músculos.
//
// JavaScript puro (sem three, sem DOM).

import { ESTRUTURA, MUSCULO, PELE, CORTE, cone, elipsoide, espelhar, expoente, grad, medirVolume, somaE, tubo, fazerLaje, TETO_RELEVO } from './campo.js';
import { malhaEmPassos } from './malha.js';

/** Os 18 grupos musculares (ids iguais aos da API do Hevy), na ordem dos índices usados na malha. */
export const GRUPOS = [
  { id: 'chest', nome: 'Peitoral' },
  { id: 'shoulders', nome: 'Ombros' },
  { id: 'biceps', nome: 'Bíceps' },
  { id: 'triceps', nome: 'Tríceps' },
  { id: 'forearms', nome: 'Antebraços' },
  { id: 'abdominals', nome: 'Abdômen' },
  { id: 'obliques', nome: 'Oblíquos' },
  { id: 'lats', nome: 'Dorsais' },
  { id: 'upper_back', nome: 'Meio das costas' },
  { id: 'traps', nome: 'Trapézio' },
  { id: 'lower_back', nome: 'Lombar' },
  { id: 'glutes', nome: 'Glúteos' },
  { id: 'quadriceps', nome: 'Quadríceps' },
  { id: 'hamstrings', nome: 'Posteriores de coxa' },
  { id: 'calves', nome: 'Panturrilhas' },
  { id: 'abductors', nome: 'Abdutores' },
  { id: 'adductors', nome: 'Adutores' },
  { id: 'neck', nome: 'Pescoço' },
];

const INDICE_DO_GRUPO = Object.fromEntries(GRUPOS.map((g, i) => [g.id, i]));

/** Altura do espaço normalizado em que o corpo é montado (m). */
export const ALTURA_BASE = 1.8;

// durezas de emenda (1/m) sem gordura; a gordura divide por (1 + AMACIA·espessura)
const K_TUBO = 115; // volumes grandes (tronco, braços, pernas)
const K_MUSCULO = 130; // músculos em bolha (glúteos, pregas da axila)
const K_PELE = 140; // cabeça, mãos, pés, articulações
const K_OSSO = 120;
const K_PLACA = 105; // lâminas de músculo sobre os volumes: dureza na borda
const AMACIA = 45;
/** Espessura de gordura (m) do atleta de referência (12% de gordura): as medidas das tabelas já a incluem. */
const T_REF = 0.005;
/** Profundidade (m) de onde partem as sondas que medem a curvatura debaixo de uma lâmina. */
const FUNDO_DA_SONDA = 0.03;

// ───────────────────────── vetores ─────────────────────────

const soma = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vezes = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const ponto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const tamanho = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => vezes(a, 1 / (tamanho(a) || 1));
const rad = (graus) => (graus * Math.PI) / 180;
/** Tira de `a` a parte paralela ao vetor unitário `n` e normaliza. */
const perpendicular = (a, n) => unit(sub(a, vezes(n, ponto(a, n))));
/** Gira o par de eixos (u, v) pelo ângulo dado, em torno do terceiro eixo. */
const girarPar = (u, v, graus) => {
  const c = Math.cos(rad(graus));
  const s = Math.sin(rad(graus));
  return [soma(vezes(u, c), vezes(v, s)), soma(vezes(u, -s), vezes(v, c))];
};
/** Eixos de um elipsoide girado por ângulos de Euler (graus), na ordem x, y, z. */
function eixosDeEuler([gx, gy, gz]) {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rad(gx)), Math.sin(rad(gx)), Math.cos(rad(gy)), Math.sin(rad(gy)), Math.cos(rad(gz)), Math.sin(rad(gz))];
  // R = Rz · Ry · Rx; as colunas de R são os eixos locais
  return [
    [cz * cy, sz * cy, -sy],
    [cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx],
    [cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx],
  ];
}

// ───────────────────────── montagem ─────────────────────────

/**
 * Lista de primitivas do corpo no espaço normalizado.
 *
 * A silhueta vem de tubos de seção variável (tronco, braços, antebraços, coxas, pernas), com
 * as medidas de cada altura escritas em estações; os músculos são lâminas apoiadas na
 * superfície desses tubos, que dão o relevo e dizem de que grupo é cada pedaço de pele.
 *
 * @param {'m'|'f'} sexo
 * @param {number} m escala muscular
 * @param {number} t espessura média de gordura (m)
 */
export function montarCorpo(sexo, m, t) {
  const fem = sexo === 'f';
  /** valor para homem / para mulher */
  const sx = (masc, f) => (fem ? f : masc);
  const prims = [];
  const dm = m - 1;

  // Quanto de gordura cada região leva, em múltiplos de t (padrão masculino: barriga e
  // flancos; feminino: quadril, glúteos e coxas). O tronco tem a tabela dele mais abaixo.
  const G = fem
    ? { peito: 0.9, costas: 0.9, barriga: 2.1, flanco: 1.2, lombar: 1.0, quadril: 1.9, gluteo: 1.5, ombro: 0.6, braco: 1.0, antebraco: 0.5, coxa: 1.5, perna: 0.7, pescoco: 0.5 }
    : { peito: 1.0, costas: 0.9, barriga: 2.0, flanco: 1.5, lombar: 1.3, quadril: 1.1, gluteo: 1.2, ombro: 0.55, braco: 0.8, antebraco: 0.45, coxa: 1.0, perna: 0.5, pescoco: 0.6 };
  /** dureza da emenda num lugar com x metros de gordura por cima */
  const dureza = (k, x) => k / (1 + AMACIA * x);
  /** quanto do relevo de um músculo ainda aparece com x metros de gordura por cima */
  const relevo = (x) => Math.max(0, (1 / (1 + (x / 0.015) ** 3) - 0.08) / 0.92);

  // ── criação ──
  // "tipo" é o id de um grupo muscular, 'pele' (neutro, disputa cor) ou 'osso' (estrutura).
  const papelDe = (tipo) => (tipo === 'osso' ? ESTRUTURA : tipo === 'pele' ? PELE : MUSCULO);
  const grupoDe = (tipo) => {
    if (tipo === 'osso' || tipo === 'pele') return -1;
    if (!(tipo in INDICE_DO_GRUPO)) throw new Error('grupo desconhecido: ' + tipo);
    return INDICE_DO_GRUPO[tipo];
  };
  const kDe = (tipo) => (tipo === 'osso' ? K_OSSO : tipo === 'pele' ? K_PELE : K_MUSCULO);
  /** quanto a peça cresce com m quando nada é dito */
  const musDe = (tipo) => (tipo === 'osso' ? 0.3 : tipo === 'pele' ? 0.12 : 1);
  /** guarda a peça e, se ela não está no plano do meio, a cópia espelhada do outro lado */
  const guardar = (p, o) => {
    if (o.relevo !== undefined) p.relevo = !!o.relevo;
    const pecas = [p];
    const noMeio = Math.abs(p.cx) < 1e-9 && Math.abs(p.ux) < 1e-9 && Math.abs(p.m10) < 1e-9 && Math.abs(p.m20) < 1e-9 && Math.abs(p.m01) < 1e-9 && Math.abs(p.m02) < 1e-9;
    if (!o.unico && !noMeio) pecas.push(espelhar(p));
    prims.push(...pecas);
    if (o.lista) o.lista.push(...pecas);
    return p;
  };
  /**
   * Elipsoide. Opções: g = gordura que engrossa a peça (múltiplo de t); mus = quanto cresce
   * com m; escalas = peso de m em cada raio; k = dureza; eixos/rot = orientação.
   */
  function E(tipo, centro, raios, o = {}) {
    const gr = o.g ?? (tipo === 'osso' ? 0 : tipo === 'pele' ? 0.3 : 1);
    const g = gr * t;
    const cresce = (o.mus ?? musDe(tipo)) * dm;
    const esc = o.escalas || [1, 1, 1];
    const r = raios.map((v, i) => Math.max(0.003, (v - gr * T_REF) * (1 + esc[i] * cresce) + g));
    const eixos = o.eixos || (o.rot ? eixosDeEuler(o.rot) : null);
    return guardar(elipsoide(centro, r, eixos, dureza(o.k ?? kDe(tipo), g), grupoDe(tipo), papelDe(tipo)), o);
  }
  /** Cone redondo de A (raio ra) até B (raio rb). */
  function C(tipo, a, b, ra, rb, o = {}) {
    const gr = o.g ?? (tipo === 'osso' ? 0 : tipo === 'pele' ? 0.3 : 1);
    const g = gr * t;
    const f = 1 + (o.mus ?? musDe(tipo)) * dm;
    return guardar(cone(a, b, (ra - gr * T_REF) * f + g, (rb - gr * T_REF) * f + g, dureza(o.k ?? kDe(tipo), g), grupoDe(tipo), papelDe(tipo)), o);
  }
  /** Músculo em fuso de A até B: raios [largura, espessura]; "ref" aponta o lado da espessura. */
  function fuso(tipo, a, b, [rl, re], ref, o = {}) {
    const ey = unit(sub(b, a));
    const ez = perpendicular(ref, ey);
    const ex = cruz(ey, ez);
    return E(tipo, vezes(soma(a, b), 0.5), [rl, 0.5 * tamanho(sub(b, a)), re], { escalas: [1, 0, 1], ...o, eixos: [ex, ey, ez] });
  }

  // ── segmentos e tubos ──
  /** Eixos de um segmento de A a B: "eixo" ao longo, "lado" para fora do corpo, "frente". */
  function segmento(a, b, frenteRef = [0, 0, 1]) {
    const eixo = unit(sub(b, a));
    const frente = perpendicular(frenteRef, eixo);
    const lado = cruz(frente, eixo);
    const comp = tamanho(sub(b, a));
    return {
      a,
      b,
      eixo,
      frente,
      lado,
      comp,
      /** ponto a uma fração s do comprimento, deslocado para o lado e para a frente */
      em: (s, lat = 0, fr = 0) => soma(soma(a, vezes(eixo, s * comp)), soma(vezes(lado, lat), vezes(frente, fr))),
    };
  }
  /**
   * Tubo ao longo de um segmento. Cada estação é [s, fora, dentro, frente, trás, extras], com
   * extras = { mus: quanto os raios crescem com m; g: gordura (múltiplo de t) em toda a volta,
   * ou gFora/gDentro/gFrente/gTras; mais: metros somados à frente; cz: centro para a frente }.
   */
  function tuboDe(tipo, seg, estacoes, o = {}) {
    let gMedio = 0;
    const est = estacoes.map(([s, fora, dentro, frente, tras, e = {}]) => {
      const f = 1 + (e.mus ?? o.mus ?? 0.6) * dm;
      const g = e.g ?? o.g ?? 0;
      gMedio += ((e.gFora ?? g) + (e.gFrente ?? g) + (e.gTras ?? g)) / (3 * estacoes.length);
      // as medidas da tabela valem para o atleta de referência (m = 1, t = T_REF)
      const raio = (base, gr) => Math.max(0.004, (base - gr * T_REF) * f + gr * t);
      return {
        s,
        fora: raio(fora, e.gFora ?? g),
        dentro: raio(dentro, e.gDentro ?? e.gFora ?? g),
        frente: raio(frente, e.gFrente ?? g) + (e.mais ?? 0),
        tras: raio(tras, e.gTras ?? g),
        cx: e.cx ?? 0,
        cz: e.cz ?? 0,
      };
    });
    return guardar(tubo(seg.a, seg.b, seg.lado, seg.frente, est, dureza(o.k ?? K_TUBO, gMedio * t), grupoDe(tipo), papelDe(tipo), o), o);
  }

  // ── músculos apoiados na superfície dos tubos ──
  /** Ponto e normal da superfície das peças de "lista" na direção "dir", saindo de "orig" (que fica dentro). */
  function tocar(lista, orig, dir, alcance = 0.5) {
    const dentro = (s) => somaE(lista, orig[0] + dir[0] * s, orig[1] + dir[1] * s, orig[2] + dir[2] * s) > 1;
    // primeira saída do volume, andando de centímetro em centímetro: uma busca direta por
    // bisseção poderia pular o vão entre as pernas e ir parar na pele da outra coxa
    let a = 0;
    let b = alcance;
    for (let s = 0.01; s < alcance; s += 0.01) {
      if (!dentro(s)) {
        b = s;
        break;
      }
      a = s;
    }
    for (let i = 0; i < 12; i++) {
      const s = 0.5 * (a + b);
      if (dentro(s)) a = s;
      else b = s;
    }
    const p = soma(orig, vezes(dir, a));
    let n = [0, 0, 0];
    for (const c of lista) {
      if (p[0] < c.ax0 || p[0] > c.ax1 || p[1] < c.ay0 || p[1] > c.ay1 || p[2] < c.az0 || p[2] > c.az1) continue;
      const e = -c.k * expoente(c, p[0], p[1], p[2]);
      if (e > -CORTE) n = soma(n, vezes([grad[0], grad[1], grad[2]], c.k * Math.exp(Math.min(e, 30))));
    }
    return { p, n: tamanho(n) > 0 ? unit(n) : dir, aoLongo: [0, 1, 0], lista };
  }
  /**
   * Lâmina de músculo deitada numa superfície: raios [largura, altura, espessura].
   *   afunda — quanto do centro fica abaixo da superfície (o resto da espessura é o relevo);
   *   giro   — inclina a lâmina no plano da superfície (graus);
   *   tomba  — levanta a borda de baixo e afunda a de cima (graus): borda de baixo marcada;
   *   gord   — gordura da região (múltiplo de t): quanto mais, menos a lâmina pesa no campo
   *            (o relevo some; a cor do músculo continua no lugar);
   *   g/mais — gordura que a própria lâmina acumula (múltiplo de t / metros), para coxins e mamas;
   *   fixo   — o relevo não some com a gordura; soCor — a lâmina não mexe na forma;
   *   mus    — quanto cresce com m.
   */
  function placa(tipo, toque, [larg, alt, esp], o = {}) {
    const ez = toque.n;
    let ey = perpendicular(toque.aoLongo, ez);
    let ex = cruz(ey, ez);
    if (o.giro) [ex, ey] = girarPar(ex, ey, o.giro);
    let en = ez;
    // Uma lâmina reta apoiada pelo meio numa superfície curva fica com as pontas no ar (viram abas
    // finas). Então ela deita na corda entre a superfície das duas pontas: inclina junto e afunda
    // o que a curva pede.
    let curva = 0;
    if (toque.lista && !o.reta) {
      const d = 0.75 * alt;
      const altura = (sinal) => {
        const orig = soma(soma(toque.p, vezes(ey, sinal * d)), vezes(ez, -FUNDO_DA_SONDA));
        if (somaE(toque.lista, orig[0], orig[1], orig[2]) <= 1) return -FUNDO_DA_SONDA;
        return ponto(sub(tocar(toque.lista, orig, ez, 3 * FUNDO_DA_SONDA).p, toque.p), ez);
      };
      const cima = altura(1);
      const baixo = altura(-1);
      [ey, en] = girarPar(ey, ez, (Math.atan2(cima - baixo, 2 * d) * 180) / Math.PI);
      curva = Math.max(0, -0.5 * (cima + baixo));
    }
    if (o.tomba) [ey, en] = girarPar(ey, en, -o.tomba);
    const x = (o.gord ?? 1) * t;
    const mus = o.mus ?? 1;
    const fm = Math.max(0.3, 1 + 2.2 * mus * dm); // o relevo de um músculo cresce bem mais que a largura
    const extra = (o.g ?? 0) * t + (o.mais ?? 0);
    const afunda = o.afunda ?? 0.5 * esp;
    const e = afunda + Math.max(0, (esp - afunda) * fm) + extra;
    const lado = 1 + 0.35 * mus * dm;
    const centro = sub(toque.p, vezes(ez, afunda + 0.7 * curva));
    const raios = [larg * lado + 0.4 * extra, alt * lado + 0.4 * extra, Math.max(0.004, e)];
    const p = elipsoide(centro, raios, [ex, ey, en], (o.k ?? K_PLACA) / (1 + 15 * (x + extra)), grupoDe(tipo), papelDe(tipo), Math.min(raios[0], raios[1]));
    p.peso = o.soCor ? 0 : (o.forca ?? 1) * (o.fixo ? 1 : relevo(x));
    p.relevo = !o.volume; // "volume": coxim de gordura, que pode crescer à vontade
    p.lamina = true;
    if (o.quadra) p.quadra = o.quadra;
    if (p.relevo && p.peso > 0) fazerLaje(p, Math.min(0.98, (afunda + 0.7 * curva) / raios[2]));
    return guardar(p, o);
  }

  // ═════════════════════════ OS VOLUMES ═════════════════════════
  // gordura visceral: empurra a barriga para a frente (bem mais no padrão masculino)
  const visceral = sx(1.6, 0.7) * Math.max(0, t - 0.004) * (1 + t / 0.02);
  const sobra = Math.max(0, t - T_REF); // gordura além da do atleta de referência

  // ── tronco ──
  // Estações: [altura, meia-largura, frente (z), costas (z), músculo, gordura lado, frente, trás, visceral]
  // Do quadril até a base do pescoço: as três últimas estações são a descida do trapézio.
  const Z_TRONCO = -0.012; // plano do meio do corpo (ombro, quadril)
  const Y0 = 0.84;
  const Y1 = 1.545;
  const tabelaTronco = fem
    ? [
        [0.84, 0.11, 0.032, -0.07, 0.2, 1.2, 0.7, 0.8, 0],
        [0.88, 0.158, 0.056, -0.086, 0.2, 1.7, 1.1, 0.9, 0],
        [0.93, 0.178, 0.074, -0.098, 0.2, 2.0, 1.5, 1.0, 0.1],
        [1.0, 0.165, 0.082, -0.09, 0.2, 1.8, 2.0, 1.2, 0.45],
        [1.06, 0.136, 0.083, -0.08, 0.2, 1.3, 2.1, 1.1, 0.75],
        [1.12, 0.123, 0.083, -0.076, 0.2, 1.1, 2.0, 1.0, 0.85],
        [1.2, 0.128, 0.086, -0.085, 0.3, 1.0, 1.6, 0.9, 0.6],
        [1.27, 0.137, 0.09, -0.098, 0.4, 0.9, 1.0, 0.9, 0.3],
        [1.33, 0.145, 0.094, -0.107, 0.5, 0.9, 0.9, 0.9, 0.1],
        [1.39, 0.151, 0.09, -0.11, 0.5, 0.7, 0.7, 0.8, 0],
        [1.435, 0.156, 0.075, -0.104, 0.5, 0.6, 0.6, 0.8, 0],
        [1.465, 0.143, 0.058, -0.093, 0.5, 0.5, 0.5, 0.7, 0],
        [1.49, 0.104, 0.044, -0.084, 0.5, 0.5, 0.4, 0.7, 0],
        [1.515, 0.074, 0.034, -0.078, 0.5, 0.5, 0.4, 0.6, 0],
        [1.545, 0.054, 0.028, -0.072, 0.4, 0.5, 0.4, 0.6, 0],
      ]
    : [
        [0.84, 0.105, 0.034, -0.07, 0.2, 0.8, 0.6, 0.6, 0],
        [0.88, 0.15, 0.058, -0.086, 0.2, 1.0, 1.0, 0.6, 0],
        [0.93, 0.166, 0.076, -0.098, 0.2, 1.1, 1.8, 0.7, 0.25],
        [1.0, 0.16, 0.085, -0.091, 0.2, 1.75, 2.1, 1.2, 0.75],
        [1.06, 0.147, 0.087, -0.082, 0.2, 2.0, 2.0, 1.4, 0.95],
        [1.12, 0.139, 0.088, -0.079, 0.2, 1.5, 2.0, 1.3, 1.0],
        [1.2, 0.144, 0.092, -0.09, 0.3, 1.2, 1.7, 1.1, 0.8],
        [1.27, 0.154, 0.098, -0.106, 0.45, 1.0, 1.3, 1.0, 0.45],
        [1.33, 0.163, 0.103, -0.118, 0.55, 0.9, 1.0, 0.9, 0.15],
        [1.39, 0.168, 0.097, -0.12, 0.55, 0.8, 0.8, 0.9, 0],
        [1.435, 0.17, 0.08, -0.112, 0.55, 0.6, 0.6, 0.8, 0],
        [1.465, 0.157, 0.062, -0.1, 0.55, 0.5, 0.5, 0.7, 0],
        [1.49, 0.118, 0.046, -0.09, 0.6, 0.5, 0.4, 0.7, 0],
        [1.515, 0.084, 0.036, -0.084, 0.6, 0.5, 0.4, 0.6, 0],
        [1.545, 0.062, 0.03, -0.08, 0.5, 0.5, 0.4, 0.6, 0],
      ];
  const eixoTronco = segmento([0, Y0, Z_TRONCO], [0, Y1, Z_TRONCO]);
  const tronco = []; // peças onde os músculos do tronco são apoiados
  tuboDe(
    'osso',
    eixoTronco,
    tabelaTronco.map(([y, a, zf, zb, mus, gl, gf, gt, v]) => [(y - Y0) / (Y1 - Y0), a + 0.25 * v * visceral, a + 0.25 * v * visceral, zf - Z_TRONCO, Z_TRONCO - zb, { mus, gFora: gl, gFrente: gf, gTras: gt, mais: v * visceral }]),
    { n: 2.35, tampaA: 0.03, tampaB: 0.03, lista: tronco },
  );

  /**
   * Um membro inteiro num tubo só: as estações de cada trecho (frações do trecho) viram
   * estações do tubo, e a dobra da articulação entra como deslocamento do centro da seção.
   */
  function membro(a, meio, b, estA, estB, o) {
    const todo = segmento(a, b);
    const comp1 = tamanho(sub(meio, a));
    const comp2 = tamanho(sub(b, meio));
    const sMeio = ponto(sub(meio, a), todo.eixo) / todo.comp;
    const fora = sub(meio, todo.em(sMeio)); // quanto a articulação sai da linha reta
    const dx = ponto(fora, todo.lado);
    const dz = ponto(fora, todo.frente);
    const est = [];
    for (const [s, ...resto] of estA) {
      const e = { ...(resto[4] || {}), cx: dx * s, cz: dz * s };
      est.push([s * sMeio, resto[0], resto[1], resto[2], resto[3], e]);
    }
    for (const [s, ...resto] of estB) {
      if (s === 0) continue; // a articulação já veio do primeiro trecho
      const e = { ...(resto[4] || {}), cx: dx * (1 - s), cz: dz * (1 - s) };
      est.push([sMeio + s * (1 - sMeio), resto[0], resto[1], resto[2], resto[3], e]);
    }
    tuboDe('osso', todo, est, o);
    return { todo, comp1, comp2 };
  }

  // ── pernas ──
  const afasta = 0.3 * G.coxa * sobra; // coxas mais grossas pedem os pés um pouco mais abertos
  const quadril = [sx(0.088, 0.094), 0.925, -0.006];
  const joelho = [sx(0.098, 0.096) + afasta, 0.505, 0.006];
  const tornozelo = [sx(0.112, 0.106) + afasta, 0.078, -0.032];
  const coxa = segmento(quadril, joelho);
  const canela = segmento(joelho, tornozelo);
  const gC = G.coxa;
  const gP = G.perna;
  const pecasPerna = [];
  const fq = sx(1, 0.97);
  membro(
    quadril,
    joelho,
    tornozelo,
    [
      [0, 0.072 * fq, 0.085, 0.068, 0.092, { mus: 0.4, g: gC, gFrente: 0.3 * gC }],
      [0.12, 0.083 * fq, 0.085, 0.084, 0.094, { mus: 0.5, g: gC, gFrente: 0.6 * gC }],
      [0.25, 0.087 * fq, 0.082, 0.093, 0.092, { mus: 0.7, g: gC }],
      [0.5, 0.078 * fq, 0.072, 0.088, 0.081, { mus: 0.8, g: 0.85 * gC }],
      [0.75, 0.063 * fq, 0.063, 0.072, 0.065, { mus: 0.6, g: 0.6 * gC }],
      [0.92, 0.054, 0.057, 0.062, 0.058, { mus: 0.25, g: 0.4 * gC }],
      [1, 0.051, 0.054, 0.059, 0.056, { mus: 0.15, g: 0.3 * gC }],
    ],
    [
      [0, 0.051, 0.054, 0.059, 0.056, { mus: 0.15, g: 0.5 * gP }],
      [0.1, 0.05, 0.052, 0.052, 0.058, { mus: 0.4, g: 0.7 * gP }],
      [0.2, 0.053, 0.054, 0.049, 0.068, { mus: 0.8, g: gP }],
      [0.3, 0.053, 0.059, 0.048, 0.072, { mus: 0.9, g: gP }],
      [0.5, 0.045, 0.049, 0.043, 0.058, { mus: 0.7, g: gP }],
      [0.75, 0.033, 0.034, 0.037, 0.041, { mus: 0.2, g: 0.5 * gP }],
      [0.9, 0.03, 0.03, 0.035, 0.039, { mus: 0.1, g: 0.3 * gP }],
      [1, 0.034, 0.035, 0.037, 0.044, { mus: 0.1, g: 0.3 * gP }],
    ],
    { tampaA: 0.07, tampaB: 0.04, lista: pecasPerna },
  );
  tronco.push(...pecasPerna);

  // ── braços ──
  const abre = rad(24 + 25 * dm + 430 * sobra); // quanto o braço afasta do tronco
  const ombro = [sx(0.176, 0.162), 1.437, -0.016];
  const cotovelo = soma(ombro, vezes(unit([Math.sin(abre), -Math.cos(abre), -0.03]), 0.305));
  const abreAnte = abre - rad(8);
  const dirAnte = unit([Math.sin(abreAnte), -Math.cos(abreAnte) * Math.cos(rad(13)), Math.sin(rad(13))]);
  const punho = soma(cotovelo, vezes(dirAnte, 0.262));
  const braco = segmento(ombro, cotovelo);
  const ante = segmento(cotovelo, punho);
  const fb = sx(1, 0.84); // braços mais finos na mulher
  const gB = G.braco;
  const gA = G.antebraco;
  const pecasBraco = [];
  membro(
    ombro,
    cotovelo,
    punho,
    [
      [0, 0.047 * fb, 0.044 * fb, 0.05 * fb, 0.048 * fb, { mus: 0.8, g: G.ombro }],
      [0.14, 0.055 * fb, 0.046 * fb, 0.055 * fb, 0.053 * fb, { mus: 0.9, g: G.ombro }],
      [0.36, 0.047 * fb, 0.044 * fb, 0.052 * fb, 0.052 * fb, { mus: 0.9, g: gB }],
      [0.56, 0.043 * fb, 0.043 * fb, 0.056 * fb, 0.052 * fb, { mus: 1, g: gB }],
      [0.8, 0.039 * fb, 0.04 * fb, 0.046 * fb, 0.044 * fb, { mus: 0.6, g: 0.8 * gB }],
      [1, 0.037 * fb, 0.039 * fb, 0.037 * fb, 0.04 * fb, { mus: 0.2, g: 0.4 * gB }],
    ],
    [
      [0, 0.037 * fb, 0.039 * fb, 0.037 * fb, 0.04 * fb, { mus: 0.2, g: gA }],
      [0.2, 0.042 * fb, 0.042 * fb, 0.046 * fb, 0.04 * fb, { mus: 0.8, g: gA }],
      [0.5, 0.035 * fb, 0.035 * fb, 0.04 * fb, 0.035 * fb, { mus: 0.7, g: gA }],
      [0.8, 0.024 * fb, 0.024 * fb, 0.031 * fb, 0.028 * fb, { mus: 0.3, g: 0.6 * gA }],
      [1, 0.02 * fb, 0.02 * fb, 0.028 * fb, 0.026 * fb, { mus: 0.1, g: 0.3 * gA }],
    ],
    { tampaA: 0.05, tampaB: 0.03, lista: pecasBraco },
  );

  // ── pontos de apoio ──
  /** tronco: az em graus, 0 = frente, 90 = lado esquerdo, 180 = costas */
  const naFrente = (x, y) => tocar(tronco, [x, y, Z_TRONCO], [0, 0, 1]);
  const nasCostas = (x, y) => tocar(tronco, [x, y, Z_TRONCO], [0, 0, -1]);
  const noLado = (y, az) => tocar(tronco, [0, y, Z_TRONCO], [Math.sin(rad(az)), 0, Math.cos(rad(az))]);
  /** membro: fração s do segmento e azimute (0 = frente, 90 = fora, 180 = trás, −90 = dentro) */
  const noMembro = (seg, lista, s, az) => {
    const dir = soma(vezes(seg.frente, Math.cos(rad(az))), vezes(seg.lado, Math.sin(rad(az))));
    // só o membro deste lado: com as coxas encostadas, o raio para dentro atravessaria a outra
    return { ...tocar(lista.filter((p) => p.cx > 0), seg.em(s), dir), aoLongo: seg.eixo };
  };

  // ═════════════════════════ TRONCO ═════════════════════════
  // peitoral: porção esternal (a maior), porção clavicular e, com gordura, o coxim que enche
  // a parte de baixo (na mulher, a mama)
  placa('chest', naFrente(0.094, 1.334), [0.064, 0.064, 0.02], { afunda: sx(0.013, 0.017), tomba: 4, gord: G.peito, k: 85, quadra: 3.2 });
  placa('chest', naFrente(0.062, 1.395), [0.052, 0.04, 0.01], { afunda: sx(0.007, 0.009), giro: 10, gord: 0.7, k: 70 });
  if (fem) {
    // mama: uma bolha meio enterrada no tórax (uma lâmina fina ficaria com a borda no ar)
    const apoio = naFrente(0.088, 1.3);
    const ey = perpendicular([0, 1, 0], apoio.n);
    E('chest', sub(apoio.p, vezes(apoio.n, 0.011)), [0.05, 0.054, 0.04], { g: 1.6, mus: 0, k: 85, eixos: [cruz(ey, apoio.n), ey, apoio.n] });
  } else {
    placa('chest', naFrente(0.098, 1.292), [0.055, 0.038, 0.006], {
      afunda: 0.006,
      g: 1.5 * Math.max(0, 1 - 0.006 / Math.max(t, 1e-6)),
      gord: G.peito,
      fixo: true,
      mus: 0,
      k: 80,
    });
  }

  // abdômen: reto abdominal em 4 fileiras por lado
  for (const [y, larg, alt] of [
    [1.238, 0.027, 0.024],
    [1.182, 0.027, 0.024],
    [1.126, 0.027, 0.024],
    [1.04, 0.026, 0.05],
  ]) {
    placa('abdominals', naFrente(0.046, y), [larg, alt, 0.01], { afunda: 0.005, gord: G.barriga, k: 135, forca: sx(1, 0.2), quadra: 3 });
  }

  // oblíquos (o de baixo vira o "pneuzinho" com gordura)
  placa('obliques', noLado(1.13, 62), [0.05, 0.075, 0.011], { afunda: 0.0095, gord: G.flanco, k: 70 });
  placa('obliques', noLado(1.045, 78), [0.045, 0.04, 0.011], { afunda: 0.011, soCor: true });

  // dorsais
  placa('lats', noLado(1.295, 108), [0.055, 0.1, 0.022], { afunda: 0.014, giro: -6, gord: G.costas, k: 85 });
  placa('lats', nasCostas(0.09, 1.185), [0.06, 0.08, 0.012], { afunda: 0.007, giro: 20, gord: G.lombar });

  // meio das costas (infraespinhal, redondos e romboides, sobre a escápula)
  placa('upper_back', nasCostas(0.115, 1.365), [0.05, 0.052, 0.014], { afunda: 0.008, gord: G.costas });

  // trapézio: a descida do pescoço ao ombro, a nuca e o losango no meio das costas
  C('traps', [0.045, 1.508, -0.045], [0.135, 1.455, -0.04], 0.022, 0.018, { g: 0, mus: 0.5 });
  C('traps', [0.022, 1.57, -0.052], [0.03, 1.49, -0.066], 0.016, 0.02, { g: 0, mus: 0.5 });
  placa('traps', nasCostas(0.055, 1.42), [0.06, 0.045, 0.012], { afunda: 0.006, gord: G.costas });
  placa('traps', nasCostas(0.032, 1.31), [0.032, 0.09, 0.011], { afunda: 0.006, giro: -10, gord: G.costas });

  // lombar (eretores da espinha)
  placa('lower_back', nasCostas(0.036, 1.09), [0.028, 0.12, 0.014], { afunda: 0.008, gord: G.lombar });

  // glúteos e abdutores do quadril
  E('glutes', [sx(0.082, 0.088), sx(0.928, 0.932), sx(-0.07, -0.072)], [sx(0.08, 0.085), sx(0.092, 0.094), sx(0.062, 0.064)], { rot: [10, 0, 0], g: 0.7 * G.gluteo, k: 110, escalas: [0.4, 0.4, 1] });
  placa('abductors', noLado(0.995, 100), [0.055, 0.05, 0.016], { afunda: 0.014, gord: G.quadril });
  placa('abductors', noLado(0.955, 62), [0.03, 0.055, 0.012], { afunda: 0.012, soCor: true });

  // assoalho da pelve: fecha o vão entre as coxas (neutro e liso)
  E('pele', [0, 0.872, -0.012], [0.05, 0.04, 0.075], { g: 0.8, k: 100 });
  // púbis: continua a barriga até a virilha pelo meio, então a dobra do alto das coxas
  // desce em "V" dos quadris para o centro em vez de riscar uma linha reta
  E('pele', [0, 0.912, sx(0.034, 0.03)], [0.056, 0.062, 0.034], { g: sx(1.5, 1.3), k: 85, rot: [-12, 0, 0] });

  // ═════════════════════════ CABEÇA E PESCOÇO ═════════════════════════
  // cabeça lisa, sem rosto: um tubo de pé, do queixo ao alto da cabeça.
  // Estações: [altura, meia-largura, frente (z), nuca (z), gordura]
  const YC0 = 1.59;
  const YC1 = 1.712; // a parte mais larga do crânio; dali para cima é a tampa (calota)
  const fc = sx(1, 0.95); // rosto um pouco mais estreito na mulher
  tuboDe(
    'pele',
    segmento([0, YC0, 0], [0, YC1, 0]),
    [
      [1.59, 0.036 * fc, 0.078, 0.014, 0.6],
      [1.61, 0.05 * fc, 0.084, -0.02, 0.6],
      [1.635, 0.061 * fc, 0.088, -0.056, 0.5],
      [1.665, 0.07 * fc, 0.0905, -0.09, 0.3],
      [1.69, 0.0755, 0.091, -0.103, 0.15],
      [1.703, 0.0772, 0.0908, -0.107, 0.1],
      [1.712, 0.0775, 0.0905, -0.108, 0.1],
    ].map(([y, a, zf, zb, g]) => [(y - YC0) / (YC1 - YC0), a, a, 0.5 * (zf - zb), 0.5 * (zf - zb), { g, mus: 0.1, cz: 0.5 * (zf + zb) }]),
    { tampaA: 0.024, tampaB: 0.088, k: K_PELE },
  );
  C('neck', [0, 1.63, -0.02], [0, 1.5, -0.028], sx(0.052, 0.045), sx(0.056, 0.048), { g: G.pescoco, mus: 0.6 });
  fuso('neck', [0.05, 1.622, -0.036], [0.02, 1.482, 0.028], [0.012, 0.01], [0.5, 0, 1], { g: 0.3, relevo: true }); // esternocleidomastóideo

  // ═════════════════════════ BRAÇOS ═════════════════════════
  // deltoide: três cabeças em volta do ombro
  placa('shoulders', noMembro(braco, pecasBraco, 0.17, 0), [0.034 * fb, 0.048, 0.018], { afunda: 0.012, gord: G.ombro });
  placa('shoulders', noMembro(braco, pecasBraco, 0.18, 90), [0.036 * fb, 0.05, 0.018], { afunda: 0.012, gord: G.ombro });
  placa('shoulders', noMembro(braco, pecasBraco, 0.17, 180), [0.034 * fb, 0.046, 0.016], { afunda: 0.011, gord: G.ombro });
  placa('shoulders', noMembro(braco, pecasBraco, 0.02, 90), [0.03 * fb, 0.03, 0.01], { afunda: 0.01, soCor: true }); // alto do ombro: só a cor
  placa('biceps', noMembro(braco, pecasBraco, 0.6, 10), [0.03 * fb, 0.07, 0.016], { afunda: 0.01, gord: gB, forca: 0.7 });
  placa('triceps', noMembro(braco, pecasBraco, 0.5, 178), [0.032 * fb, 0.08, 0.016], { afunda: 0.011, gord: gB * 1.3, forca: 0.6 });
  placa('triceps', noMembro(braco, pecasBraco, 0.42, 115), [0.024 * fb, 0.06, 0.012], { afunda: 0.008, gord: gB, forca: 0.5 });
  E('pele', cotovelo, [0.028 * fb, 0.028 * fb, 0.028 * fb], { g: 0.2, k: 100 }); // cotovelo
  // pregas da axila: o peitoral e o dorsal atravessam do tronco para o braço
  fuso('chest', soma(naFrente(0.12, 1.335).p, [0, 0, -0.012]), braco.em(0.24, -0.012, 0.022), [0.03, 0.018], [0.3, 0, 1], { g: 0.5, relevo: true });
  fuso('lats', soma(noLado(1.31, 135).p, [0, 0, 0.012]), braco.em(0.24, -0.014, -0.022), [0.028, 0.018], [0.3, 0, -1], { g: 0.5, relevo: true });
  // antebraço: extensores por fora e por trás, flexores por dentro e pela frente
  placa('forearms', noMembro(ante, pecasBraco, 0.26, 60), [0.026 * fb, 0.09, 0.012], { afunda: 0.012, soCor: true });
  placa('forearms', noMembro(ante, pecasBraco, 0.3, 150), [0.024 * fb, 0.095, 0.01], { afunda: 0.01, soCor: true });
  placa('forearms', noMembro(ante, pecasBraco, 0.28, -120), [0.026 * fb, 0.095, 0.012], { afunda: 0.012, soCor: true });
  placa('forearms', noMembro(ante, pecasBraco, 0.32, -30), [0.024 * fb, 0.095, 0.01], { afunda: 0.01, soCor: true });

  // punho e mão: palma de frente para a coxa, polegar para a frente, dedos levemente fechados
  const fm = sx(1, 0.9);
  const noAnte = (tipo, [s, lat, fr], raios, o = {}) => E(tipo, ante.em(s, lat, fr), raios, { ...o, eixos: [ante.lado, ante.eixo, ante.frente] });
  noAnte('pele', [1, 0, 0], [0.018 * fb, 0.03, 0.026 * fb], { g: 0.15 }); // punho
  noAnte('pele', [1.2, 0, 0.002], [0.017 * fm, 0.052 * fm, 0.042 * fm], { g: 0.1 }); // palma
  noAnte('pele', [1.5, -0.008, 0], [0.0175 * fm, 0.05 * fm, 0.036 * fm], { g: 0.08 }); // dedos (grossos de propósito: borda fina serrilha na grade)
  C('pele', ante.em(1.11, -0.002, 0.03), ante.em(1.37, -0.014, 0.058), 0.0135 * fm, 0.0105 * fm, { g: 0.1 }); // polegar

  // ═════════════════════════ PERNAS ═════════════════════════
  placa('quadriceps', noMembro(coxa, pecasPerna, 0.45, 5), [0.036, 0.13, 0.018], { afunda: 0.012, gord: gC, forca: 0.6 }); // reto femoral
  placa('quadriceps', noMembro(coxa, pecasPerna, 0.5, 62), [0.04, 0.14, 0.018], { afunda: 0.013, gord: gC * sx(1, 1.2), forca: 0.6 }); // vasto lateral
  placa('quadriceps', noMembro(coxa, pecasPerna, 0.8, -48), [0.032, 0.06, 0.016], { afunda: 0.009, gord: gC * 0.8, forca: 0.7 }); // vasto medial
  placa('hamstrings', noMembro(coxa, pecasPerna, 0.5, 155), [0.036, 0.13, 0.016], { afunda: 0.011, gord: gC, forca: 0.5 });
  placa('hamstrings', noMembro(coxa, pecasPerna, 0.48, -158), [0.036, 0.13, 0.016], { afunda: 0.011, gord: gC, forca: 0.5 });
  placa('adductors', noMembro(coxa, pecasPerna, 0.2, -95), [0.045, 0.09, 0.016], { afunda: 0.014, gord: gC * 1.2, forca: 0.4 });
  placa('adductors', noMembro(coxa, pecasPerna, 0.48, -105), [0.03, 0.1, 0.012], { afunda: 0.01, gord: gC, forca: 0.4 });
  E('pele', joelho, [0.04, 0.04, 0.042], { g: 0.25, k: 100 }); // joelho
  placa('pele', noMembro(coxa, pecasPerna, 0.985, 0), [0.026, 0.03, 0.014], { afunda: 0.008, fixo: true, mus: 0, gord: 0.4 * gC }); // patela

  placa('calves', noMembro(canela, pecasPerna, 0.24, -152), [0.032, 0.06, 0.016], { afunda: 0.011, gord: gP, forca: 0.6 }); // gastrocnêmio medial
  placa('calves', noMembro(canela, pecasPerna, 0.2, 150), [0.03, 0.055, 0.014], { afunda: 0.01, gord: gP, forca: 0.6 }); // gastrocnêmio lateral
  placa('calves', noMembro(canela, pecasPerna, 0.5, 180), [0.036, 0.07, 0.01], { afunda: 0.01, soCor: true }); // sóleo: só a cor
  placa('pele', noMembro(canela, pecasPerna, 0.4, 8), [0.024, 0.15, 0.008], { afunda: 0.008, soCor: true }); // canela (tíbia): mantém a frente da perna neutra
  E('pele', tornozelo, [0.028, 0.028, 0.034], { g: 0.15 }); // tornozelo

  // pé: pontas um pouco para fora
  const abrePe = rad(9);
  const pf = [Math.sin(abrePe), 0, Math.cos(abrePe)]; // para a frente do pé
  const pl = [Math.cos(abrePe), 0, -Math.sin(abrePe)]; // para o lado de fora
  const noPe = (frente, y, lado = 0) => [tornozelo[0] + pf[0] * frente + pl[0] * lado, y, tornozelo[2] + pf[2] * frente + pl[2] * lado];
  const eixosPe = (queda) => {
    const c = Math.cos(rad(queda));
    const s = Math.sin(rad(queda));
    return [pl, [pf[0] * s, c, pf[2] * s], [pf[0] * c, -s, pf[2] * c]];
  };
  E('pele', noPe(-0.03, 0.036), [0.03, 0.036, 0.04], { g: 0.15, eixos: eixosPe(0) }); // calcanhar
  E('pele', noPe(0.05, 0.046, 0.003), [0.038, 0.034, 0.08], { g: 0.2, eixos: eixosPe(15) }); // peito do pé
  E('pele', noPe(0.125, 0.023, 0.006), [0.047, 0.022, 0.055], { g: 0.12, eixos: eixosPe(4) }); // antepé
  E('pele', noPe(0.172, 0.016, 0.004), [0.043, 0.016, 0.027], { g: 0.08, eixos: eixosPe(0) }); // dedos

  // Debaixo de gordura o relevo dos músculos some: o teto do relevo (quanto uma lâmina consegue
  // estufar a pele) cai com a espessura da camada — inteiro até uns 5 mm, um terço com 17 mm.
  prims.teto = Math.max(0.03, TETO_RELEVO / (1 + (Math.max(0, t - 0.005) / 0.009) ** 2));
  return prims;
}

// ───────────────────── do peso à forma ─────────────────────

const DENSIDADE_MAGRA = 1100; // kg/m³
const DENSIDADE_GORDURA = 900;
const PASSO_VOLUME = 0.025; // grade grossa usada para medir volume

/**
 * Raiz de f (crescente) em [a, b] pelo método da secante, a partir de um chute e de uma
 * inclinação estimada; para em |f| < tol. É um gerador: devolve o controle depois de cada
 * avaliação de f (cada uma monta e mede um boneco inteiro).
 */
function* raiz(f, a, b, tol, chute, inclinacao) {
  const lim = (x) => Math.min(b, Math.max(a, x));
  let x0 = lim(chute);
  let f0 = f(x0);
  yield;
  if (Math.abs(f0) < tol) return x0;
  let x1 = lim(x0 - f0 / inclinacao);
  if (x1 === x0) return x0; // o alvo está fora do intervalo
  let f1 = f(x1);
  yield;
  for (let i = 0; i < 10 && Math.abs(f1) >= tol; i++) {
    const d = (f1 - f0) / (x1 - x0);
    const x2 = lim(x1 - f1 / (d > 0.2 * inclinacao ? d : inclinacao));
    if (x2 === x1) break;
    x0 = x1;
    f0 = f1;
    x1 = x2;
    f1 = f(x2);
    yield;
  }
  return x1;
}

/** A grade grossa do ajuste mede uns 2% a mais que a malha final; o alvo é corrigido por isso. */
const REGUA_GROSSA = 1.019;

// Volume aproximado do boneco (litros, na régua grossa), só para o primeiro chute do ajuste —
// se as tabelas de anatomia mudarem, o ajuste continua certo, só gasta uma ou duas medidas a mais:
//   sem gordura:   v1 + s·(m − 1) + q·(m − 1)²
//   camada de gordura de t milímetros:   t·(a0 + a1·t + a2·t²)·(1 + 0,28·(m − 1))
const CHUTE = {
  m: { v1: 63.99, s: 55.25, q: 14.25, a: [1.259, 0.01298, 0.0001627] },
  f: { v1: 58.08, s: 47.7, q: 10.4, a: [1.416, 0.006647, 0.0001688] },
};

const medidasFeitas = new Map(); // últimos ajustes, para não refazer a conta de quem já passou por aqui

/**
 * Acha a escala muscular m e a espessura de gordura t que fazem o boneco ter o volume da pessoa.
 * Gerador: devolve o controle entre uma medida de volume e outra.
 * @param {{sexo: 'm'|'f', alturaCm: number, pesoKg: number, bf: number}} pessoa
 */
export function* medidasEmPassos({ sexo, alturaCm, pesoKg, bf }) {
  const chave = `${sexo}|${alturaCm}|${pesoKg}|${bf}`;
  const feita = medidasFeitas.get(chave);
  if (feita) return { ...feita };

  const escala = alturaCm / (ALTURA_BASE * 100);
  const peso = pesoKg / escala ** 3; // massa da pessoa "esticada" para 1,80 m
  const gordura = peso * bf;
  const magra = peso - gordura;
  // gordura que não aparece (órgãos, medula…): com só ela, a camada sob a pele é zero
  const essencial = Math.min(gordura, (sexo === 'f' ? 0.1 : 0.04) * peso);
  // em quem tem muita gordura, parte da massa "magra" é sustentação dela e não músculo
  const excesso = Math.max(0, gordura - (sexo === 'f' ? 27 : 18));
  const volMagro = (magra - 0.2 * excesso) / DENSIDADE_MAGRA + essencial / DENSIDADE_GORDURA;
  const volTotal = magra / DENSIDADE_MAGRA + gordura / DENSIDADE_GORDURA;

  const tol = 0.0004; // 0,4 L
  const c = CHUTE[sexo];
  const alvoMagro = REGUA_GROSSA * volMagro;
  const alvoTotal = REGUA_GROSSA * volTotal;

  // músculo: chute pela parábola, depois secante medindo o boneco de verdade
  const disc = c.s * c.s + 4 * c.q * (alvoMagro * 1000 - c.v1);
  const m0 = disc > 0 ? 1 + (-c.s + Math.sqrt(disc)) / (2 * c.q) : 0.72;
  const m = yield* raiz((x) => medirVolume(montarCorpo(sexo, x, 0), PASSO_VOLUME) - alvoMagro, 0.72, 1.6, tol, m0, (c.s + 2 * c.q * (Math.max(0.72, m0) - 1)) / 1000);

  // gordura: Newton no polinômio de chute, depois secante
  const litros = Math.max(0, (alvoTotal - alvoMagro) * 1000);
  const fm = 1 + 0.28 * (m - 1);
  let mm = litros / (c.a[0] * fm);
  let inclinacao = c.a[0] * fm;
  for (let i = 0; i < 8; i++) {
    inclinacao = (c.a[0] + 2 * c.a[1] * mm + 3 * c.a[2] * mm * mm) * fm;
    mm -= (mm * (c.a[0] + c.a[1] * mm + c.a[2] * mm * mm) * fm - litros) / inclinacao;
  }
  // (litros por milímetro e m³ por metro são o mesmo número)
  const t = yield* raiz((x) => medirVolume(montarCorpo(sexo, m, x), PASSO_VOLUME) - alvoTotal, 0, 0.07, tol, mm / 1000, inclinacao);

  const medidas = { m, t, escala, volumeAlvo: volTotal, volumeMagro: volMagro };
  if (medidasFeitas.size >= 32) medidasFeitas.delete(medidasFeitas.keys().next().value);
  medidasFeitas.set(chave, medidas);
  return { ...medidas };
}

/** O mesmo ajuste, de uma vez só. */
export function resolverMedidas(pessoa) {
  const it = medidasEmPassos(pessoa);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

// ───────────────────────── tudo junto ─────────────────────────

/** Valores padrão e limites dos dados da pessoa. */
export function normalizarPessoa(p = {}) {
  // dado ausente (undefined, null, '', texto que não é número) → valor padrão; fora da faixa → limite
  const lim = (v, a, b, padrao) => {
    const n = v == null || v === '' || typeof v === 'boolean' ? NaN : +v;
    return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : padrao;
  };
  const sexo = p.sexo === 'f' ? 'f' : 'm';
  return {
    sexo,
    alturaCm: lim(p.alturaCm, 130, 220, 175),
    pesoKg: lim(p.pesoKg, 35, 250, 75),
    // gordura em fração (0,27); um valor acima de 1 só pode ser porcentagem (27) e é lido assim
    bf: lim(+p.bf > 1 ? +p.bf / 100 : p.bf, 0.03, 0.6, sexo === 'f' ? 0.28 : 0.2),
  };
}

/**
 * Gera a malha do corpo da pessoa, em passos (gerador; ver malha.js).
 * @param {{sexo?: 'm'|'f', alturaCm?: number, pesoKg?: number, bf?: number}} pessoa
 * @param {{passo?: number}} opcoes passo da grade (m, no espaço normalizado)
 */
export function* corpoEmPassos(pessoa, opcoes = {}) {
  const t0 = performance.now();
  const dados = normalizarPessoa(pessoa);
  const medidas = yield* medidasEmPassos(dados);
  const tAjuste = performance.now() - t0;
  yield;
  const prims = montarCorpo(dados.sexo, medidas.m, medidas.t);
  const malha = yield* malhaEmPassos(prims, GRUPOS.length, opcoes);
  malha.pessoa = dados;
  malha.medidas = medidas;
  malha.primitivas = prims.length;
  malha.tempos.ajuste = tAjuste;
  malha.tempos.total = performance.now() - t0;
  return malha;
}

/** Gera a malha do corpo de uma vez só. */
export function gerarCorpo(pessoa, opcoes) {
  const it = corpoEmPassos(pessoa, opcoes);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

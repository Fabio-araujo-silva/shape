// Do campo implícito à malha de triângulos.
//
// 1. carimba as primitivas numa grade regular (só a metade x ≥ 0; a outra é espelho);
// 2. marching cubes na grade → vértices compartilhados + triângulos (malha fechada);
// 3. em cada vértice, avalia as primitivas vizinhas para tirar a normal exata do campo
//    e os pesos dos grupos musculares (os 3 grupos mais fortes do ponto);
// 4. oclusão "assada" por vértice: quanto há de corpo logo à frente da normal (dobras escurecem).
//
// Tudo em JavaScript puro. `malhaEmPassos` é um gerador: quem chama pode fatiar o trabalho
// (um pedaço por vez, sem travar a tela) ou rodar direto com `gerarMalha`.

import { TRIANGULOS, ARESTAS } from './tabelas.js';
import {
  CORTE,
  ESTRUTURA,
  FORA,
  amostrar,
  caixaDe,
  campoDoChao,
  carimbar,
  criarGrade,
  criarIndice,
  expoente,
  fecharGrade,
  grad, tetoDe } from './campo.js';

/** Marca de "nenhum grupo" nas 3 vagas de grupo de cada vértice. */
export const SEM_GRUPO = 255;

/** Quão rápido o peso de um músculo cai com a distância (1/m): define a largura das bordas de cor. */
const K_COR = 90;
/** Músculos além desta distância do ponto não entram na disputa de cor. */
const ALCANCE_COR = 0.05;
const EPS_COR = Math.exp(-K_COR * ALCANCE_COR);
/** Peso do "nenhum músculo": faz a cor de um músculo sumir aos poucos ao se afastar dele (meia força a 2 cm). */
const FUNDO_COR = Math.exp(-K_COR * 0.022) - EPS_COR;

const EPS = Math.exp(-CORTE);

const agora = () => performance.now();

/**
 * Gera a malha em passos. Cada `yield` é um bom ponto para devolver o controle à tela.
 * @param {object[]} prims primitivas do corpo (ver campo.js)
 * @param {number} numGrupos quantidade de grupos musculares (índices 0..numGrupos−1)
 * @param {{passo?: number}} opcoes passo da grade em metros
 */
export function* malhaEmPassos(prims, numGrupos, opcoes = {}) {
  const passo = opcoes.passo ?? 0.0125;
  const tempos = {};
  let t = agora();

  // 1. campo na grade
  const grade = criarGrade(caixaDe(prims), passo, true);
  grade.teto = tetoDe(prims);
  for (let i = 0; i < prims.length; i++) {
    carimbar(grade, prims[i]);
    if ((i & 15) === 15) yield;
  }
  fecharGrade(grade);
  tempos.campo = agora() - t;
  t = agora();
  yield;

  // 2. marching cubes
  const mc = yield* marchar(grade);
  tempos.cubos = agora() - t;
  t = agora();
  yield;

  // 3. normais e pesos dos grupos
  const n = mc.vertices;
  const posicoes = mc.posicoes;
  const normais = new Float32Array(3 * n);
  const grupos = new Uint8Array(3 * n).fill(SEM_GRUPO);
  const pesos = new Uint8Array(3 * n);
  const dureza = new Float32Array(n);
  const indice = criarIndice(prims, 0.05, ALCANCE_COR);
  const acumulado = new Float64Array(numGrupos + 1);
  const LOTE = 3000;
  for (let ini = 0; ini < n; ini += LOTE) {
    atributos(prims, indice, posicoes, normais, grupos, pesos, dureza, acumulado, numGrupos, ini, Math.min(n, ini + LOTE), passo);
    yield;
  }
  tempos.vertices = agora() - t;
  t = agora();

  // 4. oclusão
  const oclusao = new Uint8Array(n);
  for (let ini = 0; ini < n; ini += 2 * LOTE) {
    ocluir(grade, posicoes, normais, dureza, oclusao, ini, Math.min(n, ini + 2 * LOTE));
    yield;
  }
  suavizar(oclusao, mc.indices, n, 2);
  tempos.oclusao = agora() - t;

  // medidas da malha
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  let raio2 = 0;
  for (let v = 0; v < 3 * n; v += 3) {
    const x = posicoes[v];
    const y = posicoes[v + 1];
    const z = posicoes[v + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
    const r2 = x * x + z * z;
    if (r2 > raio2) raio2 = r2;
  }

  return {
    posicoes,
    normais,
    indices: mc.indices,
    grupos,
    pesos,
    oclusao,
    vertices: n,
    triangulos: mc.indices.length / 3,
    limites: { min: [x0, y0, z0], max: [x1, y1, z1], raio: Math.sqrt(raio2) },
    volume: volumeDe(posicoes, mc.indices),
    grade: { nx: grade.nx, ny: grade.ny, nz: grade.nz, passo },
    tempos,
  };
}

/** Roda `malhaEmPassos` de uma vez só. */
export function gerarMalha(prims, numGrupos, opcoes) {
  const it = malhaEmPassos(prims, numGrupos, opcoes);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

// ───────────────────────── marching cubes ─────────────────────────

function* marchar(g) {
  const { nx, ny, nz, dados: d, passo: h } = g;
  const nxy = nx * ny;
  let pos = new Float32Array(3 * 20000);
  let nPos = 0;
  let idx = new Uint32Array(3 * 40000);
  let nIdx = 0;

  // Vértices já criados em cada aresta da grade, para compartilhar entre cubos vizinhos.
  // Arestas em x e em y: uma camada para o plano z e outra para o plano z+1; arestas em z: uma camada.
  let ax0 = new Int32Array(nxy);
  let ax1 = new Int32Array(nxy).fill(-1);
  let ay0 = new Int32Array(nxy);
  let ay1 = new Int32Array(nxy).fill(-1);
  const az = new Int32Array(nxy);
  const v = new Int32Array(12);

  // cria (ou reaproveita) o vértice na aresta que sai do nó (i, j, l) na direção `eixo`
  const vertice = (cache, i, j, l, eixo, fa, fb) => {
    const c = j * nx + i;
    let n = cache[c];
    if (n >= 0) return n;
    n = nPos++;
    if (3 * nPos > pos.length) {
      const maior = new Float32Array(pos.length * 2);
      maior.set(pos);
      pos = maior;
    }
    const t = fa / (fa - fb);
    pos[3 * n] = g.x0 + (i + (eixo === 0 ? t : 0)) * h;
    pos[3 * n + 1] = g.y0 + (j + (eixo === 1 ? t : 0)) * h;
    pos[3 * n + 2] = g.z0 + (l + (eixo === 2 ? t : 0)) * h;
    cache[c] = n;
    return n;
  };

  for (let l = 0; l < nz - 1; l++) {
    let troca = ax0;
    ax0 = ax1;
    ax1 = troca;
    ax1.fill(-1);
    troca = ay0;
    ay0 = ay1;
    ay1 = troca;
    ay1.fill(-1);
    az.fill(-1);
    for (let j = 0; j < ny - 1; j++) {
      let n = (l * ny + j) * nx;
      for (let i = 0; i < nx - 1; i++, n++) {
        const f0 = d[n];
        const f1 = d[n + 1];
        const f2 = d[n + nx + 1];
        const f3 = d[n + nx];
        const f4 = d[n + nxy];
        const f5 = d[n + nxy + 1];
        const f6 = d[n + nxy + nx + 1];
        const f7 = d[n + nxy + nx];
        let caso = 0;
        if (f0 < 0) caso |= 1;
        if (f1 < 0) caso |= 2;
        if (f2 < 0) caso |= 4;
        if (f3 < 0) caso |= 8;
        if (f4 < 0) caso |= 16;
        if (f5 < 0) caso |= 32;
        if (f6 < 0) caso |= 64;
        if (f7 < 0) caso |= 128;
        if (caso === 0 || caso === 255) continue;
        const m = ARESTAS[caso];
        if (m & 1) v[0] = vertice(ax0, i, j, l, 0, f0, f1);
        if (m & 2) v[1] = vertice(ay0, i + 1, j, l, 1, f1, f2);
        if (m & 4) v[2] = vertice(ax0, i, j + 1, l, 0, f3, f2);
        if (m & 8) v[3] = vertice(ay0, i, j, l, 1, f0, f3);
        if (m & 16) v[4] = vertice(ax1, i, j, l + 1, 0, f4, f5);
        if (m & 32) v[5] = vertice(ay1, i + 1, j, l + 1, 1, f5, f6);
        if (m & 64) v[6] = vertice(ax1, i, j + 1, l + 1, 0, f7, f6);
        if (m & 128) v[7] = vertice(ay1, i, j, l + 1, 1, f4, f7);
        if (m & 256) v[8] = vertice(az, i, j, l, 2, f0, f4);
        if (m & 512) v[9] = vertice(az, i + 1, j, l, 2, f1, f5);
        if (m & 1024) v[10] = vertice(az, i + 1, j + 1, l, 2, f2, f6);
        if (m & 2048) v[11] = vertice(az, i, j + 1, l, 2, f3, f7);
        for (let q = caso * 16; TRIANGULOS[q] >= 0; q += 3) {
          if (nIdx + 3 > idx.length) {
            const maior = new Uint32Array(idx.length * 2);
            maior.set(idx);
            idx = maior;
          }
          // a tabela gira os triângulos olhando para dentro; aqui a ordem é invertida (face para fora)
          idx[nIdx++] = v[TRIANGULOS[q]];
          idx[nIdx++] = v[TRIANGULOS[q + 2]];
          idx[nIdx++] = v[TRIANGULOS[q + 1]];
        }
      }
    }
    if ((l & 7) === 7) yield;
  }
  return { posicoes: pos.slice(0, 3 * nPos), indices: idx.slice(0, nIdx), vertices: nPos };
}

// ─────────────────── normais e pesos dos músculos ───────────────────

function atributos(prims, ind, pos, nor, grupos, pesos, dureza, acc, numGrupos, ini, fim, passo) {
  const { celula, inicio, itens } = ind;
  const icel = 1 / celula;
  const limite = 0.5 * passo;
  const teto = tetoDe(prims);
  for (let n = ini; n < fim; n++) {
    let x = pos[3 * n];
    let y = pos[3 * n + 1];
    let z = pos[3 * n + 2];
    let e = 0;
    let gx = 0;
    let gy = 0;
    let gz = 0;
    // soma e gradiente das peças de relevo (entram saturados: ver TETO_RELEVO em campo.js)
    let r = 0;
    let rx = 0;
    let ry = 0;
    let rz = 0;
    // duas voltas: a primeira encosta o vértice na superfície exata (um passo de Newton),
    // a segunda mede normal e pesos no lugar final
    for (let volta = 0; volta < 2; volta++) {
      const ci = Math.floor((x - ind.x0) * icel);
      const cj = Math.floor((y - ind.y0) * icel);
      const cl = Math.floor((z - ind.z0) * icel);
      const cel = (cl * ind.ny + cj) * ind.nx + ci;
      e = 0;
      gx = 0;
      gy = 0;
      gz = 0;
      r = 0;
      rx = 0;
      ry = 0;
      rz = 0;
      if (volta === 1) acc.fill(0);
      for (let q = inicio[cel]; q < inicio[cel + 1]; q++) {
        const p = prims[itens[q]];
        const dentro = x >= p.ax0 && x <= p.ax1 && y >= p.ay0 && y <= p.ay1 && z >= p.az0 && z <= p.az1;
        if (!dentro) {
          // fora do alcance da forma: só interessa se ainda estiver no alcance da cor
          const m = ALCANCE_COR;
          if (volta === 0 || p.papel === ESTRUTURA || x < p.x0 - m || x > p.x1 + m || y < p.y0 - m || y > p.y1 + m || z < p.z0 - m || z > p.z1 + m) continue;
        }
        const a = -p.k * expoente(p, x, y, z);
        const dist = grad[3];
        if (dentro && a > -CORTE && p.peso > 0) {
          const ex = Math.exp(a > 30 ? 30 : a);
          const w = p.peso * p.k * ex;
          if (p.relevo) {
            r += p.peso * (ex - EPS);
            rx += w * grad[0];
            ry += w * grad[1];
            rz += w * grad[2];
          } else {
            e += p.peso * (ex - EPS);
            gx += w * grad[0];
            gy += w * grad[1];
            gz += w * grad[2];
          }
        }
        if (volta === 1 && p.papel !== ESTRUTURA && dist < ALCANCE_COR) {
          acc[p.grupo < 0 ? numGrupos : p.grupo] += Math.exp(-K_COR * (dist < -0.02 ? -0.02 : dist)) - EPS_COR;
        }
      }
      if (r > 0 && e > 0) {
        // E = e + T·e·(1 − exp(−u)), u = r/(T·e): derivadas em relação a e e a r
        const u = r / (teto * e);
        const eu = Math.exp(-u);
        const de = 1 + teto * (1 - eu - u * eu);
        gx = gx * de + rx * eu;
        gy = gy * de + ry * eu;
        gz = gz * de + rz * eu;
        e += teto * e * (1 - eu);
      }
      const gl = Math.sqrt(gx * gx + gy * gy + gz * gz);
      if (volta === 0) {
        if (e > 0 && gl > 0 && -Math.log(e) > campoDoChao(y)) {
          // F = −ln E; |∇F| = |G|/E → deslocamento = F·E/|G| ao longo da normal
          let passoN = (-Math.log(e) * e) / gl;
          if (passoN > limite) passoN = limite;
          else if (passoN < -limite) passoN = -limite;
          const il = 1 / gl;
          x -= passoN * gx * il;
          y -= passoN * gy * il;
          z -= passoN * gz * il;
        }
        continue;
      }
      pos[3 * n] = x;
      pos[3 * n + 1] = y;
      pos[3 * n + 2] = z;
      if (!(e > 0) || !(gl > 0) || -Math.log(e) < campoDoChao(y) - 1e-3) {
        // vértice da sola (o corte do chão venceu)
        nor[3 * n] = 0;
        nor[3 * n + 1] = -1;
        nor[3 * n + 2] = 0;
        dureza[n] = 100;
      } else {
        const il = 1 / gl;
        nor[3 * n] = gx * il;
        nor[3 * n + 1] = gy * il;
        nor[3 * n + 2] = gz * il;
        dureza[n] = gl / e;
      }
    }

    // os 3 grupos mais fortes do ponto (a "pele" neutra entra na conta, mas não ocupa vaga)
    let total = 0;
    for (let q = 0; q <= numGrupos; q++) total += acc[q];
    if (total <= 0) continue;
    let g1 = -1;
    let g2 = -1;
    let g3 = -1;
    let w1 = 0;
    let w2 = 0;
    let w3 = 0;
    for (let q = 0; q < numGrupos; q++) {
      const w = acc[q];
      if (w <= 0) continue;
      if (w > w1) {
        g3 = g2;
        w3 = w2;
        g2 = g1;
        w2 = w1;
        g1 = q;
        w1 = w;
      } else if (w > w2) {
        g3 = g2;
        w3 = w2;
        g2 = q;
        w2 = w;
      } else if (w > w3) {
        g3 = q;
        w3 = w;
      }
    }
    const esc = (255 * (1 + FUNDO_COR)) / (total + FUNDO_COR);
    if (g1 >= 0) {
      grupos[3 * n] = g1;
      pesos[3 * n] = Math.min(255, Math.round(w1 * esc));
    }
    if (g2 >= 0) {
      grupos[3 * n + 1] = g2;
      pesos[3 * n + 1] = Math.min(255, Math.round(w2 * esc));
    }
    if (g3 >= 0) {
      grupos[3 * n + 2] = g3;
      pesos[3 * n + 2] = Math.min(255, Math.round(w3 * esc));
    }
  }
}

// ───────────────────────────── oclusão ─────────────────────────────

/** Distâncias (m) ao longo da normal em que a oclusão olha, e o peso de cada olhada. */
const OC_DIST = [0.012, 0.025, 0.045, 0.075, 0.115];
const OC_PESO = [1, 0.85, 0.7, 0.5, 0.35];
const OC_SOMA = OC_PESO.reduce((a, b) => a + b, 0);

function ocluir(g, pos, nor, dureza, oc, ini, fim) {
  for (let n = ini; n < fim; n++) {
    const x = pos[3 * n];
    const y = pos[3 * n + 1];
    const z = pos[3 * n + 2];
    const nx = nor[3 * n];
    const ny = nor[3 * n + 1];
    const nz = nor[3 * n + 2];
    const k = Math.min(260, Math.max(40, dureza[n]));
    let soma = 0;
    for (let q = 0; q < OC_DIST.length; q++) {
      const hq = OC_DIST[q];
      const f = amostrar(g, x + nx * hq, y + ny * hq, z + nz * hq);
      if (f >= FORA) continue;
      // ocupação suave: 0,5 na pele, →1 dentro; desconta o que uma superfície plana já daria
      const s = 1 / (1 + Math.exp(f));
      const plano = 1 / (1 + Math.exp(k * hq));
      const o = (s - plano) / (0.5 - plano);
      soma += OC_PESO[q] * (o > 1 ? 1 : o > 0 ? o : 0);
    }
    oc[n] = Math.round(255 * (1 - soma / OC_SOMA));
  }
}

/** Média com os vizinhos da malha, para a oclusão não ficar granulada. */
function suavizar(oc, idx, n, voltas) {
  const soma = new Float32Array(n);
  const cont = new Uint16Array(n);
  for (let v = 0; v < voltas; v++) {
    soma.fill(0);
    cont.fill(0);
    for (let q = 0; q < idx.length; q += 3) {
      const a = idx[q];
      const b = idx[q + 1];
      const c = idx[q + 2];
      soma[a] += oc[b] + oc[c];
      soma[b] += oc[a] + oc[c];
      soma[c] += oc[a] + oc[b];
      cont[a] += 2;
      cont[b] += 2;
      cont[c] += 2;
    }
    for (let q = 0; q < n; q++) if (cont[q]) oc[q] = Math.round(0.4 * oc[q] + (0.6 * soma[q]) / cont[q]);
  }
}

/** Volume (m³) de uma malha fechada, pela soma dos tetraedros com a origem. */
export function volumeDe(pos, idx) {
  let v = 0;
  for (let q = 0; q < idx.length; q += 3) {
    const a = 3 * idx[q];
    const b = 3 * idx[q + 1];
    const c = 3 * idx[q + 2];
    v +=
      pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) +
      pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) +
      pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  return v / 6;
}

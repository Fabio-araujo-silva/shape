// Teste de lógica do corpo 3D, sem WebGL: a malha gerada tem de ser fechada, sem NaN, com os 18
// grupos musculares no lugar e com o volume que o peso e a gordura pedem.
//
//   node --test testes/corpo3d.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { GRUPOS, gerarCorpo, corpoEmPassos, normalizarPessoa, resolverMedidas } from '../web/corpo3d/corpo.js';
import { SEM_GRUPO } from '../web/corpo3d/malha.js';
import { corDaAtivacao, paraOklab } from '../web/corpo3d/cores.js';

const IDS = ['chest', 'shoulders', 'biceps', 'triceps', 'forearms', 'abdominals', 'obliques', 'lats', 'upper_back', 'traps', 'lower_back', 'glutes', 'quadriceps', 'hamstrings', 'calves', 'abductors', 'adductors', 'neck'];

const CORPOS = [
  { sexo: 'm', alturaCm: 176, pesoKg: 96, bf: 0.28 },
  { sexo: 'm', alturaCm: 176, pesoKg: 76, bf: 0.12 },
  { sexo: 'm', alturaCm: 176, pesoKg: 96, bf: 0.38 },
  { sexo: 'f', alturaCm: 165, pesoKg: 62, bf: 0.26 },
  { sexo: 'm', alturaCm: 168, pesoKg: 52, bf: 0.06 },
  { sexo: 'f', alturaCm: 172, pesoKg: 118, bf: 0.46 },
];
const nome = (c) => `${c.sexo} ${c.alturaCm} cm ${c.pesoKg} kg ${Math.round(c.bf * 100)}%`;
const malhas = new Map();
const malhaDe = (c) => {
  if (!malhas.has(c)) malhas.set(c, gerarCorpo(c));
  return malhas.get(c);
};

/** Média de uma coordenada (0 = x em módulo, 1 = y, 2 = z) dos vértices dominados por cada grupo. */
function centros(m) {
  const soma = GRUPOS.map(() => [0, 0, 0, 0]);
  for (let n = 0; n < m.vertices; n++) {
    const g = m.grupos[3 * n];
    if (g === SEM_GRUPO || m.pesos[3 * n] < 128) continue;
    soma[g][0] += Math.abs(m.posicoes[3 * n]);
    soma[g][1] += m.posicoes[3 * n + 1];
    soma[g][2] += m.posicoes[3 * n + 2];
    soma[g][3]++;
  }
  return Object.fromEntries(GRUPOS.map((g, i) => [g.id, { x: soma[i][0] / soma[i][3], y: soma[i][1] / soma[i][3], z: soma[i][2] / soma[i][3], n: soma[i][3] }]));
}

test('os 18 grupos têm os ids combinados e nomes em português', () => {
  assert.deepEqual(GRUPOS.map((g) => g.id), IDS);
  for (const g of GRUPOS) assert.ok(typeof g.nome === 'string' && g.nome.length > 2, g.id);
});

for (const c of CORPOS) {
  test(`malha fechada e sem NaN — ${nome(c)}`, () => {
    const m = malhaDe(c);
    const { posicoes: p, normais: nor, indices: idx } = m;
    assert.equal(p.length, 3 * m.vertices);
    assert.equal(idx.length, 3 * m.triangulos);
    assert.ok(m.triangulos > 15000 && m.triangulos < 60000, `triângulos: ${m.triangulos}`);
    for (let i = 0; i < p.length; i++) assert.ok(Number.isFinite(p[i]) && Number.isFinite(nor[i]), `NaN no índice ${i}`);
    for (let n = 0; n < m.vertices; n++) {
      const tam = Math.hypot(nor[3 * n], nor[3 * n + 1], nor[3 * n + 2]);
      assert.ok(Math.abs(tam - 1) < 1e-3, `normal ${n} com tamanho ${tam}`);
    }
    // cada aresta aparece exatamente duas vezes, uma em cada sentido: superfície fechada e bem orientada
    const arestas = new Map();
    for (let q = 0; q < idx.length; q += 3) {
      for (let e = 0; e < 3; e++) {
        const a = idx[q + e];
        const b = idx[q + ((e + 1) % 3)];
        assert.notEqual(a, b, 'triângulo com vértice repetido');
        const chave = a < b ? a * 1e7 + b : b * 1e7 + a;
        arestas.set(chave, (arestas.get(chave) || 0) + (a < b ? 1 : 1000));
      }
    }
    let ruins = 0;
    for (const v of arestas.values()) if (v !== 1001) ruins++;
    assert.equal(ruins, 0, 'arestas abertas ou com sentido repetido');
    // Nenhuma face virada para dentro em relação às normais dos vértices. Ficam de fora as lascas:
    // triângulos com menos de 2 mm² ou quase de perfil para a normal (a superfície passando rente
    // a um nó da grade, numa dobra como a axila). A orientação delas é instável e, com esse
    // tamanho, não chegam a ocupar um pixel.
    let viradas = 0;
    let lascas = 0;
    for (let q = 0; q < idx.length; q += 3) {
      const a = 3 * idx[q];
      const b = 3 * idx[q + 1];
      const d = 3 * idx[q + 2];
      const ux = p[b] - p[a];
      const uy = p[b + 1] - p[a + 1];
      const uz = p[b + 2] - p[a + 2];
      const vx = p[d] - p[a];
      const vy = p[d + 1] - p[a + 1];
      const vz = p[d + 2] - p[a + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const area2 = Math.hypot(nx, ny, nz); // o dobro da área, em m²
      if (area2 < 1e-10) continue;
      const mx = nor[a] + nor[b] + nor[d];
      const my = nor[a + 1] + nor[b + 1] + nor[d + 1];
      const mz = nor[a + 2] + nor[b + 2] + nor[d + 2];
      const cos = (nx * mx + ny * my + nz * mz) / (area2 * (Math.hypot(mx, my, mz) || 1));
      if (cos < 0) {
        if (area2 < 4e-6 || cos > -0.2) lascas++;
        else viradas++;
      }
    }
    assert.equal(viradas, 0, 'faces viradas');
    assert.ok(lascas <= 24, `${lascas} lascas viradas`);
  });

  test(`tamanho e volume — ${nome(c)}`, () => {
    const m = malhaDe(c);
    // espaço normalizado: pés no chão, 1,80 m de altura, simétrico
    assert.ok(Math.abs(m.limites.min[1]) < 0.004, `pés em y=${m.limites.min[1]}`);
    assert.ok(Math.abs(m.limites.max[1] - 1.8) < 0.012, `topo em y=${m.limites.max[1]}`);
    assert.ok(Math.abs(m.limites.min[0] + m.limites.max[0]) < 1e-4, 'corpo assimétrico');
    // o volume da malha é o que o peso e a gordura pedem
    assert.ok(m.medidas.volumeAlvo > 0.02 && m.medidas.m > 0.3 && m.medidas.t >= 0, JSON.stringify(m.medidas));
    const erro = m.volume / m.medidas.volumeAlvo - 1;
    assert.ok(Math.abs(erro) < 0.03, `volume ${(m.volume * 1000).toFixed(1)} L para alvo de ${(m.medidas.volumeAlvo * 1000).toFixed(1)} L`);
  });

  test(`grupos musculares no lugar — ${nome(c)}`, () => {
    const m = malhaDe(c);
    const g = centros(m);
    for (const id of IDS) assert.ok(g[id].n >= 60, `${id}: só ${g[id].n} vértices`);
    // esquerda e direita iguais
    const lado = GRUPOS.map(() => [0, 0]);
    for (let n = 0; n < m.vertices; n++) {
      const q = m.grupos[3 * n];
      if (q !== SEM_GRUPO && m.pesos[3 * n] >= 128 && m.posicoes[3 * n] !== 0) lado[q][m.posicoes[3 * n] > 0 ? 0 : 1]++;
    }
    GRUPOS.forEach((gr, i) => assert.ok(Math.abs(lado[i][0] - lado[i][1]) <= 4 + 0.03 * lado[i][0], `${gr.id}: ${lado[i][0]} de um lado, ${lado[i][1]} do outro`));
    // frente e costas (z > 0 é a frente)
    for (const id of ['chest', 'abdominals', 'quadriceps']) assert.ok(g[id].z > 0.02, `${id} deveria estar na frente (z=${g[id].z.toFixed(3)})`);
    for (const id of ['lats', 'upper_back', 'traps', 'lower_back', 'glutes', 'hamstrings', 'calves']) assert.ok(g[id].z < -0.02, `${id} deveria estar atrás (z=${g[id].z.toFixed(3)})`);
    assert.ok(g.triceps.z < g.biceps.z - 0.02, 'tríceps atrás do bíceps');
    // de cima para baixo
    const ordem = ['neck', 'chest', 'abdominals', 'glutes', 'quadriceps', 'calves'];
    for (let i = 1; i < ordem.length; i++) assert.ok(g[ordem[i]].y < g[ordem[i - 1]].y, `${ordem[i]} abaixo de ${ordem[i - 1]}`);
    assert.ok(g.traps.y > g.upper_back.y && g.upper_back.y > g.lower_back.y, 'trapézio > meio das costas > lombar');
    assert.ok(g.hamstrings.y > g.calves.y && g.hamstrings.y < g.glutes.y, 'posteriores entre o glúteo e a panturrilha');
    // de dentro para fora
    assert.ok(g.shoulders.x > g.chest.x + 0.05, 'deltoide por fora do peitoral');
    assert.ok(g.forearms.x > g.biceps.x, 'antebraço mais afastado que o bíceps (pose em A)');
    assert.ok(g.abductors.x > g.adductors.x + 0.05, 'abdutores por fora, adutores por dentro');
    assert.ok(g.obliques.x > g.abdominals.x + 0.04, 'oblíquos ao lado do abdômen');
  });
}

test('mais gordura = mais barriga; mais músculo = menos gordura no mesmo peso', () => {
  const frenteDaBarriga = (m) => {
    let z = -1;
    for (let n = 0; n < m.vertices; n++) if (m.posicoes[3 * n + 1] > 1.0 && m.posicoes[3 * n + 1] < 1.15) z = Math.max(z, m.posicoes[3 * n + 2]);
    return z;
  };
  const magro = malhaDe(CORPOS[1]);
  const medio = malhaDe(CORPOS[0]);
  const gordo = malhaDe(CORPOS[2]);
  assert.ok(frenteDaBarriga(gordo) > frenteDaBarriga(medio) + 0.01, 'barriga de 38% maior que a de 27%');
  assert.ok(frenteDaBarriga(medio) > frenteDaBarriga(magro) + 0.02, 'barriga de 27% maior que a de 12%');
  assert.ok(gordo.medidas.t > medio.medidas.t && medio.medidas.t > magro.medidas.t, 'espessura de gordura cresce com o BF');
  assert.ok(medio.medidas.m > gordo.medidas.m, 'no mesmo peso, menos gordura = mais músculo');
});

test('entradas estranhas não quebram', () => {
  assert.deepEqual(normalizarPessoa({}), { sexo: 'm', alturaCm: 175, pesoKg: 75, bf: 0.2 });
  assert.deepEqual(normalizarPessoa({ sexo: 'x', alturaCm: 'abc', pesoKg: -5, bf: 900 }), { sexo: 'm', alturaCm: 175, pesoKg: 35, bf: 0.6 });
  // gordura em porcentagem (27) é entendida como fração (0,27)
  assert.equal(normalizarPessoa({ bf: 27 }).bf, 0.27);
  assert.equal(normalizarPessoa({ bf: '12' }).bf, 0.12);
  assert.equal(normalizarPessoa({ bf: 0.27 }).bf, 0.27);
  // dado ausente → padrão (e não o limite de baixo)
  assert.deepEqual(normalizarPessoa({ sexo: 'm', alturaCm: null, pesoKg: '', bf: null }), { sexo: 'm', alturaCm: 175, pesoKg: 75, bf: 0.2 });
  assert.equal(normalizarPessoa({ sexo: 'f' }).bf, 0.28);
  for (const c of [{ sexo: 'm', alturaCm: 130, pesoKg: 35, bf: 0.03 }, { sexo: 'f', alturaCm: 220, pesoKg: 250, bf: 0.6 }, { sexo: 'm', alturaCm: 150, pesoKg: 200, bf: 0.1 }]) {
    const med = resolverMedidas(c);
    assert.ok(Number.isFinite(med.m) && Number.isFinite(med.t) && med.m > 0 && med.t >= 0, `${nome(c)} → ${JSON.stringify(med)}`);
    const m = gerarCorpo(c, { passo: 0.02 });
    assert.ok(m.triangulos > 5000, nome(c));
    for (let i = 0; i < m.posicoes.length; i++) assert.ok(Number.isFinite(m.posicoes[i]), `NaN em ${nome(c)}`);
  }
});

test('a geração em fatias dá a mesma malha que a geração direta', () => {
  const c = CORPOS[1];
  const it = corpoEmPassos(c);
  let fatias = 0;
  let r = it.next();
  while (!r.done) {
    fatias++;
    r = it.next();
  }
  assert.ok(fatias >= 5, `só ${fatias} fatias`);
  const direta = malhaDe(c);
  assert.equal(r.value.triangulos, direta.triangulos);
  assert.deepEqual(r.value.posicoes, direta.posicoes);
});

test('rampa de cores: da cor base ao coral, num matiz só e sempre clareando', () => {
  const rgb = (v) => {
    const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(corDaAtivacao(v));
    assert.ok(m, `cor inválida para ${v}: ${corDaAtivacao(v)}`);
    return m.slice(1).map(Number);
  };
  assert.deepEqual(rgb(0), [0x3f, 0x46, 0x54]);
  assert.deepEqual(rgb(1), [0xff, 0x7a, 0x52]);
  assert.deepEqual(rgb(-3), rgb(0));
  assert.deepEqual(rgb(7), rgb(1));
  assert.deepEqual(rgb(NaN), rgb(0));
  const lab = (v) => paraOklab(rgb(v).map((c) => c / 255));
  const matiz = (v) => {
    const [, a, b] = lab(v);
    return (Math.atan2(b, a) * 180) / Math.PI;
  };
  const croma = (v) => Math.hypot(lab(v)[1], lab(v)[2]);
  // quantidade = mais claro e mais colorido, sem trocar de matiz (nada de arco-íris)
  for (let v = 0.2; v < 0.999; v += 0.05) {
    assert.ok(lab(v + 0.05)[0] > lab(v)[0], `escurece em ${v.toFixed(2)}`);
    assert.ok(croma(v + 0.05) > croma(v), `perde cor em ${v.toFixed(2)}`);
    assert.ok(Math.abs(matiz(v) - matiz(1)) < 4, `matiz foge em ${v.toFixed(2)}: ${matiz(v).toFixed(1)}° contra ${matiz(1).toFixed(1)}°`);
  }
  // pouco e muito ficam bem separados
  assert.ok(lab(1)[0] - lab(0.2)[0] > 0.2);
});

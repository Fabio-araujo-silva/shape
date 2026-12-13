// Hevy pelas rotas: conectar com a chave, sincronizar, marcar o treino no dia e o CSV.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarApp } from '../servidor/app.js';
import { criarClienteHevy } from '../servidor/hevy.js';
import { criarRepoMemoria } from '../servidor/repo-memoria.js';
import { lerAdmins } from '../servidor/roteador.js';

const EU = { sub: 'google:eu', email: 'eu@exemplo.com', nome: 'Eu' };
const DIA = '2026-12-12';
const CHAVE = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

const SUPINO = { index: 0, title: 'Bench Press (Barbell)', exercise_template_id: 'A1', sets: [{ index: 0, type: 'warmup', weight_kg: 40, reps: 10 }, { index: 1, type: 'normal', weight_kg: 90, reps: 6 }, { index: 2, type: 'normal', weight_kg: 90, reps: 6 }, { index: 3, type: 'normal', weight_kg: 90, reps: 6 }] };
const LATERAL = { index: 1, title: 'Lateral Raise (Dumbbell)', exercise_template_id: 'C3', sets: [{ index: 0, type: 'normal', weight_kg: 10, reps: 15 }, { index: 1, type: 'normal', weight_kg: 10, reps: 15 }, { index: 2, type: 'failure', weight_kg: 10, reps: 12 }] };

/** Um Hevy de mentira: responde como a API de verdade (mesmas rotas, páginas e campos). */
function hevyFalso({ treinos = 12 } = {}) {
  const pedidos = [];
  const pagina = (lista, campo, url) => {
    const p = Number(url.searchParams.get('page'));
    const n = Number(url.searchParams.get('pageSize'));
    return { page: p, page_count: Math.max(1, Math.ceil(lista.length / n)), [campo]: lista.slice((p - 1) * n, p * n) };
  };
  const feitos = Array.from({ length: treinos }, (_, i) => ({ id: `w${i}`, title: i % 2 ? 'Pull 1' : 'Push 1', routine_id: 'r1', start_time: new Date(Date.UTC(2026, 11, 12 - i, 21)).toISOString(), end_time: new Date(Date.UTC(2026, 11, 12 - i, 22, 10)).toISOString(), exercises: [SUPINO, LATERAL] }));
  const rotas = {
    '/v1/user/info': () => ({ data: { id: 'u1', name: 'Eu Mesmo', username: 'eu_lifts', is_pro: true } }),
    '/v1/routines': (u) => pagina([{ id: 'r1', title: 'Push 1', folder_id: 1, exercises: [{ ...SUPINO, rest_seconds: 180, sets: SUPINO.sets.map((s) => ({ ...s, reps: null, rep_range: { start: 6, end: 8 } })) }, { ...LATERAL, rest_seconds: 60 }] }], 'routines', u),
    '/v1/workouts': (u) => pagina(feitos, 'workouts', u),
    '/v1/exercise_templates': (u) => pagina([{ id: 'A1', title: 'Bench Press (Barbell)', primary_muscle_group: 'chest', secondary_muscle_groups: ['triceps', 'shoulders'] }, { id: 'C3', title: 'Lateral Raise (Dumbbell)', primary_muscle_group: 'shoulders', secondary_muscle_groups: [] }, { id: 'Z9', title: 'Nunca usado', primary_muscle_group: 'calves', secondary_muscle_groups: [] }], 'exercise_templates', u),
    '/v1/body_measurements': (u) => pagina([{ date: '2026-12-10', weight_kg: 101.5, fat_percent: 27 }, { date: DIA, weight_kg: 99 }], 'body_measurements', u),
  };
  const buscar = async (endereco, opcoes) => {
    const url = new URL(endereco);
    pedidos.push(url.pathname + url.search);
    if (opcoes.headers['api-key'] !== CHAVE) return { ok: false, status: 401, json: async () => ({}) };
    const rota = rotas[url.pathname];
    return rota ? { ok: true, status: 200, json: async () => rota(url) } : { ok: false, status: 404, json: async () => ({}) };
  };
  return { cliente: criarClienteHevy(buscar), pedidos };
}

async function montar(opcoes) {
  const repo = criarRepoMemoria();
  const falso = hevyFalso(opcoes);
  const app = criarApp({ repo, admins: lerAdmins(EU.email), agora: () => new Date('2026-12-12T23:30:00Z'), servicos: { hevy: falso.cliente, segredo: 'segredo-de-teste' } });
  const pedir = async (metodo, rota, corpo) => {
    const [caminho, consulta] = rota.split('?');
    return app.despachar({ metodo, rota: caminho, corpo, consulta: Object.fromEntries(new URLSearchParams(consulta ?? '')) }, await repo.pessoaDoToken(EU));
  };
  const ok = async (...a) => {
    const r = await pedir(...a);
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    return r.corpo;
  };
  await ok('PUT', '/perfil', { sexo: 'm', nascimento: '2004-05-06', alturaCm: 180 });
  await ok('PUT', `/medidas/${DIA}`, { pesoKg: 103 });
  return { repo, pedir, ok, pedidos: falso.pedidos };
}

test('hevy: chave errada é recusada e nada fica guardado', async () => {
  const { pedir, ok } = await montar();
  assert.equal((await pedir('PUT', '/hevy/chave', { chave: 'curta' })).status, 400);
  const r = await pedir('PUT', '/hevy/chave', { chave: 'xxxxxxxx-bbbb-cccc-dddd-eeeeeeeeeeee' });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'hevy-chave');
  assert.equal((await ok('GET', '/hevy')).conectado, false);
  assert.equal((await pedir('POST', '/hevy/sincronizar', {})).status, 400);
});

test('hevy: conectar traz rotinas, os treinos feitos (paginados) e as medidas, sem expor a chave', async () => {
  const { ok, repo, pedidos } = await montar({ treinos: 25 });
  const h = await ok('PUT', '/hevy/chave', { chave: CHAVE });
  assert.equal(h.conectado, true);
  assert.equal(h.usuario.usuario, 'eu_lifts');
  assert.equal(h.rotinas.length, 1);
  assert.deepEqual([h.rotinas[0].titulo, h.rotinas[0].exercicios, h.rotinas[0].series], ['Push 1', 2, 7]);
  assert.deepEqual(h.rotinas[0].grupos.slice(0, 2), ['shoulders', 'chest']); // 3 séries de lateral + metade das de supino
  assert.equal(h.treinos.length, 25);
  assert.equal(h.treinos[0].dia, DIA); // 21h UTC = 18h em São Paulo, mesmo dia
  assert.equal(h.treinos[0].duracaoMin, 70);
  assert.equal(h.medidasNovas, 1); // 10/12 entrou; 12/12 já tinha peso aqui e ficou como estava
  assert.equal(JSON.stringify(h).includes(CHAVE), false);

  const guardado = await repo.ler((await repo.pessoaDoToken(EU)).id, 'hevy', '');
  assert.equal(JSON.stringify(guardado).includes(CHAVE), false);
  assert.match(guardado.chave, /^[\w-]+\.[\w-]+$/);
  assert.deepEqual(Object.keys(guardado.modelos).sort(), ['A1', 'C3']); // só os usados
  assert.equal(pedidos.filter((p) => p.startsWith('/v1/workouts')).length, 3);

  const medidas = (await ok('GET', '/medidas')).medidas;
  assert.equal(medidas.find((m) => m.dia === '2026-12-10').bf, 0.27);
  assert.equal(medidas.find((m) => m.dia === DIA).pesoKg, 103);

  // a segunda sincronização não busca os modelos de novo
  const antes = pedidos.filter((p) => p.startsWith('/v1/exercise_templates')).length;
  await ok('POST', '/hevy/sincronizar', {});
  assert.equal(pedidos.filter((p) => p.startsWith('/v1/exercise_templates')).length, antes);
});

test('hevy: marcar o treino feito usa a duração real; marcar a rotina usa o descanso configurado', async () => {
  const { ok, pedir } = await montar();
  const h = await ok('PUT', '/hevy/chave', { chave: CHAVE });
  let d = await ok('POST', `/dia/${DIA}/treinos`, { hevy: { treinoId: h.treinos[0].id } });
  const feito = d.doc.treinos[0];
  assert.equal(feito.origem, 'hevy');
  assert.equal(feito.duracaoMin, 70);
  assert.equal(feito.duracaoEstimada, false);
  assert.equal(feito.series, 7);
  assert.ok(feito.kcal > 80 && feito.kcal < 300, `kcal = ${feito.kcal}`);
  assert.ok(feito.volume.chest > 3 && feito.volume.shoulders > 3);
  // marcar o mesmo treino de novo troca, não soma
  d = await ok('POST', `/dia/${DIA}/treinos`, { hevy: { treinoId: h.treinos[0].id } });
  assert.equal(d.doc.treinos.length, 1);

  d = await ok('POST', `/dia/${DIA}/treinos`, { hevy: { rotinaId: 'r1' } });
  assert.equal(d.doc.treinos.length, 2);
  assert.equal(d.doc.treinos[1].duracaoEstimada, true);
  assert.equal(d.doc.treinos[1].hevyRotinaId, 'r1');
  assert.equal((await pedir('POST', `/dia/${DIA}/treinos`, { hevy: { treinoId: 'sumiu' } })).status, 404);

  const corpo = await ok('GET', `/corpo?dia=${DIA}`);
  assert.ok(corpo.dia1.ativacoes.chest > 0.5);
  assert.ok(corpo.semana.ativacoes.chest > 0 && corpo.semana.ativacoes.chest < corpo.dia1.ativacoes.chest);
});

test('hevy: CSV funciona sem chave e o treino mais recente de cada nome vira rotina', async () => {
  const { ok, pedir } = await montar();
  const csv = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
"Legs 1","11 Dec 2026, 18:00","11 Dec 2026, 19:20","","Squat (Barbell)",,"",0,"normal",100,8,,,
"Legs 1","11 Dec 2026, 18:00","11 Dec 2026, 19:20","","Squat (Barbell)",,"",1,"normal",100,8,,,
"Legs 1","4 Dec 2026, 18:00","4 Dec 2026, 19:00","","Leg Extension (Machine)",,"",0,"normal",60,12,,,
"Push 1","10 Dec 2026, 18:00","10 Dec 2026, 19:00","","Bench Press (Barbell)",,"",0,"normal",90,6,,,
`;
  const h = await ok('POST', '/hevy/csv', { texto: csv });
  assert.equal(h.importados, 3);
  assert.equal(h.conectado, false);
  assert.deepEqual(h.treinos.map((t) => t.dia), ['2026-12-11', '2026-12-10', '2026-12-04']);
  assert.deepEqual(h.rotinas.map((t) => t.titulo).sort(), ['Legs 1', 'Push 1']);
  const d = await ok('POST', '/dia/2026-12-11/treinos', { hevy: { treinoId: h.treinos[0].id } });
  assert.equal(d.doc.treinos[0].duracaoMin, 80);
  assert.ok(d.doc.treinos[0].volume.quadriceps >= 2);
  assert.equal((await pedir('POST', '/hevy/csv', { texto: 'a,b\n1,2' })).status, 400);

  await ok('DELETE', '/hevy');
  const vazio = await ok('GET', '/hevy');
  assert.deepEqual([vazio.treinos.length, vazio.rotinas.length, vazio.disponivel], [0, 0, true]);
  // o treino já marcado continua no dia
  assert.equal((await ok('GET', '/dia/2026-12-11')).doc.treinos.length, 1);
});

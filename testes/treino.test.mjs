// Treino: grupos pelo nome, volume, ativação, gasto e a tradução do Hevy.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enxugarCsv, lerCsv, medidaDoHevy, modelosDoHevy, rotinaDoHevy, treinoDoHevy, treinosDoCsv } from '../nucleo/hevy.js';
import { ativacoes, classeDoExercicio, gastoDoTreino, gastoPorTempo, GRUPOS, gruposPeloNome, MODELOS, montarTreino, normalizarExercicio, somarVolumes, volumePorGrupo } from '../nucleo/treino.js';

const perto = (a, b, margem) => assert.ok(Math.abs(a - b) <= margem, `${a} devia estar a ${margem} de ${b}`);
const series = (n, reps, extra = {}) => Array.from({ length: n }, () => ({ tipo: 'normal', reps, ...extra }));

test('grupos: 18 grupos, com nome em português', () => {
  assert.equal(GRUPOS.length, 18);
  assert.equal(new Set(GRUPOS.map((g) => g.id)).size, 18);
});

test('nome → grupo: as regras específicas ganham das genéricas', () => {
  const casos = {
    'Reverse Pec Deck': 'shoulders',
    'Standing Calf Raise (Machine)': 'calves',
    'Hanging Leg Raise': 'abdominals',
    'Lateral Raise (Dumbbell)': 'shoulders',
    'Cable Crunch': 'abdominals',
    'Seated Leg Curl (Machine)': 'hamstrings',
    'Barbell Curl': 'biceps',
    'Wrist Curl': 'forearms',
    'Romanian Deadlift (Barbell)': 'hamstrings',
    'Close Grip Bench Press': 'triceps',
    'Incline Bench Press (Dumbbell)': 'chest',
    'Lat Pulldown (Cable)': 'lats',
    'Upright Row': 'shoulders',
    'Bent Over Row (Barbell)': 'upper_back',
    'Bulgarian Split Squat': 'quadriceps',
    'Supino inclinado': 'chest',
    'Mesa flexora': 'hamstrings',
    'Elevação pélvica': 'glutes',
    'Elevação lateral': 'shoulders',
    'Tríceps testa': 'triceps',
  };
  for (const [nome, grupo] of Object.entries(casos)) assert.equal(gruposPeloNome(nome).primario, grupo, nome);
  assert.equal(gruposPeloNome('Coisa que não existe').primario, null);
});

test('classe: composto de perna, composto de tronco, isolado, core e cardio', () => {
  assert.equal(classeDoExercicio('Squat (Barbell)', 'quadriceps'), 'perna');
  assert.equal(classeDoExercicio('Bench Press', 'chest'), 'superior');
  assert.equal(classeDoExercicio('Lateral Raise', 'shoulders'), 'isolado');
  assert.equal(classeDoExercicio('Cable Crunch', 'abdominals'), 'core');
  assert.equal(classeDoExercicio('Treadmill', null), 'cardio');
  assert.equal(classeDoExercicio('Qualquer', 'cardio'), 'cardio');
  // "walking lunge" tem "walk" e "crunch" tem "run": nenhum dos dois é cardio
  assert.equal(classeDoExercicio('Walking Lunge', 'quadriceps'), 'perna');
  assert.equal(classeDoExercicio('Crunch', 'abdominals'), 'core');
});

test('normalizar: respeita o grupo do Hevy, completa pelo nome e trata os grupos que não são músculo', () => {
  const doHevy = normalizarExercicio({ titulo: 'Chest Dip', primario: 'chest', secundarios: ['triceps', 'shoulders', 'chest', 'inventado'], series: series(3, 10) });
  assert.equal(doHevy.primario, 'chest');
  assert.deepEqual(doHevy.secundarios, ['triceps', 'shoulders']);
  assert.equal(doHevy.series.length, 3);

  const peloNome = normalizarExercicio({ titulo: 'Rosca direta', primario: 'other' });
  assert.equal(peloNome.primario, 'biceps');
  assert.deepEqual(peloNome.secundarios, ['forearms']);

  const corpoTodo = normalizarExercicio({ titulo: 'Burpee', primario: 'full_body' });
  assert.equal(corpoTodo.primario, 'quadriceps');
  assert.ok(corpoTodo.secundarios.includes('chest'));

  const bike = normalizarExercicio({ titulo: 'Cycling', primario: 'cardio', series: [{ seg: 1800, m: 12000 }] });
  assert.equal(bike.classe, 'cardio');

  const sujo = normalizarExercicio({ titulo: '  Supino  ', series: [{ tipo: 'louco', kg: -5, reps: 'dez' }], descansoSeg: 99999 });
  assert.equal(sujo.titulo, 'Supino');
  assert.deepEqual(sujo.series[0], { tipo: 'normal', kg: null, reps: null, seg: null, m: null });
  assert.equal(sujo.descansoSeg, 900);
});

test('volume: primário conta inteiro, secundário metade, aquecimento pouco', () => {
  const v = volumePorGrupo([
    normalizarExercicio({ titulo: 'Supino', primario: 'chest', secundarios: ['triceps', 'shoulders'], series: [{ tipo: 'warmup', reps: 10 }, ...series(4, 8)] }),
    normalizarExercicio({ titulo: 'Tríceps corda', primario: 'triceps', series: series(3, 12) }),
    normalizarExercicio({ titulo: 'Esteira', primario: 'cardio', series: [{ seg: 600 }] }),
  ]);
  assert.equal(v.chest, 4.3);
  assert.equal(v.triceps, 3 + 2.2);
  assert.equal(v.shoulders, 2.2);
  assert.equal(v.quadriceps, undefined); // cardio não acende músculo
  assert.deepEqual(somarVolumes([v, { chest: 2, lats: 4 }]), { ...v, chest: 6.3, lats: 4 });
});

test('ativação: satura — dobrar as séries não dobra o brilho', () => {
  const a = ativacoes({ chest: 5, triceps: 10, biceps: 0 });
  assert.equal(a.chest, 0.63);
  assert.equal(a.triceps, 0.86);
  assert.equal(a.biceps, undefined);
  assert.equal(ativacoes({ chest: 10 }, 10).chest, 0.63);
});

// Um Push de verdade: 22 séries, ~75 min.
const PUSH = [
  normalizarExercicio({ titulo: 'Bench Press (Barbell)', primario: 'chest', secundarios: ['triceps', 'shoulders'], series: [{ tipo: 'warmup', reps: 10, kg: 40 }, ...series(4, 6, { kg: 90 })] }),
  normalizarExercicio({ titulo: 'Incline Bench Press (Dumbbell)', primario: 'chest', secundarios: ['shoulders', 'triceps'], series: series(3, 10, { kg: 30 }) }),
  normalizarExercicio({ titulo: 'Overhead Press (Machine)', primario: 'shoulders', secundarios: ['triceps'], series: series(3, 10, { kg: 50 }) }),
  normalizarExercicio({ titulo: 'Lateral Raise (Dumbbell)', primario: 'shoulders', series: series(4, 15, { kg: 10 }) }),
  normalizarExercicio({ titulo: 'Triceps Pushdown', primario: 'triceps', series: series(4, 12, { kg: 35 }) }),
  normalizarExercicio({ titulo: 'Overhead Triceps Extension', primario: 'triceps', series: series(3, 12, { kg: 25 }) }),
];

// Referência: o Compêndio de Atividades Físicas dá 3,5 MET (bruto) pra musculação de 8 a 15
// repetições e 6 MET pra esforço vigoroso. Em 53 min, 103 kg: 3,5 MET ≈ 230 kcal líquidas.
test('gasto: um Push de 22 séries pra 103 kg fica entre 220 e 400 kcal líquidas', () => {
  const g = gastoDoTreino(PUSH, { pesoKg: 103 });
  assert.equal(g.series, 22);
  assert.equal(g.estimada, true);
  assert.ok(g.kcal >= 220 && g.kcal <= 400, `kcal = ${g.kcal}`);
  const metBruto = (g.kcal / 1.08 / (103 * (g.duracaoMin / 60))) + 1;
  assert.ok(metBruto >= 3.3 && metBruto <= 4.5, `MET médio = ${metBruto.toFixed(2)}`);
  assert.ok(g.duracaoMin >= 50 && g.duracaoMin <= 80, `duração = ${g.duracaoMin}`);
  perto(g.partes.series + g.partes.descanso + g.partes.cardio + g.partes.posTreino, g.kcal, 2);
  assert.ok(g.partes.descanso > 0 && g.partes.series > 0 && g.partes.posTreino > 0);
});

test('gasto: perna gasta mais que braço com as mesmas séries, e peso maior gasta mais', () => {
  const perna = [normalizarExercicio({ titulo: 'Squat (Barbell)', primario: 'quadriceps', series: series(5, 8) })];
  const braco = [normalizarExercicio({ titulo: 'Bicep Curl', primario: 'biceps', series: series(5, 8) })];
  assert.ok(gastoDoTreino(perna, { pesoKg: 103 }).kcal > gastoDoTreino(braco, { pesoKg: 103 }).kcal * 1.5);
  assert.ok(gastoDoTreino(PUSH, { pesoKg: 103 }).kcal > gastoDoTreino(PUSH, { pesoKg: 70 }).kcal);
});

test('gasto: a duração real manda, mas um treino esquecido aberto não vira 4 horas', () => {
  const estimado = gastoDoTreino(PUSH, { pesoKg: 103 });
  const real = gastoDoTreino(PUSH, { pesoKg: 103, duracaoMin: 90 });
  const esquecido = gastoDoTreino(PUSH, { pesoKg: 103, duracaoMin: 300 });
  const corrido = gastoDoTreino(PUSH, { pesoKg: 103, duracaoMin: 20 });
  assert.equal(real.estimada, false);
  assert.equal(real.duracaoMin, 90);
  assert.ok(real.kcal > estimado.kcal);
  assert.ok(esquecido.kcal < estimado.kcal * 2);
  assert.ok(corrido.kcal > estimado.kcal * 0.5);
});

test('gasto: cardio por distância (corrida) e por tempo (bike), e sem peso não inventa', () => {
  const corrida = gastoDoTreino([normalizarExercicio({ titulo: 'Running', primario: 'cardio', series: [{ seg: 1800, m: 5000 }] })], { pesoKg: 103 });
  perto(corrida.kcal, 0.9 * 103 * 5, 2);
  assert.equal(corrida.duracaoMin, 30);
  const bike = gastoDoTreino([normalizarExercicio({ titulo: 'Cycling', primario: 'cardio', series: [{ seg: 3600 }] })], { pesoKg: 103 });
  perto(bike.kcal, 5.8 * 103, 2);
  assert.equal(gastoDoTreino(PUSH, {}).kcal, 0);
  assert.equal(gastoPorTempo({ pesoKg: 103, minutos: 60, intensidade: 'moderada' }), 412);
});

test('modelos prontos: todo modelo tem gasto e acende alguma coisa', () => {
  assert.ok(MODELOS.length >= 6);
  for (const m of MODELOS) {
    const t = montarTreino({ nome: m.nome, origem: 'modelo', exercicios: m.exercicios, pesoKg: 80 });
    assert.ok(t.kcal > 100, m.id);
    assert.ok(Object.keys(t.volume).length >= 3, m.id);
    assert.equal(t.exercicios.length, m.exercicios.length);
  }
  const push = montarTreino({ nome: 'Push', origem: 'modelo', exercicios: MODELOS[0].exercicios, pesoKg: 103, extra: { modeloId: 'push' } });
  assert.equal(push.modeloId, 'push');
  assert.ok(push.volume.chest > push.volume.triceps * 0.5);
  assert.equal(push.volume.quadriceps, undefined);
});

// ---------- Hevy ----------

const MODELOS_HEVY = modelosDoHevy([
  { id: 'A1', title: 'Bench Press (Barbell)', type: 'weight_reps', primary_muscle_group: 'chest', secondary_muscle_groups: ['triceps', 'shoulders'], is_custom: false },
  { id: 'B2', title: 'Treadmill', type: 'distance_duration', primary_muscle_group: 'cardio', secondary_muscle_groups: [], is_custom: false },
]);

test('hevy: treino feito cai no dia do fuso da pessoa e traz duração e grupos do modelo', () => {
  const t = treinoDoHevy(
    {
      id: 'w1',
      title: 'Push 1',
      routine_id: 'r1',
      start_time: '2026-12-14T00:30:00+00:00', // 21h30 do dia 13 em São Paulo
      end_time: '2026-12-14T01:45:00+00:00',
      exercises: [
        { index: 0, title: 'Bench Press (Barbell)', exercise_template_id: 'A1', sets: [{ index: 0, type: 'warmup', weight_kg: 40, reps: 10 }, { index: 1, type: 'normal', weight_kg: 90, reps: 6, rpe: 8.5 }] },
        { index: 1, title: 'Treadmill', exercise_template_id: 'B2', sets: [{ index: 0, type: 'normal', distance_meters: 1000, duration_seconds: 600 }] },
        { index: 2, title: 'Rosca direta', exercise_template_id: 'desconhecido', sets: [{ index: 0, type: 'normal', weight_kg: 20, reps: 12 }] },
      ],
    },
    MODELOS_HEVY,
    'America/Sao_Paulo',
  );
  assert.equal(t.dia, '2026-12-13');
  assert.equal(t.duracaoMin, 75);
  assert.equal(t.rotinaId, 'r1');
  assert.equal(t.exercicios[0].primario, 'chest');
  assert.deepEqual(t.exercicios[0].series[1], { tipo: 'normal', kg: 90, reps: 6, seg: null, m: null });
  assert.equal(t.exercicios[1].classe, 'cardio');
  assert.equal(t.exercicios[2].primario, 'biceps');
});

test('hevy: rotina usa o descanso configurado e o meio da faixa de repetições', () => {
  const r = rotinaDoHevy(
    { id: 'r1', title: 'Push 1', folder_id: 7, exercises: [{ index: 0, title: 'Bench Press (Barbell)', rest_seconds: 240, exercise_template_id: 'A1', sets: [{ index: 0, type: 'normal', weight_kg: 90, reps: null, rep_range: { start: 6, end: 8 } }] }] },
    MODELOS_HEVY,
  );
  assert.equal(r.titulo, 'Push 1');
  assert.equal(r.pasta, 7);
  assert.equal(r.exercicios[0].descansoSeg, 240);
  assert.equal(r.exercicios[0].series[0].reps, 7);
});

test('hevy: medida corporal vira medida do app, com BF em fração', () => {
  assert.deepEqual(medidaDoHevy({ date: '2026-12-10', weight_kg: 101.34, fat_percent: 26.5, neck_cm: 42, waist: 104, hips: null }), { dia: '2026-12-10', pesoKg: 101.3, bf: 0.265, cinturaCm: 104, pescocoCm: 42 });
  assert.equal(medidaDoHevy({ date: '2026-12-10' }), null);
  assert.equal(medidaDoHevy({ weight_kg: 100 }), null);
});

const CSV = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
"Push 1","11 Dec 2026, 18:02","11 Dec 2026, 19:17","pesado, ""mas"" foi","Bench Press (Barbell)",,"",0,"warmup",40,10,,,
"Push 1","11 Dec 2026, 18:02","11 Dec 2026, 19:17","pesado, ""mas"" foi","Bench Press (Barbell)",,"",1,"normal",90,6,,,8.5
"Push 1","11 Dec 2026, 18:02","11 Dec 2026, 19:17","pesado, ""mas"" foi","Lateral Raise (Dumbbell)",,"linha
quebrada",0,"normal",10,15,,,
"Legs 1","12 Dec 2026, 23:40","13 Dec 2026, 00:50","","Running",,"",0,"normal",,,2.5,900,
`;

test('hevy: CSV com aspas, vírgula e quebra de linha dentro do campo', () => {
  const linhas = lerCsv(CSV);
  assert.equal(linhas.length, 5);
  assert.equal(linhas[1][3], 'pesado, "mas" foi');
  assert.equal(linhas[3][6], 'linha\nquebrada');
});

test('hevy: CSV vira treinos agrupados, do mais novo pro mais antigo', () => {
  const ts = treinosDoCsv(CSV);
  assert.equal(ts.length, 2);
  assert.equal(ts[0].titulo, 'Legs 1');
  assert.equal(ts[0].dia, '2026-12-12');
  assert.equal(ts[0].duracaoMin, 70); // atravessou a meia-noite
  assert.deepEqual(ts[0].exercicios[0].series[0], { tipo: 'normal', kg: null, reps: null, seg: 900, m: 2500 });
  assert.equal(ts[1].titulo, 'Push 1');
  assert.equal(ts[1].duracaoMin, 75);
  assert.equal(ts[1].exercicios.length, 2);
  assert.equal(ts[1].exercicios[0].series.length, 2);
  assert.equal(ts[1].exercicios[0].series[0].tipo, 'warmup');
  assert.equal(ts[1].exercicios[1].primario, 'shoulders');
  assert.throws(() => treinosDoCsv('a,b\n1,2\n'), /exportação do Hevy/);
  assert.deepEqual(treinosDoCsv(''), []);
});

test('hevy: CSV grande é cortado pros treinos mais recentes sem estragar os campos', () => {
  // cabe inteiro: volta igualzinho
  assert.equal(enxugarCsv(CSV, 2), CSV);
  assert.equal(enxugarCsv('a,b\n1,2\n', 1), 'a,b\n1,2\n');
  assert.equal(enxugarCsv('', 1), '');
  // fica só o mais novo (o "Legs 1" que atravessa a meia-noite), em qualquer ordem de arquivo
  const um = enxugarCsv(CSV, 1);
  assert.deepEqual(treinosDoCsv(um), treinosDoCsv(CSV).slice(0, 1));
  assert.equal(lerCsv(um).length, 2);
  // anos de histórico do mais antigo pro mais novo: sobram os 3 últimos, com aspas e quebra de linha intactas
  const cabecalho = CSV.split('\n')[0];
  const antigos = Array.from({ length: 40 }, (_, i) => `"Pull ${i}","${(i % 28) + 1} Jan 2025, 07:00","${(i % 28) + 1} Jan 2025, 08:00","nota, com ""aspas""","Lat Pulldown (Cable)",,"linha\nquebrada",0,"normal",60,10,,,`);
  const grande = `${cabecalho}\n${antigos.join('\n')}\n${CSV.split('\n').slice(1).join('\n')}`;
  const enxuto = enxugarCsv(grande, 3);
  assert.ok(enxuto.length < grande.length / 5);
  const ts = treinosDoCsv(enxuto);
  assert.deepEqual(ts.map((x) => x.titulo), ['Legs 1', 'Push 1', 'Pull 27']);
  assert.deepEqual(ts, treinosDoCsv(grande).slice(0, 3));
  assert.equal(lerCsv(enxuto).find((l) => l[0] === 'Push 1')[3], 'pesado, "mas" foi');
  assert.equal(lerCsv(enxuto).find((l) => l[0] === 'Pull 27')[6], 'linha\nquebrada');
});

test('hevy: CSV em libras e milhas é convertido', () => {
  const ts = treinosDoCsv('title,start_time,end_time,exercise_title,set_type,weight_lbs,reps,distance_miles,duration_seconds\nA,"1 Jan 2026, 10:00","1 Jan 2026, 11:00",Squat,normal,225,5,,\nA,"1 Jan 2026, 10:00","1 Jan 2026, 11:00",Running,normal,,,1,600\n');
  perto(ts[0].exercicios[0].series[0].kg, 102.06, 0.01);
  perto(ts[0].exercicios[1].series[0].m, 1609.3, 0.1);
});

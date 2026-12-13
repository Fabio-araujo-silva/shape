// Tradução do que vem do Hevy (API pública v1 e exportação em CSV) pro formato
// do app. Os campos seguem a especificação oficial (developers.hevy.com/openapi.json):
//   Workout  { id, title, routine_id, start_time, end_time, exercises: [{ title, exercise_template_id, sets: [{ type, weight_kg, reps, distance_meters, duration_seconds }] }] }
//   Routine  { id, title, folder_id, exercises: [{ title, rest_seconds, exercise_template_id, sets: [{ type, weight_kg, reps, rep_range: { start, end }, … }] }] }
//   ExerciseTemplate { id, title, primary_muscle_group, secondary_muscle_groups }
//   BodyMeasurement  { date, weight_kg, fat_percent, neck_cm, waist, hips, … }
import { diaNoFuso } from './datas.js';
import { normalizarExercicio } from './treino.js';

/** [{ id, primary_muscle_group, secondary_muscle_groups }] → { id: [primario, [secundarios]] } */
export function modelosDoHevy(lista = []) {
  const mapa = {};
  for (const m of lista) if (m?.id) mapa[m.id] = [m.primary_muscle_group ?? null, Array.isArray(m.secondary_muscle_groups) ? m.secondary_muscle_groups : []];
  return mapa;
}

function serieDoHevy(s) {
  // numa rotina a série pode vir só com a faixa de repetições (8–12): usa o meio
  const faixa = s?.rep_range && (s.rep_range.start || s.rep_range.end) ? ((s.rep_range.start ?? s.rep_range.end) + (s.rep_range.end ?? s.rep_range.start)) / 2 : null;
  return { tipo: s?.type, kg: s?.weight_kg, reps: s?.reps ?? faixa, seg: s?.duration_seconds, m: s?.distance_meters };
}

function exercicioDoHevy(e, modelos) {
  const [primario, secundarios] = modelos?.[e?.exercise_template_id] ?? [null, []];
  return normalizarExercicio({
    titulo: e?.title,
    primario,
    secundarios,
    descansoSeg: e?.rest_seconds,
    series: (e?.sets ?? []).map(serieDoHevy),
  });
}

const minutosEntre = (inicio, fim) => {
  const m = (new Date(fim).getTime() - new Date(inicio).getTime()) / 60000;
  return Number.isFinite(m) && m > 0 && m < 24 * 60 ? Math.round(m) : null;
};

/** Um treino feito (com hora de início e fim). `fuso` decide em que dia ele cai. */
export function treinoDoHevy(w, modelos, fuso) {
  const inicio = Number.isFinite(new Date(w?.start_time ?? NaN).getTime()) ? w.start_time : null;
  return {
    id: String(w?.id ?? ''),
    titulo: String(w?.title ?? 'Treino').slice(0, 80),
    rotinaId: w?.routine_id ?? null,
    inicio,
    fim: w?.end_time ?? null,
    dia: inicio ? diaNoFuso(new Date(inicio), fuso) : null,
    duracaoMin: inicio && w?.end_time ? minutosEntre(inicio, w.end_time) : null,
    exercicios: (w?.exercises ?? []).map((e) => exercicioDoHevy(e, modelos)),
  };
}

/** Uma rotina (o treino planejado: Push 1, Pull 1…). */
export function rotinaDoHevy(r, modelos) {
  return {
    id: String(r?.id ?? ''),
    titulo: String(r?.title ?? 'Rotina').slice(0, 80),
    pasta: r?.folder_id ?? null,
    exercicios: (r?.exercises ?? []).map((e) => exercicioDoHevy(e, modelos)),
  };
}

/** Medida corporal do Hevy → medida do app (BF vira fração). */
export function medidaDoHevy(m) {
  const pos = (v) => (typeof v === 'number' && v > 0 ? v : null);
  const dia = /^\d{4}-\d{2}-\d{2}/.test(m?.date ?? '') ? m.date.slice(0, 10) : null;
  if (!dia) return null;
  const medida = { dia };
  if (pos(m.weight_kg)) medida.pesoKg = Math.round(m.weight_kg * 10) / 10;
  if (pos(m.fat_percent) && m.fat_percent < 70) medida.bf = Math.round(m.fat_percent * 10) / 1000;
  if (pos(m.waist)) medida.cinturaCm = m.waist;
  if (pos(m.neck_cm)) medida.pescocoCm = m.neck_cm;
  if (pos(m.hips)) medida.quadrilCm = m.hips;
  return Object.keys(medida).length > 1 ? medida : null;
}

// ---------- CSV (Hevy → Perfil → Configurações → Exportar dados) ----------

/** CSV com aspas, vírgulas e quebras de linha dentro de campo. → linhas de células */
export function lerCsv(texto) {
  const linhas = [];
  let linha = [];
  let campo = '';
  let aspas = false;
  const t = String(texto ?? '').replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') {
      linha.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo);
      campo = '';
      if (linha.length > 1 || linha[0] !== '') linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  linha.push(campo);
  if (linha.length > 1 || linha[0] !== '') linhas.push(linha);
  return linhas;
}

const MESES = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** "28 Nov 2026, 07:30" (hora local de quem treinou) → { dia: "2026-11-28", minutos: 450 } */
function dataDoCsv(texto) {
  const m = /^(\d{1,2}) (\w{3})\w* (\d{4}),? (\d{1,2}):(\d{2})/.exec(String(texto ?? '').trim());
  const mes = m && MESES[m[2].toLowerCase()];
  if (!mes) return null;
  const dois = (n) => String(n).padStart(2, '0');
  return { dia: `${m[3]}-${dois(mes)}-${dois(m[1])}`, minutos: Number(m[4]) * 60 + Number(m[5]) };
}

const campoCsv = (v) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * Corta um CSV grande do Hevy pros treinos mais recentes, ainda como CSV.
 * O app só guarda os últimos treinos, e anos de histórico não cabem num
 * pedido só. Arquivo pequeno, ou que não é do Hevy, volta como veio (quem
 * reclama do formato é o leitor).
 */
export function enxugarCsv(texto, maxTreinos = 120) {
  const original = String(texto ?? '');
  const linhas = lerCsv(original);
  if (linhas.length < 2) return original;
  const colunas = linhas[0].map((nome) => nome.trim().toLowerCase());
  const iInicio = colunas.indexOf('start_time');
  const iTitulo = colunas.indexOf('title');
  if (iInicio < 0) return original;
  const chaveDe = (l) => `${iTitulo >= 0 ? l[iTitulo] : ''}|${l[iInicio]}`;
  const quando = new Map(); // treino → "AAAA-MM-DD:minutos" pra ordenar
  for (const l of linhas.slice(1)) {
    const chave = chaveDe(l);
    if (quando.has(chave)) continue;
    const d = dataDoCsv(l[iInicio]);
    quando.set(chave, d ? `${d.dia}:${String(d.minutos).padStart(4, '0')}` : '');
  }
  if (quando.size <= maxTreinos) return original;
  const ficam = new Set([...quando].sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0)).slice(0, maxTreinos).map(([chave]) => chave));
  return `${[linhas[0], ...linhas.slice(1).filter((l) => ficam.has(chaveDe(l)))].map((l) => l.map(campoCsv).join(',')).join('\n')}\n`;
}

const LB = 0.45359237;
const MILHA = 1609.344;

/** O CSV inteiro → treinos no formato do app (um por título + início), do mais novo pro mais antigo. */
export function treinosDoCsv(texto) {
  const linhas = lerCsv(texto);
  if (linhas.length < 2) return [];
  const coluna = Object.fromEntries(linhas[0].map((nome, i) => [nome.trim().toLowerCase(), i]));
  if (!('exercise_title' in coluna) || !('start_time' in coluna)) throw new Error('Este arquivo não parece a exportação do Hevy (faltam as colunas exercise_title e start_time).');
  const pega = (l, nome) => (nome in coluna ? l[coluna[nome]] ?? '' : '');
  const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));

  const treinos = new Map();
  for (const l of linhas.slice(1)) {
    const inicio = pega(l, 'start_time');
    const data = dataDoCsv(inicio);
    if (!data) continue;
    const titulo = pega(l, 'title') || 'Treino';
    const chave = `${titulo}|${inicio}`;
    let t = treinos.get(chave);
    if (!t) {
      const fim = dataDoCsv(pega(l, 'end_time'));
      let duracaoMin = fim ? fim.minutos - data.minutos + (fim.dia > data.dia ? 24 * 60 : 0) : null;
      if (!(duracaoMin > 0 && duracaoMin < 24 * 60)) duracaoMin = null;
      t = { id: `csv:${data.dia}:${data.minutos}:${titulo}`.slice(0, 80), titulo: titulo.slice(0, 80), rotinaId: null, inicio: null, fim: null, dia: data.dia, minutoDoDia: data.minutos, duracaoMin, porExercicio: new Map() };
      treinos.set(chave, t);
    }
    const nome = pega(l, 'exercise_title');
    if (!nome) continue;
    if (!t.porExercicio.has(nome)) t.porExercicio.set(nome, []);
    const kg = num(pega(l, 'weight_kg')) ?? (num(pega(l, 'weight_lbs')) != null ? num(pega(l, 'weight_lbs')) * LB : null);
    const metros = num(pega(l, 'distance_km')) != null ? num(pega(l, 'distance_km')) * 1000 : num(pega(l, 'distance_miles')) != null ? num(pega(l, 'distance_miles')) * MILHA : null;
    t.porExercicio.get(nome).push({ tipo: pega(l, 'set_type') || 'normal', kg, reps: num(pega(l, 'reps')), seg: num(pega(l, 'duration_seconds')), m: metros });
  }

  return [...treinos.values()]
    .map(({ porExercicio, ...t }) => ({ ...t, exercicios: [...porExercicio].map(([titulo, series]) => normalizarExercicio({ titulo, series })) }))
    .sort((a, b) => (a.dia === b.dia ? b.minutoDoDia - a.minutoDoDia : a.dia < b.dia ? 1 : -1));
}

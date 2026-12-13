// Treino: quais músculos acenderam e quanto gastou.
//
// Um exercício aqui tem sempre este formato (venha do Hevy, de um modelo ou
// do que a pessoa montou):
//   { titulo, primario, secundarios: [], classe, descansoSeg?, series: [{ tipo, kg, reps, seg, m }] }
// `primario`/`secundarios` são ids de GRUPOS; `classe` diz o custo do esforço.
import { comprimentoDoPasso } from './energia.js';

/** Os 18 grupos do boneco. Os ids batem com os da API do Hevy (menos "obliques", que é nosso). */
export const GRUPOS = [
  { id: 'chest', nome: 'Peitoral' },
  { id: 'shoulders', nome: 'Ombros' },
  { id: 'biceps', nome: 'Bíceps' },
  { id: 'triceps', nome: 'Tríceps' },
  { id: 'forearms', nome: 'Antebraços' },
  { id: 'abdominals', nome: 'Abdômen' },
  { id: 'obliques', nome: 'Oblíquos' },
  { id: 'lats', nome: 'Dorsais' },
  { id: 'upper_back', nome: 'Costas (meio)' },
  { id: 'traps', nome: 'Trapézio' },
  { id: 'lower_back', nome: 'Lombar' },
  { id: 'glutes', nome: 'Glúteos' },
  { id: 'quadriceps', nome: 'Quadríceps' },
  { id: 'hamstrings', nome: 'Posteriores' },
  { id: 'calves', nome: 'Panturrilhas' },
  { id: 'abductors', nome: 'Abdutores' },
  { id: 'adductors', nome: 'Adutores' },
  { id: 'neck', nome: 'Pescoço' },
];
const IDS = new Set(GRUPOS.map((g) => g.id));
export const nomeDoGrupo = (id) => GRUPOS.find((g) => g.id === id)?.nome ?? id;

const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Nome do exercício → [primário, secundários]. A primeira regra que casar vale,
// então as mais específicas vêm antes ("leg curl" antes de "curl"). Serve pros
// exercícios que chegam sem grupo (CSV do Hevy, exercício criado à mão).
const POR_NOME = [
  [/close.?grip bench|supino fechado/, 'triceps', ['chest', 'shoulders']],
  [/bench|supino|chest press|push.?up|flexao de braco|floor press/, 'chest', ['triceps', 'shoulders']],
  [/rear delt|reverse fl|reverse pec|face pull|crucifixo inver|voador inver|posterior de ombro/, 'shoulders', ['upper_back', 'traps']],
  [/\bfl(y|ye|ies)\b|crucifixo|pec.?deck|peck.?deck|crossover|cross over|voador/, 'chest', ['shoulders']],
  [/upright row|remada alta/, 'shoulders', ['traps']],
  [/overhead press|shoulder press|military|\bohp\b|arnold|desenvolvimento/, 'shoulders', ['triceps', 'traps']],
  [/lateral raise|elevacao lateral|front raise|elevacao frontal/, 'shoulders', []],
  [/shrug|encolhimento/, 'traps', []],
  [/romanian|\brdl\b|stiff|good morning|bom dia/, 'hamstrings', ['glutes', 'lower_back']],
  [/deadlift|levantamento terra|\bterra\b/, 'hamstrings', ['glutes', 'lower_back', 'traps', 'forearms']],
  [/back extension|hyperextension|hiperextens|lombar/, 'lower_back', ['glutes', 'hamstrings']],
  [/pull.?up|chin.?up|barra fixa|pull.?down|puxada|puxador/, 'lats', ['biceps', 'upper_back']],
  [/pullover/, 'lats', ['chest']],
  [/\brow\b|remada/, 'upper_back', ['lats', 'biceps']],
  [/leg curl|hamstring curl|flexora|nordic/, 'hamstrings', []],
  [/leg extension|extensora/, 'quadriceps', []],
  [/hip thrust|elevacao pelvica|glute bridge|ponte de gluteo|kickback de gluteo|glute kickback|gluteo/, 'glutes', ['hamstrings']],
  [/abduct|abdutor|abducao/, 'abductors', ['glutes']],
  [/adduct|adutor|aducao/, 'adductors', []],
  [/calf|panturrilha|gemeos/, 'calves', []],
  [/lunge|afundo|passada|bulgar|split squat|step.?up/, 'quadriceps', ['glutes', 'hamstrings']],
  [/squat|agachamento|leg press|\bhack\b|goblet/, 'quadriceps', ['glutes', 'hamstrings', 'adductors']],
  [/wrist|punho|forearm|antebraco|farmer|grip/, 'forearms', []],
  [/tricep|pushdown|push down|skull|testa|frances|\bdips?\b|paralela|mergulho/, 'triceps', ['chest', 'shoulders']],
  [/hammer|martelo/, 'biceps', ['forearms']],
  [/curl|rosca/, 'biceps', ['forearms']],
  [/oblique|obliquo|russian twist|woodchop|side bend|side plank|prancha lateral/, 'obliques', ['abdominals']],
  [/crunch|abdominal|sit.?up|leg raise|elevacao de pernas|plank|prancha|ab wheel|roda abdominal|hanging|\babs?\b/, 'abdominals', ['obliques']],
  [/neck|pescoco/, 'neck', []],
  [/raise|elevacao/, 'shoulders', []],
];

const CARDIO = /\brun(ning)?\b|corrida|treadmill|esteira|bike|cycling|bicicleta|spinning|elliptical|eliptico|rowing machine|remo ergometro|\bergometro\b|stair|escada|jump rope|pular corda|walk|caminhada|hiit|swim|natacao|cardio/;
const PERNA_COMPOSTO = /squat|agachamento|leg press|\bhack\b|deadlift|terra|stiff|\brdl\b|romanian|lunge|afundo|passada|bulgar|hip thrust|pelvica|step.?up|good morning|bom dia|clean|snatch|thruster|swing|goblet/;
const SUPERIOR_COMPOSTO = /bench|supino|press|desenvolvimento|\brow\b|remada|pull.?up|barra fixa|chin.?up|pull.?down|puxada|\bdips?\b|paralela|push.?up|flexao de braco|military|\bohp\b/;

/** Descobre os grupos de um exercício pelo nome. → { primario, secundarios } (ou primario null) */
export function gruposPeloNome(titulo) {
  const t = semAcento(titulo);
  for (const [regra, primario, secundarios] of POR_NOME) if (regra.test(t)) return { primario, secundarios };
  return { primario: null, secundarios: [] };
}

/** 'cardio' | 'perna' (composto de perna) | 'superior' (composto de tronco) | 'core' | 'isolado' */
export function classeDoExercicio(titulo, primario) {
  const t = semAcento(titulo);
  if (primario === 'cardio') return 'cardio';
  // exercício de força conhecido nunca é cardio ("walking lunge" tem "walk" no nome)
  if (!POR_NOME.some(([regra]) => regra.test(t)) && CARDIO.test(t)) return 'cardio';
  if (PERNA_COMPOSTO.test(t)) return 'perna';
  if (SUPERIOR_COMPOSTO.test(t)) return 'superior';
  if (primario === 'abdominals' || primario === 'obliques') return 'core';
  return 'isolado';
}

const TIPOS_DE_SERIE = ['normal', 'warmup', 'dropset', 'failure'];
const positivo = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/**
 * Deixa um exercício no formato do app. Aceita o grupo que vier (do Hevy) e
 * completa pelo nome quando faltar. Os grupos "cardio", "full_body" e "other"
 * do Hevy não são músculos: viram classe ou são inferidos.
 */
export function normalizarExercicio({ titulo, primario = null, secundarios = [], descansoSeg = null, series = [] }) {
  const nome = String(titulo ?? '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Exercício';
  const peloNome = gruposPeloNome(nome);
  const corpoTodo = primario === 'full_body';
  const cardio = primario === 'cardio';
  let p = IDS.has(primario) ? primario : peloNome.primario;
  let s = (Array.isArray(secundarios) ? secundarios : []).filter((g) => IDS.has(g) && g !== p);
  if (!s.length && !IDS.has(primario)) s = peloNome.secundarios.filter((g) => g !== p);
  if (corpoTodo && !p) {
    p = 'quadriceps';
    s = ['glutes', 'hamstrings', 'chest', 'shoulders', 'lats', 'abdominals'];
  }
  const classe = classeDoExercicio(nome, cardio ? 'cardio' : p);
  if (classe === 'cardio' && !p) {
    p = 'quadriceps';
    s = ['calves', 'hamstrings', 'glutes'];
  }
  return {
    titulo: nome,
    primario: p,
    secundarios: [...new Set(s)].slice(0, 8),
    classe,
    ...(positivo(descansoSeg) ? { descansoSeg: Math.min(900, Math.round(descansoSeg)) } : {}),
    series: (Array.isArray(series) ? series : []).slice(0, 40).map((x) => ({
      tipo: TIPOS_DE_SERIE.includes(x?.tipo) ? x.tipo : 'normal',
      kg: positivo(x?.kg),
      reps: positivo(x?.reps),
      seg: positivo(x?.seg),
      m: positivo(x?.m),
    })),
  };
}

// ---------- músculos ativados ----------

/** Quanto uma série conta pro volume de um grupo. */
const PESO_DA_SERIE = { normal: 1, failure: 1.15, dropset: 0.6, warmup: 0.3 };
const PARTE_DO_SECUNDARIO = 0.5;

/** Séries-equivalentes por grupo: { chest: 7.5, triceps: 5, … } */
export function volumePorGrupo(exercicios = []) {
  const v = {};
  for (const e of exercicios) {
    if (e.classe === 'cardio') continue;
    const n = (e.series ?? []).reduce((s, x) => s + (PESO_DA_SERIE[x.tipo] ?? 1), 0);
    if (!n) continue;
    if (e.primario) v[e.primario] = (v[e.primario] ?? 0) + n;
    for (const g of e.secundarios ?? []) v[g] = (v[g] ?? 0) + n * PARTE_DO_SECUNDARIO;
  }
  for (const g of Object.keys(v)) v[g] = Math.round(v[g] * 10) / 10;
  return v;
}

/**
 * Volume → ativação de 0 a 1, saturando: as primeiras séries acendem muito, as
 * últimas quase nada. `meia` = séries que levam a ~63% (5 num treino, 10 numa semana).
 */
export function ativacoes(volume, meia = 5) {
  const a = {};
  for (const [g, s] of Object.entries(volume)) if (s > 0) a[g] = Math.round((1 - Math.exp(-s / meia)) * 100) / 100;
  return a;
}

export function somarVolumes(volumes) {
  const v = {};
  for (const um of volumes) for (const [g, s] of Object.entries(um ?? {})) v[g] = Math.round(((v[g] ?? 0) + s) * 10) / 10;
  return v;
}

// ---------- gasto ----------

// MET bruto durante a série (1 MET = repouso). Agachar e levantar do chão
// movem muito mais massa que uma rosca.
const MET_DA_SERIE = { perna: 8, superior: 6, isolado: 4.5, core: 4 };
/** Entre as séries o corpo segue acelerado: ~2,8 MET. */
const MET_DO_DESCANSO = 2.8;
/** Descanso típico depois de cada série, quando o treino não diz. */
const DESCANSO_SEG = { perna: 180, superior: 150, isolado: 90, core: 60 };
/** Consumo de oxigênio que continua elevado depois do treino de força. */
const POS_TREINO = 0.08;

// Cardio, por tipo:
//   porKm      kcal líquidas por kg por km (andar e correr), quando a série traz a distância
//   met        MET bruto, quando só há o tempo
//   passosMin  passos por minuto que o relógio conta nessa atividade. Esses passos
//              saem da contagem do dia (energia.js), senão a caminhada registrada
//              entraria duas vezes: pelos passos e pelo treino
//   kmh        ritmo típico, pra estimar o tempo de uma série que só tem distância
//   repsMin    idem, pra quem só conta repetições (pular corda)
const CAMINHADA = { porKm: 0.5, met: 3.5, passosMin: 110, kmh: 5 };
const CORRIDA = { porKm: 0.9, met: 8.3, passosMin: 165, kmh: 9.5 };
// esteira sem ritmo conhecido: caminhada rápida (quem corre costuma anotar a distância)
const ESTEIRA = { ...CAMINHADA, met: 4.3, esteira: true };
const CARDIO_PADRAO = { met: 6 };
const CARDIO_TIPOS = [
  [/treadmill|esteira/, ESTEIRA],
  [/walk|caminhada|hik|trilha/, CAMINHADA],
  [/\brun(ning)?\b|corrida|\bjog/, CORRIDA],
  [/bike|cycling|bicicleta|spinning/, { met: 6.8, kmh: 20 }],
  [/elliptical|eliptico/, { met: 5, kmh: 8 }],
  [/row|remo/, { met: 7, kmh: 13 }],
  [/stair|escada/, { met: 8.8, passosMin: 80 }],
  [/jump rope|pular corda/, { met: 11, repsMin: 120 }],
  [/swim|natacao/, { met: 6, kmh: 2.5 }],
  [/hiit/, { met: 8 }],
];
/** Na esteira, quem diz se foi caminhada ou corrida é o ritmo: de 7 km/h pra cima é corrida. */
const KMH_DE_CORRIDA = 7;

// Tetos contra erro de digitação (5.000.000 m numa série não pode virar 380 mil kcal).
const MAX_SEG_DE_CARDIO = 4 * 3600;
const MAX_M_DE_CARDIO = 60000;
/** O mesmo teto de quando a pessoa corrige o gasto à mão. */
export const MAX_KCAL_DO_TREINO = 5000;

const tipoDoCardio = (titulo) => {
  const t = semAcento(titulo);
  return CARDIO_TIPOS.find(([regra]) => regra.test(t))?.[1] ?? CARDIO_PADRAO;
};

/**
 * Um exercício de cardio. → { kcal, seg, passos, semTempo }
 * `passos` = quantos passos o relógio deve ter contado ali; `semTempo` = nenhuma
 * série trouxe tempo, distância ou repetições que dessem pra virar tempo.
 */
function gastoDoCardio(e, { pesoKg, alturaCm = null, sexo = 'm' }) {
  const base = tipoDoCardio(e.titulo);
  let kcal = 0;
  let seg = 0;
  let passos = 0;
  for (const s of e.series ?? []) {
    const m = Math.min(s.m ?? 0, MAX_M_DE_CARDIO);
    let dur = Math.min(s.seg ?? 0, MAX_SEG_DE_CARDIO);
    let tipo = base;
    if (base.esteira && m && dur) tipo = (m / dur) * 3.6 >= KMH_DE_CORRIDA ? CORRIDA : CAMINHADA;
    if (!dur && m && tipo.kmh) dur = (m / 1000 / tipo.kmh) * 3600;
    if (!dur && s.reps && tipo.repsMin) dur = (s.reps / tipo.repsMin) * 60;
    dur = Math.min(dur, MAX_SEG_DE_CARDIO);
    if (tipo.porKm && m) kcal += tipo.porKm * pesoKg * (m / 1000);
    else if (dur) kcal += (tipo.met - 1) * pesoKg * (dur / 3600);
    seg += dur;
    if (tipo.passosMin) {
      // andando, a distância dividida pela passada dá exatamente os passos do modelo de passos
      const pelaDistancia = tipo === CAMINHADA && m && alturaCm > 0;
      passos += pelaDistancia ? m / comprimentoDoPasso(alturaCm, sexo) : (dur / 60) * tipo.passosMin;
    }
  }
  return { kcal, seg, passos, semTempo: seg === 0 && (e.series ?? []).length > 0, met: base.met, passosMin: base.passosMin ?? 0 };
}

/** Tempo sob tensão de uma série: ~3 s por repetição mais o ajuste, entre 12 e 90 s. */
const segundosDaSerie = (s) => (s.seg ? Math.min(s.seg, 600) : Math.min(90, Math.max(12, (s.reps ?? 10) * 3 + 4)));

/**
 * Quanto um treino gastou ALÉM do repouso (o basal já conta as horas do dia).
 *   pesoKg       peso da pessoa no dia
 *   duracaoMin   duração real, se houver (início e fim do Hevy); senão é estimada
 *   alturaCm, sexo   pra passada (os passos do cardio a pé)
 * → { kcal, duracaoMin, series, passos, estimada, partes: { series, descanso, cardio, posTreino } }
 */
export function gastoDoTreino(exercicios = [], { pesoKg, duracaoMin = null, alturaCm = null, sexo = 'm' } = {}) {
  if (!(pesoKg > 0)) return { kcal: 0, duracaoMin: duracaoMin ?? 0, series: 0, passos: 0, estimada: duracaoMin == null, partes: { series: 0, descanso: 0, cardio: 0, posTreino: 0 } };
  let kcalSeries = 0;
  let segSeries = 0;
  let descansoPadrao = 0;
  let nSeries = 0;
  let kcalCardio = 0;
  let segCardio = 0;
  let passosCardio = 0;
  const cardioSemTempo = [];

  for (const e of exercicios) {
    if (e.classe === 'cardio') {
      const c = gastoDoCardio(e, { pesoKg, alturaCm, sexo });
      if (c.semTempo) cardioSemTempo.push(c);
      kcalCardio += c.kcal;
      segCardio += c.seg;
      passosCardio += c.passos;
      continue;
    }
    const met = MET_DA_SERIE[e.classe] ?? MET_DA_SERIE.isolado;
    for (const s of e.series ?? []) {
      const seg = segundosDaSerie(s);
      const esforco = s.tipo === 'warmup' ? 0.7 : s.tipo === 'failure' ? 1.1 : 1;
      kcalSeries += (met * esforco - 1) * pesoKg * (seg / 3600);
      segSeries += seg;
      descansoPadrao += s.tipo === 'dropset' ? 15 : s.tipo === 'warmup' ? 60 : e.descansoSeg ?? DESCANSO_SEG[e.classe] ?? 90;
      nSeries++;
    }
  }

  if (duracaoMin != null) {
    const real = duracaoMin * 60;
    // cardio anotado sem tempo ("Cycling" só com o nome): fica com o que sobra do relógio
    const sobra = real - segSeries - descansoPadrao - segCardio;
    if (cardioSemTempo.length && sobra > 60) {
      const cada = Math.min(MAX_SEG_DE_CARDIO, sobra / cardioSemTempo.length);
      for (const c of cardioSemTempo) {
        kcalCardio += (c.met - 1) * pesoKg * (cada / 3600);
        passosCardio += (cada / 60) * c.passosMin;
        segCardio += cada;
      }
    }
    // e o cardio não dura mais que o treino inteiro (72.000 s digitados num treino de 1 h)
    if (segCardio > real) {
      const corte = real / segCardio;
      kcalCardio *= corte;
      passosCardio *= corte;
      segCardio = real;
    }
  }

  // Com a duração real, o descanso é o que sobra do relógio — mas preso entre
  // meio e o dobro do típico, pra um treino esquecido aberto não virar 4 h de gasto.
  let segDescanso = descansoPadrao;
  if (duracaoMin != null && nSeries > 0) {
    const sobra = duracaoMin * 60 - segSeries - segCardio;
    segDescanso = Math.min(descansoPadrao * 2, Math.max(descansoPadrao * 0.5, sobra));
  }
  const kcalDescanso = (MET_DO_DESCANSO - 1) * pesoKg * (segDescanso / 3600);
  const posTreino = (kcalSeries + kcalDescanso) * POS_TREINO;
  const total = Math.min(MAX_KCAL_DO_TREINO, kcalSeries + kcalDescanso + kcalCardio + posTreino);

  return {
    kcal: Math.round(total),
    duracaoMin: Math.round(duracaoMin ?? (segSeries + segDescanso + segCardio) / 60),
    series: nSeries,
    /** passos que o relógio contou durante o cardio a pé deste treino */
    passos: Math.round(passosCardio),
    estimada: duracaoMin == null,
    partes: {
      series: Math.round(kcalSeries),
      descanso: Math.round(kcalDescanso),
      cardio: Math.round(kcalCardio),
      posTreino: Math.round(posTreino),
    },
  };
}

/** Atividade lançada à mão: nome, minutos e intensidade. */
export const INTENSIDADES = [
  { id: 'leve', nome: 'Leve', met: 3.5 },
  { id: 'moderada', nome: 'Moderada', met: 5 },
  { id: 'forte', nome: 'Forte', met: 7 },
  { id: 'maxima', nome: 'No limite', met: 9.5 },
];

export function gastoPorTempo({ pesoKg, minutos, intensidade = 'moderada' }) {
  const met = INTENSIDADES.find((i) => i.id === intensidade)?.met ?? 5;
  return Math.min(MAX_KCAL_DO_TREINO, Math.round((met - 1) * pesoKg * (minutos / 60)));
}

// Atividade lançada à mão, pelo nome: passos por minuto que o relógio conta nela.
// Num jogo a pessoa corre, anda e para: a média fica bem abaixo de uma corrida.
const PASSOS_POR_NOME = [
  // sobre rodas, na água ou sentado não tem passo ("andar de bicicleta" não é caminhada)
  [/bicicleta|bike|pedal|cicl|spinning|natacao|nadar|swim|remo|\brow|patins|skate|surf|cavalo/, 0],
  [/corrida|correr|\brun|\bjog|trote/, 165],
  [/caminhada|caminhar|\bandar\b|\bwalk|trilha|hik|passeio|esteira|treadmill/, 110],
  [/futebol|futsal|society|soccer|basquete|basket|handebol|tenis|tennis|padel|volei|rugby|danca|dance|zumba|escada|stair/, 80],
];

/**
 * Passos que o relógio deve ter contado numa atividade lançada à mão (0 se ela
 * não é a pé: bicicleta, natação, musculação). Saem da contagem do dia.
 */
export function passosPorTempo({ nome, minutos }) {
  const t = semAcento(nome);
  const porMin = PASSOS_POR_NOME.find(([regra]) => regra.test(t))?.[1] ?? 0;
  return Math.round(porMin * Math.max(0, Number(minutos) || 0));
}

// ---------- modelos prontos (pra quem não usa o Hevy) ----------

const ex = (titulo, primario, secundarios, n, reps) => normalizarExercicio({ titulo, primario, secundarios, series: Array.from({ length: n }, () => ({ tipo: 'normal', reps })) });

export const MODELOS = [
  {
    id: 'push',
    nome: 'Push',
    detalhe: 'peito, ombros e tríceps',
    exercicios: [
      ex('Supino reto', 'chest', ['triceps', 'shoulders'], 4, 8),
      ex('Supino inclinado com halteres', 'chest', ['shoulders', 'triceps'], 3, 10),
      ex('Desenvolvimento', 'shoulders', ['triceps', 'traps'], 3, 10),
      ex('Elevação lateral', 'shoulders', [], 3, 15),
      ex('Tríceps na polia', 'triceps', [], 3, 12),
      ex('Tríceps testa', 'triceps', [], 3, 12),
    ],
  },
  {
    id: 'pull',
    nome: 'Pull',
    detalhe: 'costas, bíceps e posterior de ombro',
    exercicios: [
      ex('Puxada na frente', 'lats', ['biceps', 'upper_back'], 4, 10),
      ex('Remada curvada', 'upper_back', ['lats', 'biceps', 'lower_back'], 4, 8),
      ex('Remada baixa', 'upper_back', ['lats', 'biceps'], 3, 12),
      ex('Face pull', 'shoulders', ['upper_back', 'traps'], 3, 15),
      ex('Rosca direta', 'biceps', ['forearms'], 3, 10),
      ex('Rosca martelo', 'biceps', ['forearms'], 3, 12),
    ],
  },
  {
    id: 'legs',
    nome: 'Legs',
    detalhe: 'quadríceps, posteriores, glúteos e panturrilhas',
    exercicios: [
      ex('Agachamento', 'quadriceps', ['glutes', 'hamstrings', 'adductors', 'lower_back'], 4, 8),
      ex('Leg press', 'quadriceps', ['glutes', 'hamstrings'], 3, 12),
      ex('Stiff', 'hamstrings', ['glutes', 'lower_back'], 3, 10),
      ex('Cadeira extensora', 'quadriceps', [], 3, 15),
      ex('Mesa flexora', 'hamstrings', [], 3, 12),
      ex('Panturrilha em pé', 'calves', [], 4, 15),
    ],
  },
  {
    id: 'superior',
    nome: 'Superior',
    detalhe: 'tronco e braços',
    exercicios: [
      ex('Supino reto', 'chest', ['triceps', 'shoulders'], 4, 8),
      ex('Remada curvada', 'upper_back', ['lats', 'biceps'], 4, 8),
      ex('Desenvolvimento', 'shoulders', ['triceps'], 3, 10),
      ex('Puxada na frente', 'lats', ['biceps'], 3, 10),
      ex('Rosca direta', 'biceps', ['forearms'], 3, 12),
      ex('Tríceps na polia', 'triceps', [], 3, 12),
    ],
  },
  {
    id: 'inferior',
    nome: 'Inferior',
    detalhe: 'pernas e core',
    exercicios: [
      ex('Agachamento', 'quadriceps', ['glutes', 'hamstrings', 'adductors'], 4, 8),
      ex('Levantamento terra', 'hamstrings', ['glutes', 'lower_back', 'traps'], 3, 6),
      ex('Afundo', 'quadriceps', ['glutes', 'hamstrings'], 3, 10),
      ex('Mesa flexora', 'hamstrings', [], 3, 12),
      ex('Panturrilha em pé', 'calves', [], 4, 15),
      ex('Prancha', 'abdominals', ['obliques'], 3, 20),
    ],
  },
  {
    id: 'corpo-todo',
    nome: 'Corpo todo',
    detalhe: 'um pouco de tudo',
    exercicios: [
      ex('Agachamento', 'quadriceps', ['glutes', 'hamstrings'], 3, 8),
      ex('Supino reto', 'chest', ['triceps', 'shoulders'], 3, 8),
      ex('Remada curvada', 'upper_back', ['lats', 'biceps'], 3, 10),
      ex('Desenvolvimento', 'shoulders', ['triceps'], 3, 10),
      ex('Stiff', 'hamstrings', ['glutes', 'lower_back'], 3, 10),
      ex('Abdominal', 'abdominals', ['obliques'], 3, 15),
    ],
  },
];

/**
 * Monta o treino do dia a partir de uma lista de exercícios (de onde vier).
 * É o que fica gravado no dia: nome, gasto, duração e o volume por grupo.
 */
export function montarTreino({ nome, origem, exercicios, pesoKg, alturaCm = null, sexo = 'm', duracaoMin = null, extra = {} }) {
  const lista = exercicios.map((e) => (e.classe ? e : normalizarExercicio(e)));
  const gasto = gastoDoTreino(lista, { pesoKg, alturaCm, sexo, duracaoMin });
  return {
    nome: String(nome ?? 'Treino').slice(0, 80),
    origem,
    kcal: gasto.kcal,
    ...(gasto.passos > 0 ? { passos: gasto.passos } : {}),
    duracaoMin: gasto.duracaoMin,
    duracaoEstimada: gasto.estimada,
    series: gasto.series,
    partes: gasto.partes,
    volume: volumePorGrupo(lista),
    exercicios: lista.map((e) => ({ titulo: e.titulo, primario: e.primario, classe: e.classe, series: e.series.length })),
    ...extra,
  };
}

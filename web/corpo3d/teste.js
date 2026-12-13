// Bancada de teste do corpo 3D: controles de peso/gordura/sexo, vistas e treinos de exemplo.
// Não faz parte do app; serve para olhar o módulo isolado e para as capturas automáticas.

import { GRUPOS, corDaAtivacao, criarCorpo3D, suportaWebGL } from './index.js';

const TREINOS = {
  push: { chest: 1, triceps: 0.85, shoulders: 0.7, abdominals: 0.18, forearms: 0.1 },
  pull: { lats: 1, upper_back: 0.85, biceps: 0.9, traps: 0.6, forearms: 0.45, lower_back: 0.35, shoulders: 0.22 },
  legs: { quadriceps: 1, glutes: 0.9, hamstrings: 0.72, calves: 0.6, adductors: 0.42, abductors: 0.35, lower_back: 0.28, abdominals: 0.15 },
  nenhum: {},
};
const NOMES = Object.fromEntries(GRUPOS.map((g) => [g.id, g.nome]));

const url = new URLSearchParams(location.search);
const num = (nome, padrao) => (url.has(nome) && Number.isFinite(+url.get(nome)) ? +url.get(nome) : padrao);
const $ = (id) => document.getElementById(id);

const pessoa = {
  sexo: url.get('sexo') === 'f' ? 'f' : 'm',
  alturaCm: num('altura', 176),
  pesoKg: num('peso', 82),
  bf: num('bf', 20) / 100,
};
/** Ativações pedidas pela URL: um treino de exemplo, ou um grupo só (so=chest). */
function ativacoesDaUrl() {
  if (url.has('so')) return Object.fromEntries(url.get('so').split(',').map((par) => par.split(':')).map(([id, v]) => [id, v === undefined ? 1 : +v]));
  return TREINOS[url.get('preset')] || {};
}
const opcoesBase = {
  ...pessoa,
  ativacoes: ativacoesDaUrl(),
  passo: url.has('passo') ? num('passo', 1.25) / 100 : undefined,
  suavizar: url.get('aa') !== '0',
};

if (!suportaWebGL()) {
  $('diag').textContent = 'Este navegador não tem WebGL 2.';
  window.__erro = 'sem WebGL';
} else if (url.has('prancha')) {
  prancha().catch(falhou);
} else {
  bancada().catch(falhou);
}

function falhou(erro) {
  console.error(erro);
  window.__erro = String(erro && erro.stack ? erro.stack : erro);
  $('diag').textContent = window.__erro;
}

/** Várias vistas do mesmo corpo lado a lado (prancha=0,40,90,180 → ângulos em graus). */
async function prancha() {
  document.body.classList.add('prancha');
  const grade = $('prancha');
  grade.hidden = false;
  const angulos = url.get('prancha').split(',').map(Number);
  const corpos = [];
  for (const angulo of angulos) {
    const caixa = document.createElement('div');
    grade.appendChild(caixa);
    const corpo = await criarCorpo3D(caixa, { ...opcoesBase, angulo, interativo: false });
    if (url.has('destaque')) corpo.destacar(url.get('destaque'));
    corpos.push(corpo);
  }
  window.__corpos = corpos;
  window.__corpo = corpos[0];
  await new Promise((ok) => setTimeout(ok, 400));
  window.__pronto = true;
}

async function bancada() {
  if (url.has('nu')) document.body.classList.add('nu');
  const corpo = await criarCorpo3D($('palco'), {
    ...opcoesBase,
    angulo: num('angulo', url.get('vista') === 'costas' ? 180 : 0),
    girarSozinho: url.has('girar'),
  });
  window.__corpo = corpo;

  // legenda com a mesma rampa da malha
  const paradas = Array.from({ length: 25 }, (_, i) => `${corDaAtivacao(i / 24)} ${((i / 24) * 100).toFixed(1)}%`);
  $('barra').style.background = `linear-gradient(90deg, ${paradas.join(', ')})`;

  // vistas
  const vista = (qual) => {
    corpo.mostrar(qual);
    $('btFrente').classList.toggle('ativo', qual === 'frente');
    $('btCostas').classList.toggle('ativo', qual === 'costas');
  };
  $('btFrente').onclick = () => vista('frente');
  $('btCostas').onclick = () => vista('costas');
  if (url.get('vista') === 'costas') vista('costas');

  // treinos de exemplo
  for (const botao of document.querySelectorAll('[data-preset]')) {
    botao.onclick = () => {
      corpo.definirAtivacoes(TREINOS[botao.dataset.preset]);
      for (const b of document.querySelectorAll('[data-preset]')) b.classList.toggle('ativo', b === botao && botao.dataset.preset !== 'nenhum');
    };
    botao.classList.toggle('ativo', botao.dataset.preset === url.get('preset'));
  }
  let girando = url.has('girar');
  $('btGirar').classList.toggle('ativo', girando);
  $('btGirar').onclick = () => {
    girando = !girando;
    corpo.girarSozinho(girando);
    $('btGirar').classList.toggle('ativo', girando);
  };

  // toque nos músculos
  let somem = 0;
  corpo.aoTocar(({ grupo }) => {
    corpo.destacar(grupo);
    window.__tocado = grupo;
    const selo = $('tocado');
    selo.textContent = grupo ? NOMES[grupo] : '';
    selo.classList.toggle('visivel', !!grupo);
    clearTimeout(somem);
    if (grupo) {
      somem = setTimeout(() => {
        selo.classList.remove('visivel');
        corpo.destacar(null);
      }, 2600);
    }
  });
  if (url.has('destaque')) corpo.destacar(url.get('destaque'));

  // corpo
  const escrever = () => {
    $('pesoV').textContent = `${pessoa.pesoKg.toLocaleString('pt-BR')} kg`;
    $('bfV').textContent = `${(pessoa.bf * 100).toLocaleString('pt-BR')}%`;
    $('alturaV').textContent = `${(pessoa.alturaCm / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} m`;
    $('bfTexto').textContent = `${Math.round(pessoa.bf * 100)}%`;
    $('pesoTexto').textContent = `gordura · ${pessoa.pesoKg.toLocaleString('pt-BR')} kg`;
    $('sexoM').classList.toggle('ativo', pessoa.sexo === 'm');
    $('sexoF').classList.toggle('ativo', pessoa.sexo === 'f');
  };
  const mudar = async () => {
    escrever();
    await corpo.atualizarCorpo(pessoa);
    diagnostico();
  };
  $('peso').value = pessoa.pesoKg;
  $('bf').value = pessoa.bf * 100;
  $('altura').value = pessoa.alturaCm;
  $('peso').oninput = (ev) => ((pessoa.pesoKg = +ev.target.value), mudar());
  $('bf').oninput = (ev) => ((pessoa.bf = +ev.target.value / 100), mudar());
  $('altura').oninput = (ev) => ((pessoa.alturaCm = +ev.target.value), mudar());
  $('sexoM').onclick = () => ((pessoa.sexo = 'm'), mudar());
  $('sexoF').onclick = () => ((pessoa.sexo = 'f'), mudar());

  function diagnostico() {
    const i = corpo.info;
    if (!i.medidas) return;
    const t = i.tempos || {};
    $('diag').textContent =
      `${i.triangulos.toLocaleString('pt-BR')} triângulos · ${i.vertices.toLocaleString('pt-BR')} vértices\n` +
      `malha em ${i.msGeracao.toFixed(0)} ms (ajuste ${fmt(t.ajuste)} · campo ${fmt(t.campo)} · cubos ${fmt(t.cubos)} · vértices ${fmt(t.vertices)} · oclusão ${fmt(t.oclusao)})\n` +
      `músculo ×${i.medidas.m.toFixed(3)} · gordura ${(i.medidas.t * 1000).toFixed(1)} mm · ${i.quadros} quadros desenhados${i.parado ? ' · parado' : ''}`;
  }
  const fmt = (v) => (v === undefined ? '–' : v.toFixed(0));
  escrever();
  diagnostico();
  setInterval(diagnostico, 500);
  await new Promise((ok) => setTimeout(ok, 300));
  window.__pronto = true;
}

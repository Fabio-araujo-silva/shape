// Ajustes da pessoa: metas do dia, perfil, as refeições do diário e os
// números finos do gasto (kcal por passo, por andar e o "dia a dia").
import { kcalPorAndar, kcalPorPasso, FATOR_DIA_A_DIA } from '../../../nucleo/energia.js';
import { IDADE_MAXIMA, IDADE_MINIMA, nascimentoValido, REFEICOES_PADRAO, RITMOS, refeicoesDe } from '../../../nucleo/metas.js';
import { api } from '../api.js';
import { avisar, comBotao } from '../avisos.js';
import { $, html, lerNumero, num } from '../dom.js';
import { loja, salvarPerfil } from '../estado.js';
import { abrirFolha } from '../folha.js';
import { icone } from '../icones.js';
import { contaDaSugestao } from './sugestao.js';

const v = (n) => (n == null ? '' : String(n).replace('.', ','));

// ---------- metas ----------

export function abrirMetas() {
  const p = loja.perfil ?? {};
  const m = p.metas ?? {};
  let ritmo = p.ritmo ?? 'manter';
  let soma = p.somarExercicio === true;

  const folha = abrirFolha({
    titulo: 'Metas do dia',
    conteudo: html`<form id="f-metas">
      <label class="campo"><span>Calorias</span><span class="com-unidade"><input name="kcal" inputmode="numeric" autocomplete="off" value="${v(m.kcal)}"><i>kcal</i></span></label>
      <div class="campos-3" style="margin-top:12px">
        <label class="campo"><span>Proteína</span><span class="com-unidade"><input name="p" inputmode="numeric" autocomplete="off" value="${v(m.p)}"><i>g</i></span></label>
        <label class="campo"><span>Gordura</span><span class="com-unidade"><input name="g" inputmode="numeric" autocomplete="off" value="${v(m.g)}"><i>g</i></span></label>
        <label class="campo"><span>Carbo</span><span class="com-unidade"><input name="c" inputmode="numeric" autocomplete="off" value="${v(m.c)}"><i>g</i></span></label>
      </div>
      <p class="fraco nota-p" id="conta-macros"></p>
      <div class="campos-2" style="margin-top:12px">
        <label class="campo"><span>Água</span><span class="com-unidade"><input name="aguaMl" inputmode="numeric" autocomplete="off" value="${v(m.aguaMl)}"><i>ml</i></span></label>
        <label class="campo"><span>Copo ou garrafa</span><span class="com-unidade"><input name="copoMl" inputmode="numeric" autocomplete="off" value="${v(p.copoMl ?? 250)}"><i>ml</i></span></label>
      </div>
      <label class="campo" style="margin-top:12px"><span>Passos</span><span class="com-unidade"><input name="passos" inputmode="numeric" autocomplete="off" value="${v(m.passos)}"><i>passos</i></span></label>

      <div class="bloco">
        <button type="button" class="chave" role="switch" aria-checked="${soma}" data-acao="soma">
          <span><b>Somar o exercício à meta</b><small>Treinou ou andou além da meta de passos, pode comer mais (a meta de calorias já conta com esses passos). Desligado, a meta de calorias é fixa.</small></span><i></i>
        </button>
      </div>

      <div class="bloco">
        <p class="rotulo">Recalcular pelo meu corpo</p>
        <label class="campo" style="margin-top:8px"><span>Ritmo</span><select name="ritmo">${RITMOS.map((r) => html`<option value="${r.id}" ${r.id === ritmo ? 'selected' : ''}>${r.nome}</option>`)}</select></label>
        <button type="button" class="botao suave largo" style="margin-top:10px" data-acao="sugerir">Preencher com a sugestão</button>
        <div id="conta-sugestao" aria-live="polite"></div>
      </div>
      <div class="folha-acoes presa"><button class="botao largo" data-acao="salvar">Salvar metas</button></div>
    </form>`,
    acoes: {
      soma: (el) => {
        soma = !soma;
        el.setAttribute('aria-checked', String(soma));
      },
      sugerir: (botao) =>
        comBotao(botao, async () => {
          const f = $('#f-metas', folha.corpo);
          ritmo = f.ritmo.value;
          const passos = lerNumero(f.passos.value);
          const r = await api('GET', `/metas/sugestao?ritmo=${ritmo}${passos >= 0 && f.passos.value.trim() ? `&passos=${Math.round(passos)}` : ''}`);
          for (const campo of ['kcal', 'p', 'g', 'c', 'aguaMl']) f[campo].value = r.metas[campo];
          if (!f.passos.value.trim()) f.passos.value = r.metas.passos;
          conta();
          $('#conta-sugestao', folha.corpo).innerHTML = contaDaSugestao(r.conta, r.metas.kcal).toString();
          avisar('Sugestão preenchida. Confira e salve.');
        }),
      salvar: (botao, evento) => {
        evento.preventDefault();
        return comBotao(botao, async () => {
          const f = $('#f-metas', folha.corpo);
          const metas = {};
          for (const campo of ['kcal', 'p', 'g', 'c', 'aguaMl', 'passos']) {
            const n = lerNumero(f[campo].value);
            if (n == null || n < 0) throw new Error('Preencha todas as metas.');
            metas[campo] = Math.round(n);
          }
          const copoMl = lerNumero(f.copoMl.value);
          if (!(copoMl >= 50 && copoMl <= 3000)) throw new Error('Tamanho do copo entre 50 e 3.000 ml.');
          await salvarPerfil({ metas, copoMl: Math.round(copoMl), somarExercicio: soma, ritmo: f.ritmo.value });
          folha.fechar();
          avisar('Metas salvas');
        });
      },
    },
  });

  // a soma dos macros em calorias, pra bater com a meta
  function conta() {
    const f = $('#f-metas', folha.corpo);
    const [p2, g2, c2, k] = ['p', 'g', 'c', 'kcal'].map((campo) => lerNumero(f[campo].value) ?? 0);
    const dosMacros = p2 * 4 + c2 * 4 + g2 * 9;
    $('#conta-macros', folha.corpo).textContent = `Os macros somam ${num(dosMacros)} kcal${k ? ` (${dosMacros > k ? '+' : '−'}${num(Math.abs(dosMacros - k))} em relação à meta)` : ''}.`;
  }
  $('#f-metas', folha.corpo).addEventListener('input', conta);
  conta();
}

// ---------- perfil ----------

export function abrirPerfil() {
  const p = loja.perfil ?? {};
  let sexo = p.sexo ?? 'm';
  const folha = abrirFolha({
    titulo: 'Seu perfil',
    conteudo: html`<form id="f-perfil">
      <div>
        <p class="rotulo">Sexo (entra nas fórmulas de gasto e de gordura)</p>
        <div class="pilulas" style="margin-top:8px">
          <button type="button" class="pilula" data-acao="sexo" data-v="m" aria-pressed="${sexo === 'm'}">Masculino</button>
          <button type="button" class="pilula" data-acao="sexo" data-v="f" aria-pressed="${sexo === 'f'}">Feminino</button>
        </div>
      </div>
      <label class="campo" style="margin-top:14px"><span>Data de nascimento</span><input name="nascimento" type="date" min="${Number(loja.hoje.slice(0, 4)) - IDADE_MAXIMA}-01-01" max="${Number(loja.hoje.slice(0, 4)) - IDADE_MINIMA}${loja.hoje.slice(4)}" value="${p.nascimento ?? ''}"></label>
      <label class="campo" style="margin-top:12px"><span>Altura</span><span class="com-unidade"><input name="alturaCm" inputmode="numeric" autocomplete="off" value="${v(p.alturaCm)}"><i>cm</i></span></label>
      <p class="fraco nota-p">O peso e as medidas ficam na aba Corpo. Fuso horário do seu dia: ${p.fuso ?? 'o do aparelho'}.</p>
      <div class="folha-acoes"><button class="botao largo" data-acao="salvar">Salvar</button></div>
    </form>`,
    acoes: {
      sexo: (el) => {
        sexo = el.dataset.v;
        for (const b of folha.corpo.querySelectorAll('[data-acao="sexo"]')) b.setAttribute('aria-pressed', String(b === el));
      },
      salvar: (botao, evento) => {
        evento.preventDefault();
        return comBotao(botao, async () => {
          const f = $('#f-perfil', folha.corpo);
          const alturaCm = lerNumero(f.alturaCm.value);
          if (!(alturaCm >= 100 && alturaCm <= 250)) throw new Error('Altura em centímetros (ex.: 175).');
          if (!f.nascimento.value) throw new Error('Preencha a data de nascimento.');
          if (!nascimentoValido(f.nascimento.value, loja.hoje)) throw new Error(`As contas do app valem pra adultos: a idade precisa ficar entre ${IDADE_MINIMA} e ${IDADE_MAXIMA} anos.`);
          await salvarPerfil({ sexo, nascimento: f.nascimento.value, alturaCm });
          folha.fechar();
          avisar('Perfil salvo');
        });
      },
    },
  });
}

// ---------- refeições ----------

const novoId = (nome, usados) => {
  const base = nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'refeicao';
  let id = base;
  for (let i = 2; usados.has(id); i++) id = `${base.slice(0, 20)}-${i}`;
  return id;
};

export function abrirRefeicoes() {
  let lista = refeicoesDe(loja.perfil).map((r) => ({ ...r }));

  const modelo = () => html`<p class="suave">As refeições do seu diário, na ordem em que aparecem. O que já foi lançado numa refeição apagada continua contando no dia.</p>
    <div class="lista">
      ${lista.map(
        (r, i) => html`<div class="linha">
          <label class="miolo"><span class="so-leitor">Nome da refeição ${i + 1}</span><input class="entrada" data-i="${i}" maxlength="40" value="${r.nome}"></label>
          <button class="redondo" data-acao="subir" data-i="${i}" aria-label="Subir ${r.nome}" ${i === 0 ? 'disabled' : ''}>${icone('seta', 20)}</button>
          <button class="redondo" data-acao="tirar" data-i="${i}" aria-label="Apagar ${r.nome}" ${lista.length <= 1 ? 'disabled' : ''}>${icone('lixo', 20)}</button>
        </div>`,
      )}
    </div>
    <div class="folha-acoes">
      <button class="botao suave largo" data-acao="nova" ${lista.length >= 10 ? 'disabled' : ''}>${icone('mais', 20)}Nova refeição</button>
      <button class="botao texto" data-acao="padrao">Voltar ao padrão</button>
      <button class="botao largo" data-acao="salvar">Salvar</button>
    </div>`;

  const ler = () => {
    for (const campo of folha.corpo.querySelectorAll('input[data-i]')) lista[Number(campo.dataset.i)].nome = campo.value;
  };
  const repintar = () => folha.repintar(modelo());

  const folha = abrirFolha({
    titulo: 'Refeições',
    conteudo: modelo(),
    acoes: {
      subir: (el) => {
        ler();
        const i = Number(el.dataset.i);
        [lista[i - 1], lista[i]] = [lista[i], lista[i - 1]];
        repintar();
      },
      tirar: (el) => {
        ler();
        lista.splice(Number(el.dataset.i), 1);
        repintar();
      },
      nova: () => {
        ler();
        lista.push({ id: novoId('refeicao', new Set(lista.map((r) => r.id))), nome: '' });
        repintar();
        folha.corpo.querySelector(`input[data-i="${lista.length - 1}"]`)?.focus();
      },
      padrao: () => {
        lista = REFEICOES_PADRAO.map((r) => ({ ...r }));
        repintar();
      },
      salvar: (botao) =>
        comBotao(botao, async () => {
          ler();
          if (lista.some((r) => !r.nome.trim())) throw new Error('Dê um nome pra cada refeição.');
          await salvarPerfil({ refeicoes: lista.map((r) => ({ id: r.id, nome: r.nome.trim() })) });
          folha.fechar();
          avisar('Refeições salvas');
        }),
    },
  });
}

// ---------- ajuste fino do gasto ----------

export function abrirGasto() {
  const p = loja.perfil ?? {};
  const c = loja.estado?.corpo;
  const auto = c ? { passo: kcalPorPasso(c), andar: kcalPorAndar(c) } : null;
  const folha = abrirFolha({
    titulo: 'Como o gasto é calculado',
    conteudo: html`<p class="suave">O gasto do dia é a soma de: repouso (24 h), dia a dia, digestão, passos, andares e treinos. Os três números abaixo saem do seu corpo; troque só se você tiver uma medida melhor (do relógio, por exemplo). Em branco, vale o cálculo automático.</p>
      <form id="f-gasto">
        <label class="campo"><span>Calorias por passo${auto ? ` (automático: ${num(auto.passo, 3)})` : ''}</span><span class="com-unidade"><input name="kcalPorPasso" inputmode="decimal" autocomplete="off" value="${v(p.kcalPorPasso)}" placeholder="automático"><i>kcal</i></span></label>
        <label class="campo" style="margin-top:12px"><span>Calorias por andar de escada${auto ? ` (automático: ${num(auto.andar, 1)})` : ''}</span><span class="com-unidade"><input name="kcalPorAndar" inputmode="decimal" autocomplete="off" value="${v(p.kcalPorAndar)}" placeholder="automático"><i>kcal</i></span></label>
        <label class="campo" style="margin-top:12px"><span>Dia a dia: quanto do repouso você gasta a mais sem contar passos (automático: ${num(FATOR_DIA_A_DIA * 100)}%)</span><span class="com-unidade"><input name="fatorDiaADia" inputmode="decimal" autocomplete="off" value="${p.fatorDiaADia != null ? v(Math.round(p.fatorDiaADia * 1000) / 10) : ''}" placeholder="automático"><i>%</i></span></label>
        <div class="folha-acoes"><button class="botao largo" data-acao="salvar">Salvar</button></div>
      </form>`,
    acoes: {
      salvar: (botao, evento) => {
        evento.preventDefault();
        return comBotao(botao, async () => {
          const f = $('#f-gasto', folha.corpo);
          const fator = lerNumero(f.fatorDiaADia.value);
          await salvarPerfil({ kcalPorPasso: lerNumero(f.kcalPorPasso.value), kcalPorAndar: lerNumero(f.kcalPorAndar.value), fatorDiaADia: fator == null ? null : fator / 100 });
          folha.fechar();
          avisar('Ajustes salvos');
        });
      },
    },
  });
}

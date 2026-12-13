// O começo: três passos curtos (você, objetivo, metas). Com isso o app já
// calcula o gasto do dia, sugere as metas e desenha o corpo.
import { IDADE_MAXIMA, IDADE_MINIMA, nascimentoValido, RITMOS, PASSOS_PADRAO } from '../../../nucleo/metas.js';
import { api } from '../api.js';
import { comBotao } from '../avisos.js';
import { $, delegar, html, lerNumero, num, trocarTela } from '../dom.js';
import { fusoDoAparelho, loja } from '../estado.js';
import { icone, MARCA } from '../icones.js';
import { contaDaSugestao } from './sugestao.js';

const COPOS = [250, 500, 750, 950];

function trilho(passo) {
  return html`<div class="trilho" role="img" aria-label="Passo ${passo} de 3">${[1, 2, 3].map((i) => html`<i class="${i <= passo ? 'feito' : ''}"></i>`)}</div>`;
}

export function telaComeco(aoTerminar) {
  const perfil = loja.perfil ?? {};
  const s = {
    passo: 1,
    sexo: perfil.sexo ?? null,
    nascimento: perfil.nascimento ?? '',
    alturaCm: perfil.alturaCm ?? null,
    pesoKg: null,
    bf: null,
    ritmo: perfil.ritmo ?? 'perder-05',
    passos: perfil.metas?.passos ?? PASSOS_PADRAO,
    copoMl: perfil.copoMl ?? 950,
    metas: null,
    conta: null,
  };
  const v = (n) => (n == null ? '' : String(n).replace('.', ','));

  function voce() {
    return html`<h1>Primeiro, <em>você</em>.</h1>
      <p class="frase">Com esses números o app calcula o seu gasto, sugere as metas e desenha o seu corpo.</p>
      <form id="f" novalidate>
        <div>
          <p class="rotulo">Sexo (entra nas fórmulas de gasto e de gordura)</p>
          <div class="pilulas" style="margin-top:8px">
            <button type="button" class="pilula" data-acao="sexo" data-v="m" aria-pressed="${s.sexo === 'm'}">Masculino</button>
            <button type="button" class="pilula" data-acao="sexo" data-v="f" aria-pressed="${s.sexo === 'f'}">Feminino</button>
          </div>
        </div>
        <label class="campo"><span>Data de nascimento</span><input name="nascimento" type="date" min="${Number(loja.hoje.slice(0, 4)) - IDADE_MAXIMA}-01-01" max="${Number(loja.hoje.slice(0, 4)) - IDADE_MINIMA}${loja.hoje.slice(4)}" value="${s.nascimento}" required></label>
        <div class="campos-2">
          <label class="campo"><span>Altura</span><span class="com-unidade"><input name="alturaCm" inputmode="numeric" autocomplete="off" value="${v(s.alturaCm)}" placeholder="175"><i>cm</i></span></label>
          <label class="campo"><span>Peso de hoje</span><span class="com-unidade"><input name="pesoKg" inputmode="decimal" autocomplete="off" value="${v(s.pesoKg)}" placeholder="80,0"><i>kg</i></span></label>
        </div>
        <label class="campo"><span>Percentual de gordura, se você souber (bioimpedância, adipômetro)</span><span class="com-unidade"><input name="bf" inputmode="decimal" autocomplete="off" value="${v(s.bf)}" placeholder="opcional"><i>%</i></span></label>
        <button class="botao largo" data-acao="seguir">Continuar</button>
      </form>`;
  }

  function objetivo() {
    return html`<h1>Qual é o <em>objetivo</em>?</h1>
      <p class="frase">O ritmo define o tamanho do déficit (ou da sobra) de calorias por dia. Dá pra mudar depois.</p>
      <div class="opcoes" role="radiogroup" aria-label="Ritmo">
        ${RITMOS.map((r) => html`<button class="opcao" role="radio" aria-checked="${r.id === s.ritmo}" data-acao="ritmo" data-v="${r.id}"><span>${r.nome}</span><i>${icone('certo', 18)}</i></button>`)}
      </div>
      <label class="campo"><span>Quantos passos por dia você quer dar?</span><span class="com-unidade"><input id="passos" inputmode="numeric" autocomplete="off" value="${num(s.passos)}"><i>passos</i></span></label>
      <div class="acoes-lado">
        <button class="botao suave" data-acao="voltar">Voltar</button>
        <button class="botao" data-acao="seguir">Continuar</button>
      </div>`;
  }

  function metas() {
    const m = s.metas;
    return html`<h1>Suas <em>metas</em> por dia.</h1>
      <p class="frase">Sugestão calculada pro seu corpo e pro ritmo escolhido. Troque o que quiser: quem manda é você.</p>
      ${contaDaSugestao(s.conta, m.kcal)}
      <form id="f" novalidate>
        <label class="campo"><span>Calorias</span><span class="com-unidade"><input name="kcal" inputmode="numeric" autocomplete="off" value="${m.kcal}"><i>kcal</i></span></label>
        <div class="campos-3">
          <label class="campo"><span>Proteína</span><span class="com-unidade"><input name="p" inputmode="numeric" autocomplete="off" value="${m.p}"><i>g</i></span></label>
          <label class="campo"><span>Gordura</span><span class="com-unidade"><input name="g" inputmode="numeric" autocomplete="off" value="${m.g}"><i>g</i></span></label>
          <label class="campo"><span>Carbo</span><span class="com-unidade"><input name="c" inputmode="numeric" autocomplete="off" value="${m.c}"><i>g</i></span></label>
        </div>
        <label class="campo"><span>Água</span><span class="com-unidade"><input name="aguaMl" inputmode="numeric" autocomplete="off" value="${m.aguaMl}"><i>ml</i></span></label>
        <div>
          <p class="rotulo">Tamanho do seu copo ou garrafa (o botão de água soma isso a cada toque)</p>
          <div class="pilulas" style="margin-top:8px">
            ${COPOS.map((c) => html`<button type="button" class="pilula" data-acao="copo" data-v="${c}" aria-pressed="${c === s.copoMl}">${num(c)} ml</button>`)}
          </div>
        </div>
        <div class="acoes-lado">
          <button type="button" class="botao suave" data-acao="voltar">Voltar</button>
          <button class="botao" data-acao="seguir">Começar</button>
        </div>
      </form>`;
  }

  const tela = trocarTela(html`<main class="porta comeco"><div id="miolo"></div></main>`);
  const miolo = $('#miolo', tela);

  function pintar() {
    miolo.innerHTML = html`${MARCA}${trilho(s.passo)}${s.passo === 1 ? voce() : s.passo === 2 ? objetivo() : metas()}`.toString();
    scrollTo(0, 0);
  }

  function guardarVoce() {
    const f = $('#f', tela);
    s.nascimento = f.nascimento.value;
    s.alturaCm = lerNumero(f.alturaCm.value);
    s.pesoKg = lerNumero(f.pesoKg.value);
    s.bf = lerNumero(f.bf.value);
    if (!s.sexo) throw new Error('Escolha o sexo.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.nascimento)) throw new Error('Preencha a data de nascimento.');
    if (!nascimentoValido(s.nascimento, loja.hoje)) throw new Error(`As contas do app valem pra adultos: a idade precisa ficar entre ${IDADE_MINIMA} e ${IDADE_MAXIMA} anos.`);
    if (!(s.alturaCm >= 100 && s.alturaCm <= 250)) throw new Error('Altura em centímetros (ex.: 175).');
    if (!(s.pesoKg >= 25 && s.pesoKg <= 400)) throw new Error('Peso em quilos (ex.: 80,5).');
    if (s.bf != null && !(s.bf >= 3 && s.bf <= 65)) throw new Error('Percentual de gordura entre 3 e 65 (ou deixe em branco).');
  }

  async function seguir() {
    if (s.passo === 1) {
      guardarVoce();
      const { perfil: novo } = await api('PUT', '/perfil', { sexo: s.sexo, nascimento: s.nascimento, alturaCm: s.alturaCm, fuso: fusoDoAparelho() });
      loja.perfil = novo;
      await api('PUT', `/medidas/${loja.hoje}`, { pesoKg: s.pesoKg, ...(s.bf != null ? { bf: s.bf } : {}) });
      s.passo = 2;
    } else if (s.passo === 2) {
      const passos = lerNumero($('#passos', tela).value);
      if (!(passos >= 0 && passos <= 100000)) throw new Error('Meta de passos inválida.');
      s.passos = Math.round(passos);
      const r = await api('GET', `/metas/sugestao?ritmo=${s.ritmo}&passos=${s.passos}`);
      s.metas = { ...r.metas, passos: s.passos };
      s.conta = r.conta ?? null;
      s.passo = 3;
    } else {
      const f = $('#f', tela);
      const metasNovas = { passos: s.passos };
      for (const campo of ['kcal', 'p', 'g', 'c', 'aguaMl']) {
        const n = lerNumero(f[campo].value);
        if (n == null || n < 0) throw new Error('Preencha todas as metas.');
        metasNovas[campo] = Math.round(n);
      }
      const { perfil: novo } = await api('PUT', '/perfil', { ritmo: s.ritmo, copoMl: s.copoMl, metas: metasNovas, pronto: true });
      loja.perfil = novo;
      return aoTerminar();
    }
    return pintar();
  }

  delegar(tela, {
    sexo: (el) => {
      s.sexo = el.dataset.v;
      for (const b of tela.querySelectorAll('[data-acao="sexo"]')) b.setAttribute('aria-pressed', String(b === el));
    },
    ritmo: (el) => {
      s.ritmo = el.dataset.v;
      for (const b of tela.querySelectorAll('[data-acao="ritmo"]')) b.setAttribute('aria-checked', String(b === el));
    },
    copo: (el) => {
      s.copoMl = Number(el.dataset.v);
      for (const b of tela.querySelectorAll('[data-acao="copo"]')) b.setAttribute('aria-pressed', String(b === el));
    },
    voltar: () => {
      s.passo -= 1;
      pintar();
    },
    seguir: (botao, evento) => {
      evento.preventDefault();
      comBotao(botao, seguir);
    },
  });

  pintar();
}

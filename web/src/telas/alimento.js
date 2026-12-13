// A folha de um alimento: quantidade, medida caseira e refeição, com as
// calorias mudando ao vivo. Serve pra adicionar e pra editar um lançamento.
import { ehLiquido, medidasDe } from '../../../nucleo/alimentos.js';
import { nutrientes } from '../../../nucleo/diario.js';
import { refeicoesDe } from '../../../nucleo/metas.js';
import { comBotao } from '../avisos.js';
import { gramas, html, lerNumero, num } from '../dom.js';
import { loja } from '../estado.js';
import { abrirFolha } from '../folha.js';

const ORIGEM_DA_REF = (ref) => (ref?.startsWith('meu:') ? 'proprio' : ref?.startsWith('off:') ? 'off' : 'taco');

/** Um alimento da base (TACO, extra, meu ou de mercado) no formato da folha. */
export function modeloDeAlimento(a) {
  const liquido = a.liquido ?? ehLiquido(a.n);
  const grama = { nome: liquido ? 'ml' : 'g', g: 1 };
  const caseiras = a.medidas?.length ? a.medidas : medidasDe(a.n).filter((m) => m.g !== 1);
  return { n: a.n, ref: a.ref, marca: a.marca ?? null, por100: { k: a.k, p: a.p, c: a.c, g: a.g, f: a.f ?? 0 }, medidas: [...caseiras, grama], origem: ORIGEM_DA_REF(a.ref) };
}

/** Um lançamento que já existe (ou um recente) no formato da folha. */
export function modeloDeLancamento(l) {
  if (!l.por100) return { n: l.nome, ref: l.ref ?? null, marca: l.marca ?? null, por100: null, base: l, origem: l.origem };
  const m = modeloDeAlimento({ n: l.nome, ref: l.ref, marca: l.marca, ...l.por100, liquido: l.unidade === 'ml' ? true : undefined });
  // a medida usada da última vez pode não estar na tabela (porção do rótulo)
  if (l.gramasPorUnidade && !m.medidas.some((x) => x.nome === l.unidade)) m.medidas.unshift({ nome: l.unidade, g: l.gramasPorUnidade });
  return { ...m, origem: l.origem ?? m.origem, base: l };
}

/** A porção que entra com um toque no "+": a última usada, ou 1 medida caseira, ou 100 g. */
export function porcaoPadrao(modelo) {
  if (modelo.base) {
    const b = modelo.base;
    if (!modelo.por100) return { qtd: b.qtd, medida: null };
    let medida = modelo.medidas.find((m) => m.nome === b.unidade);
    if (!medida) {
      // medida que não está na tabela: recria pelo peso que ela teve
      medida = { nome: b.unidade, g: b.qtd > 0 && b.gramas > 0 ? Math.round((b.gramas / b.qtd) * 10) / 10 : 1 };
      modelo.medidas.unshift(medida);
    }
    return { qtd: b.qtd, medida };
  }
  const caseira = modelo.medidas.find((m) => m.g !== 1);
  return caseira ? { qtd: 1, medida: caseira } : { qtd: 100, medida: modelo.medidas.at(-1) };
}

/** Monta o lançamento pronto pra mandar ao servidor. */
export function lancamentoDe(modelo, { qtd, medida, refeicao }) {
  if (!modelo.por100) {
    const b = modelo.base;
    const f = b.qtd > 0 ? qtd / b.qtd : 1;
    const r1 = (v) => Math.round((v || 0) * f * 10) / 10;
    return { refeicao, nome: modelo.n, origem: b.origem ?? 'rapido', qtd, unidade: b.unidade, ...(b.gramas != null ? { gramas: r1(b.gramas) } : {}), kcal: Math.round((b.kcal || 0) * f), p: r1(b.p), c: r1(b.c), g: r1(b.g), f: r1(b.f) };
  }
  const g = Math.round(qtd * medida.g * 10) / 10;
  return {
    refeicao,
    nome: modelo.n,
    origem: modelo.origem,
    por100: modelo.por100,
    gramas: g,
    qtd,
    unidade: medida.nome,
    ...(medida.g !== 1 ? { gramasPorUnidade: medida.g } : {}),
    ...(modelo.ref ? { ref: modelo.ref } : {}),
    ...(modelo.marca ? { marca: modelo.marca } : {}),
  };
}

/** unidade → unidades, colher de sopa → colheres de sopa, porção (30 g) → porções (30 g) */
function plural(unidade) {
  if (/^meia|^g$|^ml$/.test(unidade)) return unidade;
  const [cabeca, ...resto] = unidade.split(' ');
  const p = cabeca.endsWith('ão') ? `${cabeca.slice(0, -2)}ões` : /[rz]$/.test(cabeca) ? `${cabeca}es` : cabeca.endsWith('s') ? cabeca : `${cabeca}s`;
  if (/^(média|médio|pequena|pequeno|grande|rasa|raso|cheia|cheio|fundo)$/.test(resto[0] ?? '')) resto[0] += 's';
  return [p, ...resto].join(' ');
}

/** "2 unidades · 100 g" / "150 g" / "1 porção" */
export function textoDaPorcao(l) {
  const qtd = num(l.qtd, Number.isInteger(l.qtd) ? 0 : 1);
  if (l.unidade === 'g' || l.unidade === 'ml') return `${qtd} ${l.unidade}`;
  return `${qtd} ${l.qtd >= 2 ? plural(l.unidade) : l.unidade}${l.gramas != null ? ` · ${num(l.gramas)} g` : ''}`;
}

/**
 * abrirAlimento({ modelo, refeicao, rotulo, aoConfirmar, aoApagar })
 *   aoConfirmar({ qtd, medida, refeicao, lancamento }) → Promise
 */
export function abrirAlimento({ modelo, refeicao, rotulo = 'Adicionar', aoConfirmar, aoApagar = null }) {
  const refeicoes = refeicoesDe(loja.perfil);
  const padrao = porcaoPadrao(modelo);
  const s = { qtd: padrao.qtd, medida: padrao.medida, refeicao: refeicoes.some((r) => r.id === refeicao) ? refeicao : refeicoes[0].id };

  const numeros = () => {
    if (modelo.por100) return { ...nutrientes(modelo.por100, s.qtd * s.medida.g), gramas: s.qtd * s.medida.g };
    const l = lancamentoDe(modelo, s);
    return { kcal: l.kcal, p: l.p, c: l.c, g: l.g, gramas: l.gramas ?? null };
  };
  const valido = () => Number.isFinite(s.qtd) && s.qtd > 0 && (!modelo.por100 || s.qtd * s.medida.g <= 20000);

  const folha = abrirFolha({
    titulo: modelo.n,
    conteudo: html`${modelo.marca ? html`<p class="suave marca-do-item">${modelo.marca}</p>` : ''}
      <div class="resultado" aria-live="polite"></div>
      <div class="campos-2 porcao">
        <label class="campo"><span>Quantidade</span><input id="qtd" inputmode="decimal" autocomplete="off" value="${String(s.qtd).replace('.', ',')}"></label>
        ${modelo.por100
          ? html`<label class="campo"><span>Medida</span><select id="medida">${modelo.medidas.map((m, i) => html`<option value="${i}" ${m === s.medida ? 'selected' : ''}>${m.g === 1 ? m.nome : `${m.nome} (${num(m.g)} g)`}</option>`)}</select></label>`
          : html`<label class="campo"><span>Medida</span><input value="${modelo.base.unidade}" disabled></label>`}
      </div>
      <div class="pilulas atalhos-qtd">${[0.5, 1, 1.5, 2, 3].map((v) => html`<button class="pilula" data-acao="vezes" data-v="${v}">${String(v).replace('.', ',')}×</button>`)}</div>
      <div>
        <p class="rotulo" style="margin-bottom:8px">Refeição</p>
        <div class="pilulas">${refeicoes.map((r) => html`<button class="pilula" data-acao="refeicao" data-id="${r.id}" aria-pressed="${r.id === s.refeicao}">${r.nome}</button>`)}</div>
      </div>
      <div class="folha-acoes">
        <button class="botao largo" data-acao="confirmar">${rotulo}</button>
        ${aoApagar ? html`<button class="botao perigo largo" data-acao="apagar">Apagar do diário</button>` : ''}
      </div>`,
    acoes: {
      vezes: (el) => {
        const base = modelo.por100 && s.medida.g === 1 ? 100 : modelo.base && !modelo.por100 ? modelo.base.qtd : 1;
        s.qtd = Math.round(base * Number(el.dataset.v) * 100) / 100;
        folha.corpo.querySelector('#qtd').value = String(s.qtd).replace('.', ',');
        pintarNumeros();
      },
      refeicao: (el) => {
        s.refeicao = el.dataset.id;
        for (const b of folha.corpo.querySelectorAll('[data-acao="refeicao"]')) b.setAttribute('aria-pressed', String(b === el));
      },
      confirmar: (botao) =>
        comBotao(botao, async () => {
          if (!valido()) throw new Error('Digite a quantidade.');
          await aoConfirmar({ ...s, lancamento: lancamentoDe(modelo, s) });
          folha.fechar();
        }),
      apagar: (botao) =>
        comBotao(botao, async () => {
          await aoApagar();
          folha.fechar();
        }),
    },
  });

  function pintarNumeros() {
    const n = numeros();
    const ok = valido();
    folha.corpo.querySelector('.resultado').innerHTML = html`<p class="heroi"><b class="numero">${ok ? num(n.kcal) : '–'}</b><span class="suave">kcal${ok && n.gramas != null && s.medida?.g !== 1 ? ` · ${num(n.gramas)} g` : ''}</span></p>
      <div class="trio">
        <span><i class="ponto-cor" style="--cor:var(--proteina)"></i>Proteína <b class="numero">${ok ? gramas(n.p) : '–'} g</b></span>
        <span><i class="ponto-cor" style="--cor:var(--gordura)"></i>Gordura <b class="numero">${ok ? gramas(n.g) : '–'} g</b></span>
        <span><i class="ponto-cor" style="--cor:var(--carbo)"></i>Carbo <b class="numero">${ok ? gramas(n.c) : '–'} g</b></span>
      </div>`.toString();
  }

  const campo = folha.corpo.querySelector('#qtd');
  campo.addEventListener('input', () => {
    s.qtd = lerNumero(campo.value) ?? NaN;
    pintarNumeros();
  });
  campo.addEventListener('focus', () => campo.select());
  folha.corpo.querySelector('#medida')?.addEventListener('change', (e) => {
    const nova = modelo.medidas[Number(e.target.value)];
    // trocar de medida caseira pra gramas mantém o peso; o contrário volta pra 1
    if (nova.g === 1 && s.medida.g !== 1) s.qtd = Math.round(s.qtd * s.medida.g);
    else if (nova.g !== 1) s.qtd = s.medida.g === 1 ? Math.max(0.5, Math.round((s.qtd / nova.g) * 2) / 2) : s.qtd;
    s.medida = nova;
    campo.value = String(s.qtd).replace('.', ',');
    pintarNumeros();
  });
  pintarNumeros();
  return folha;
}

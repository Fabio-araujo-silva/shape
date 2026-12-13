// As figuras do app: o anel das calorias (um medidor), as barras finas dos
// macros e os dois gráficos do histórico (linha e colunas), com leitura por
// toque. Texto sempre na tinta do texto; a cor fica só na marca.
import { cru, esc, num } from './dom.js';

const SVG = 'http://www.w3.org/2000/svg';

/**
 * Medidor em anel: uma razão contra um limite. O trilho é a mesma cor, mais
 * apagada. `miolo` é o que vai escrito dentro (modelo html).
 */
export function anel({ fracao, tamanho = 148, espessura = 12, cor = 'var(--destaque)', miolo = '', rotulo = '' }) {
  const r = (tamanho - espessura) / 2;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fracao || 0));
  return cru(`<div class="anel" style="width:${tamanho}px;height:${tamanho}px" role="img" aria-label="${esc(rotulo)}">
    <svg width="${tamanho}" height="${tamanho}" viewBox="0 0 ${tamanho} ${tamanho}" aria-hidden="true">
      <circle cx="${tamanho / 2}" cy="${tamanho / 2}" r="${r}" fill="none" stroke="${cor}" stroke-opacity=".18" stroke-width="${espessura}"/>
      ${f > 0 ? `<circle cx="${tamanho / 2}" cy="${tamanho / 2}" r="${r}" fill="none" stroke="${cor}" stroke-width="${espessura}" stroke-linecap="round" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${tamanho / 2} ${tamanho / 2})"/>` : ''}
    </svg>
    <div class="anel-miolo">${miolo}</div>
  </div>`);
}

/** Barra fina de medidor (8 px, pontas redondas), trilho da mesma cor. */
export function barra({ fracao, cor, rotulo = '' }) {
  const f = Math.max(0, Math.min(1, fracao || 0));
  return cru(`<div class="medidor" role="img" aria-label="${esc(rotulo)}" style="--cor:${cor}"><i style="width:${(f * 100).toFixed(1)}%"></i></div>`);
}

const el = (nome, attrs = {}, texto = null) => {
  const e = document.createElementNS(SVG, nome);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (texto != null) e.textContent = texto;
  return e;
};

/** Passos redondos pro eixo: 3 a 5 marcas entre min e max. */
function marcas(min, max, alvo = 4) {
  const vao = max - min || 1;
  const bruto = vao / alvo;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => vao / p <= alvo + 1) ?? bruto;
  const primeiro = Math.ceil(min / passo) * passo;
  const lista = [];
  for (let v = primeiro; v <= max + 1e-9; v += passo) lista.push(Math.round(v * 1000) / 1000);
  return lista;
}

function dica(raiz) {
  const d = document.createElement('div');
  d.className = 'dica';
  d.hidden = true;
  raiz.append(d);
  return {
    mostrar(x, linhas, largura) {
      d.replaceChildren();
      for (const [forte, fraco] of linhas) {
        const p = document.createElement('p');
        const b = document.createElement('b');
        b.textContent = forte;
        p.append(b);
        if (fraco) {
          const s = document.createElement('span');
          s.textContent = fraco;
          p.append(s);
        }
        d.append(p);
      }
      d.hidden = false;
      const w = d.offsetWidth;
      d.style.left = `${Math.max(0, Math.min(largura - w, x - w / 2))}px`;
    },
    esconder() {
      d.hidden = true;
    },
  };
}

/**
 * Linha no tempo (peso, BF): uma série, uma cor. Toque ou passe o dedo pra
 * ler qualquer ponto; o último valor fica escrito no fim da linha.
 *   pontos = [{ rotulo: '13/12', valor: 102.4 }]   formato(valor) → texto
 */
export function graficoDeLinha(raiz, { pontos, formato = (v) => num(v, 1), cor = 'var(--agua)', altura = 150, titulo = '' }) {
  raiz.replaceChildren();
  raiz.classList.add('grafico');
  if (pontos.length < 2) {
    const p = document.createElement('p');
    p.className = 'grafico-vazio';
    p.textContent = pontos.length ? `${formato(pontos[0].valor)} em ${pontos[0].rotulo}. Com mais uma medida aparece a linha.` : 'Ainda sem medidas.';
    raiz.append(p);
    return;
  }
  const L = raiz.clientWidth || 320;
  const m = { cima: 14, baixo: 22, esq: 6, dir: 46 };
  const valores = pontos.map((p) => p.valor);
  let min = Math.min(...valores);
  let max = Math.max(...valores);
  const folga = (max - min || Math.abs(max) * 0.02 || 1) * 0.15;
  min -= folga;
  max += folga;
  const X = (i) => m.esq + (i / (pontos.length - 1)) * (L - m.esq - m.dir);
  const Y = (v) => m.cima + (1 - (v - min) / (max - min)) * (altura - m.cima - m.baixo);

  const svg = el('svg', { width: L, height: altura, viewBox: `0 0 ${L} ${altura}`, role: 'img', 'aria-label': `${titulo}: de ${formato(valores[0])} a ${formato(valores.at(-1))}, ${pontos.length} medidas` });
  for (const v of marcas(min, max, 3)) {
    svg.append(el('line', { x1: m.esq, x2: L - m.dir, y1: Y(v), y2: Y(v), class: 'grade' }));
    svg.append(el('text', { x: L - m.dir + 6, y: Y(v) + 4, class: 'eixo' }, formato(v)));
  }
  const caminho = pontos.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p.valor).toFixed(1)}`).join(' ');
  svg.append(el('path', { d: `${caminho} L${X(pontos.length - 1).toFixed(1)} ${altura - m.baixo} L${X(0).toFixed(1)} ${altura - m.baixo} Z`, fill: cor, 'fill-opacity': 0.1 }));
  svg.append(el('path', { d: caminho, fill: 'none', stroke: cor, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  svg.append(el('text', { x: m.esq, y: altura - 5, class: 'eixo' }, pontos[0].rotulo));
  svg.append(el('text', { x: L - m.dir, y: altura - 5, class: 'eixo', 'text-anchor': 'end' }, pontos.at(-1).rotulo));
  const fio = el('line', { y1: m.cima, y2: altura - m.baixo, class: 'fio', visibility: 'hidden' });
  const ponto = el('circle', { r: 5, fill: cor, class: 'ponto' });
  ponto.setAttribute('cx', X(pontos.length - 1));
  ponto.setAttribute('cy', Y(pontos.at(-1).valor));
  svg.append(fio, ponto);
  raiz.append(svg);

  const d = dica(raiz);
  const ler = (evento) => {
    const caixa = svg.getBoundingClientRect();
    const x = evento.clientX - caixa.left;
    const i = Math.max(0, Math.min(pontos.length - 1, Math.round(((x - m.esq) / (L - m.esq - m.dir)) * (pontos.length - 1))));
    fio.setAttribute('x1', X(i));
    fio.setAttribute('x2', X(i));
    fio.setAttribute('visibility', 'visible');
    ponto.setAttribute('cx', X(i));
    ponto.setAttribute('cy', Y(pontos[i].valor));
    d.mostrar(X(i), [[formato(pontos[i].valor), pontos[i].rotulo]], L);
  };
  const soltar = () => {
    fio.setAttribute('visibility', 'hidden');
    ponto.setAttribute('cx', X(pontos.length - 1));
    ponto.setAttribute('cy', Y(pontos.at(-1).valor));
    d.esconder();
  };
  svg.addEventListener('pointerdown', ler);
  svg.addEventListener('pointermove', ler);
  svg.addEventListener('pointerleave', soltar);
  svg.addEventListener('pointercancel', soltar);
}

/**
 * Colunas por dia (calorias da semana), com a linha da meta tracejada.
 *   itens = [{ rotulo: 'seg', valor: 1850, detalhe: '08/12' }]
 */
export function graficoDeColunas(raiz, { itens, meta = null, nomeDaMeta = 'meta', formato = (v) => num(v), cor = 'var(--destaque)', altura = 150, titulo = '' }) {
  raiz.replaceChildren();
  raiz.classList.add('grafico');
  const L = raiz.clientWidth || 320;
  const m = { cima: 18, baixo: 22, esq: 4, dir: 4 };
  const max = Math.max(meta ?? 0, ...itens.map((i) => i.valor ?? 0), 1) * 1.12;
  const passo = (L - m.esq - m.dir) / itens.length;
  const larg = Math.min(24, passo - 6);
  const Y = (v) => m.cima + (1 - v / max) * (altura - m.cima - m.baixo);
  const base = altura - m.baixo;

  const svg = el('svg', { width: L, height: altura, viewBox: `0 0 ${L} ${altura}`, role: 'img', 'aria-label': `${titulo}: ${itens.map((i) => `${i.detalhe ?? i.rotulo} ${i.valor != null ? formato(i.valor) : 'sem registro'}`).join(', ')}` });
  svg.append(el('line', { x1: m.esq, x2: L - m.dir, y1: base, y2: base, class: 'base' }));
  const colunas = itens.map((item, i) => {
    const x = m.esq + passo * i + (passo - larg) / 2;
    const g = el('g', { class: 'coluna', tabindex: 0 });
    if (item.valor > 0) {
      const h = Math.max(2, base - Y(item.valor));
      const r = Math.min(4, h, larg / 2);
      // topo arredondado, pé reto na linha de base
      g.append(el('path', { d: `M${x} ${base} V${base - h + r} Q${x} ${base - h} ${x + r} ${base - h} H${x + larg - r} Q${x + larg} ${base - h} ${x + larg} ${base - h + r} V${base} Z`, fill: cor }));
    }
    g.append(el('rect', { x: m.esq + passo * i, y: 0, width: passo, height: altura, fill: 'transparent' }));
    g.append(el('text', { x: x + larg / 2, y: altura - 5, class: 'eixo', 'text-anchor': 'middle' }, item.rotulo));
    svg.append(g);
    return { g, x: x + larg / 2, item };
  });
  if (meta) svg.append(el('line', { x1: m.esq, x2: L - m.dir, y1: Y(meta), y2: Y(meta), class: 'referencia' }));
  raiz.append(svg);
  if (meta) {
    // A legenda da meta mora na faixa livre de cima, com uma amostra do tracejado:
    // encostada na linha, ela trombava nas colunas dos dias que passam da meta.
    const texto = `${nomeDaMeta} ${formato(meta)}`;
    const legenda = el('text', { x: L - m.dir, y: 10, class: 'eixo', 'text-anchor': 'end' }, texto);
    svg.append(legenda);
    const comeco = L - m.dir - (legenda.getComputedTextLength?.() || texto.length * 6.2) - 6;
    svg.append(el('line', { x1: comeco - 18, x2: comeco, y1: 6.5, y2: 6.5, class: 'referencia' }));
  }

  const d = dica(raiz);
  for (const c of colunas) {
    const mostrar = () => {
      for (const o of colunas) o.g.classList.toggle('ativa', o === c);
      d.mostrar(c.x, [[c.item.valor != null ? formato(c.item.valor) : 'sem registro', c.item.detalhe ?? c.item.rotulo]], L);
    };
    c.g.addEventListener('pointerenter', mostrar);
    c.g.addEventListener('pointerdown', mostrar);
    c.g.addEventListener('focus', mostrar);
  }
  const soltar = () => {
    for (const o of colunas) o.g.classList.remove('ativa');
    d.esconder();
  };
  svg.addEventListener('pointerleave', soltar);
  svg.addEventListener('focusout', soltar);
}

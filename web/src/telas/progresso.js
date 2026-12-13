// Progresso: os últimos 7 ou 30 dias em números e em colunas por dia, cada
// medida no seu gráfico (uma escala por gráfico) com a meta como referência.
import { diaDaSemana, intervalo, somarDias } from '../../../nucleo/datas.js';
import { KCAL_POR_KG_DE_GORDURA } from '../../../nucleo/energia.js';
import { api } from '../api.js';
import { $, diaCurto, gramas, html, litros, num, pintar } from '../dom.js';
import { loja } from '../estado.js';
import { abrirFolha } from '../folha.js';
import { graficoDeColunas } from '../graficos.js';
import { icone } from '../icones.js';

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export function abrirProgresso() {
  const s = { dias: 7, dados: null, vez: 0 };

  const folha = abrirFolha({
    titulo: 'Progresso',
    cheia: true,
    conteudo: html`<div class="pilulas" role="group" aria-label="Período">
        <button class="pilula" data-acao="periodo" data-v="7" aria-pressed="true">7 dias</button>
        <button class="pilula" data-acao="periodo" data-v="30" aria-pressed="false">30 dias</button>
      </div>
      <div id="miolo"><div class="esqueleto" style="height:260px"></div></div>`,
    acoes: {
      periodo: (el) => {
        s.dias = Number(el.dataset.v);
        for (const b of folha.corpo.querySelectorAll('[data-acao="periodo"]')) b.setAttribute('aria-pressed', String(b === el));
        carregar();
      },
    },
  });
  const miolo = $('#miolo', folha.corpo);

  function pintarTudo() {
    const { dias: registrados, metas } = s.dados;
    const ate = loja.hoje;
    const calendario = intervalo(somarDias(ate, -(s.dias - 1)), ate);
    const porDia = new Map(registrados.map((d) => [d.dia, d]));
    const rotulo = (dia, i) => (s.dias <= 7 ? SEMANA[diaDaSemana(dia)] : i % 5 === 0 || i === calendario.length - 1 ? String(Number(dia.slice(8))) : '');
    const serie = (campo) => calendario.map((dia, i) => ({ rotulo: rotulo(dia, i), detalhe: diaCurto(dia), valor: porDia.get(dia)?.[campo] ?? null }));

    // hoje ainda está acontecendo (o repouso já conta 24 h, a comida não): só
    // entra nas médias, no saldo e na contagem de "meta de calorias batida" depois de fechado
    const terminados = registrados.filter((d) => d.dia < ate || d.fechado);
    const hojeAberto = registrados.some((d) => d.dia === ate && !d.fechado);
    const comComida = terminados.filter((d) => d.kcal > 0);
    const media = (lista, campo) => (lista.length ? lista.reduce((t, d) => t + (d[campo] || 0), 0) / lista.length : null);
    const comSaldo = comComida.filter((d) => d.saldo != null);
    const saldo = comSaldo.reduce((t, d) => t + d.saldo, 0);
    const treinos = registrados.reduce((t, d) => t + d.treinos.length, 0);
    const batidas = (campo) => (campo === 'kcal' ? terminados : registrados).filter((d) => d.batidas?.[campo]).length;

    if (!registrados.length) {
      return pintar(miolo, html`<p class="vazio"><b>Nada registrado neste período</b>Conforme você lança comida, água e treinos, os gráficos aparecem aqui.</p>`);
    }

    pintar(
      miolo,
      html`<dl class="quadro numero">
          <div><dt>Média de calorias</dt><dd>${comComida.length ? num(media(comComida, 'kcal')) : '–'} <small>kcal</small></dd></div>
          <div><dt>Média de proteína</dt><dd>${comComida.length ? gramas(media(comComida, 'p')) : '–'} <small>g</small></dd></div>
          <div><dt>Treinos</dt><dd>${num(treinos)}</dd></div>
          <div><dt>Dias com registro</dt><dd>${num(registrados.length)} <small>de ${s.dias}</small></dd></div>
        </dl>
        ${hojeAberto ? html`<p class="fraco nota-p">Hoje entra nas médias e no saldo quando você fechar o dia.</p>` : ''}
        ${comSaldo.length
          ? html`<section class="cartao">
              <header><h2>Saldo do período</h2><span class="suave">${comSaldo.length} ${comSaldo.length === 1 ? 'dia' : 'dias'} com comida</span></header>
              <p class="heroi"><b class="numero">${saldo > 0 ? '+' : '−'}${num(Math.abs(saldo))}</b><span class="suave">kcal</span></p>
              <p class="estado ${saldo < 0 ? 'bom' : 'atencao'}">${icone(saldo < 0 ? 'certo' : 'alerta', 17)}${saldo < 0 ? 'Déficit' : 'Sobra'} equivalente a ${num(Math.abs((saldo / KCAL_POR_KG_DE_GORDURA) * 1000))} g de gordura</p>
              <p class="fraco nota-p">Comido menos gasto, somando só os dias em que você registrou comida.</p>
            </section>`
          : ''}
        <section class="cartao"><header><h2>Calorias por dia</h2><span class="suave">${metas.kcal ? `meta batida em ${batidas('kcal')} dias` : ''}</span></header><div id="g-kcal"></div></section>
        <section class="cartao"><header><h2>Proteína por dia</h2><span class="suave">${metas.p ? `meta batida em ${batidas('proteina')} dias` : ''}</span></header><div id="g-p"></div></section>
        <section class="cartao"><header><h2>Gasto por dia</h2><span class="suave">kcal</span></header><div id="g-gasto"></div></section>
        <section class="cartao"><header><h2>Água por dia</h2><span class="suave">${metas.aguaMl ? `meta batida em ${batidas('agua')} dias` : ''}</span></header><div id="g-agua"></div></section>
        <section class="cartao"><header><h2>Passos por dia</h2><span class="suave">${metas.passos ? `meta batida em ${batidas('passos')} dias` : ''}</span></header><div id="g-passos"></div></section>`,
    );
    graficoDeColunas($('#g-kcal', miolo), { itens: serie('kcal'), meta: metas.kcal ?? null, formato: (n) => `${num(n)} kcal`, cor: 'var(--destaque)', titulo: 'Calorias por dia' });
    graficoDeColunas($('#g-p', miolo), { itens: serie('p'), meta: metas.p ?? null, formato: (n) => `${gramas(n)} g`, cor: 'var(--proteina)', titulo: 'Proteína por dia' });
    graficoDeColunas($('#g-gasto', miolo), { itens: serie('gasto'), formato: (n) => `${num(n)} kcal`, cor: 'var(--gasto)', titulo: 'Gasto por dia' });
    graficoDeColunas($('#g-agua', miolo), { itens: serie('aguaMl'), meta: metas.aguaMl ?? null, formato: litros, cor: 'var(--agua)', titulo: 'Água por dia' });
    graficoDeColunas($('#g-passos', miolo), { itens: serie('passos'), meta: metas.passos || null, formato: (n) => num(n), cor: 'var(--gasto)', titulo: 'Passos por dia' });
  }

  async function carregar() {
    const minhaVez = ++s.vez;
    try {
      const dados = await api('GET', `/historico?de=${somarDias(loja.hoje, -(s.dias - 1))}&ate=${loja.hoje}`);
      if (minhaVez !== s.vez) return;
      s.dados = dados;
      pintarTudo();
    } catch (erro) {
      if (minhaVez === s.vez) pintar(miolo, html`<p class="vazio"><b>Não carregou</b>${erro.message}</p>`);
    }
  }
  carregar();
  return folha;
}

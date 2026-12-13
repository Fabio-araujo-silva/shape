// O fechamento do dia: quanto você gastou, parcela por parcela, quanto comeu,
// o saldo (e o que ele vale em gordura) e as metas batidas.
import { comBotao } from '../avisos.js';
import { diaPorExtenso, gramas, html, litros, num } from '../dom.js';
import { loja, mudarDia } from '../estado.js';
import { abrirFolha } from '../folha.js';
import { icone } from '../icones.js';
import { parcelasDoGasto } from './hoje.js';

// `pendente` = o dia ainda não acabou e esta meta ainda pode ser batida (ou perdida)
function meta(ok, texto, detalhe, { pendente = false, estado = null } = {}) {
  return html`<div class="linha">
    <span class="bolha ${ok && !pendente ? 'feita' : ''}">${icone(pendente ? 'relogio' : ok ? 'certo' : 'fechar', 20)}</span>
    <span class="miolo"><b>${texto}</b><small>${estado ?? (ok ? 'batida' : 'não batida')} · ${detalhe}</small></span>
  </div>`;
}

function modelo() {
  const e = loja.estado;
  if (!e) return html`<div class="esqueleto" style="height:200px"></div>`;
  const r = e.resumo;
  const g = r.gasto;
  const fechado = !!e.doc.fechado;
  const ehHoje = loja.dia === loja.hoje;
  if (!g) {
    return html`<p class="suave">Pra fechar a conta do dia o app precisa do seu peso, altura e data de nascimento.</p>
      <div class="folha-acoes"><a class="botao largo" href="#/corpo">Registrar na aba Corpo</a></div>`;
  }
  const deficit = r.saldo < 0;
  // sem comida lançada o "déficit" é só o gasto: não dá pra comemorar nem converter em gordura
  const semComida = !e.doc.lancamentos?.length;
  // com o dia aberto, o que falta ainda pode ser batido; e "comer até a meta" só se decide no fim
  const aberto = ehHoje && !fechado;
  const falta = (ok) => (aberto && !ok ? { pendente: true, estado: 'ainda não' } : {});
  const metas = [];
  if (r.metas.kcal != null) {
    const naMeta = aberto && r.restante >= 0 ? { pendente: true, estado: semComida ? 'nada lançado ainda' : 'dentro da meta até agora' } : {};
    metas.push(meta(r.batidas.kcal, 'Calorias', `${num(r.consumido.kcal)} de ${num(r.disponivel)} kcal`, naMeta));
  }
  if (r.metas.p != null) metas.push(meta(r.batidas.proteina, 'Proteína', `${gramas(r.consumido.p)} de ${gramas(r.metas.p)} g`, falta(r.batidas.proteina)));
  if (r.agua.meta != null) metas.push(meta(r.batidas.agua, 'Água', `${litros(r.agua.ml)} de ${litros(r.agua.meta)}`, falta(r.batidas.agua)));
  if (r.passos.meta) metas.push(meta(r.batidas.passos, 'Passos', `${num(r.passos.n)} de ${num(r.passos.meta)}`, falta(r.batidas.passos)));
  metas.push(meta(r.batidas.treino, 'Treino', r.batidas.treino ? e.doc.treinos.map((t) => t.nome).join(', ') : 'nenhum treino marcado', falta(r.batidas.treino)));

  return html`<p class="suave">${diaPorExtenso(loja.dia)}</p>
    <div>
      <p class="rotulo">Você gastou</p>
      <p class="heroi" style="margin-top:6px"><b class="numero">${num(g.total)}</b><span class="suave">kcal</span></p>
      ${parcelasDoGasto(g)}
      <p class="fraco nota-p">Repouso pela fórmula ${g.formula === 'katch' ? 'de Katch-McArdle (usa a sua massa magra)' : 'de Mifflin-St Jeor'}; passos e andares pelo seu peso e altura; treino pelas séries e pelo descanso.${g.passosDescontados > 0 ? ` Dos passos do dia, ${num(g.passosDescontados)} foram dados no treino e contam só lá.` : ''}</p>
    </div>
    <div class="conta-final numero">
      <div><span>Comeu</span><b>${num(r.consumido.kcal)}</b></div>
      <div><span>Gastou</span><b>− ${num(g.total)}</b></div>
      <div class="total"><span>${deficit ? 'Déficit' : 'Sobra'}</span><b>${num(Math.abs(r.saldo))} kcal</b></div>
    </div>
    ${semComida
      ? html`<p class="estado atencao">${icone('alerta', 17)}Nenhuma comida lançada neste dia: o saldo só vale com o diário completo</p>`
      : html`<p class="estado ${deficit ? 'bom' : 'atencao'}">${icone(deficit ? 'certo' : 'alerta', 17)}${deficit ? 'Equivale a perder' : 'Equivale a ganhar'} cerca de ${num(Math.abs(r.gorduraG))} g de gordura</p>`}
    ${ehHoje && !fechado ? html`<p class="fraco nota-p">O dia ainda não acabou: o repouso já conta as 24 horas, e passos, treino e comida entram conforme você registra.</p>` : ''}
    <div>
      <p class="rotulo">Metas do dia</p>
      <div class="lista" style="margin-top:6px">${metas}</div>
    </div>
    <div class="folha-acoes${fechado ? '' : ' presa'}">
      ${fechado
        ? html`<p class="estado bom">${icone('certo', 17)}Dia fechado</p><button class="botao suave largo" data-acao="reabrir">Reabrir o dia</button>`
        : html`<button class="botao largo" data-acao="fechar-o-dia">Fechar o dia</button>`}
    </div>`;
}

export function abrirFechamento() {
  const folha = abrirFolha({
    titulo: 'Fechamento do dia',
    conteudo: modelo(),
    acoes: {
      'fechar-o-dia': (botao) =>
        comBotao(botao, async () => {
          await mudarDia('PUT', '/fechamento', { fechado: true });
          navigator.vibrate?.([12, 60, 12]);
          folha.repintar(modelo());
        }),
      reabrir: (botao) =>
        comBotao(botao, async () => {
          await mudarDia('PUT', '/fechamento', { fechado: false });
          folha.repintar(modelo());
        }),
    },
  });
  return folha;
}

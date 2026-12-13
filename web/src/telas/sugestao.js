// De onde sai a sugestão de metas: quanto o corpo gasta num dia comendo e
// andando a meta, e o que o saldo dá de peso por semana.
import { html, num } from '../dom.js';
import { icone } from '../icones.js';

const peso = (g) => (g >= 1000 ? `${(g / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg` : `${num(g)} g`);

/** `conta` = o que GET /metas/sugestao devolve; `kcal` = a meta de calorias sugerida. */
export function contaDaSugestao(conta, kcal) {
  if (!conta) return '';
  const g = Math.abs(conta.gramasPorSemana);
  const efeito = g < 50 ? 'o peso se mantém' : `são cerca de ${peso(g)} a ${conta.gramasPorSemana < 0 ? 'menos' : 'mais'} por semana`;
  return html`<p class="fraco nota-p">Andando a meta de passos, o seu corpo gasta perto de ${num(conta.gasto)} kcal por dia. Comendo ${num(kcal)}, ${efeito}.</p>
    ${conta.noPiso ? html`<p class="estado atencao">${icone('alerta', 17)}Esse ritmo pediria menos de ${num(conta.piso)} kcal por dia: o app não sugere abaixo disso</p>` : ''}`;
}

// Os ajudantes de tela que não dependem de navegador: modelos em texto e números.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cru, gramas, html, lerNumero, litros, num } from '../web/src/dom.js';

test('html: escapa o que é interpolado, menos o que já é marcação', () => {
  const nome = '<img src=x onerror=alert(1)> & "aspas"';
  assert.equal(html`<b>${nome}</b>`.toString(), '<b>&lt;img src=x onerror=alert(1)&gt; &amp; &quot;aspas&quot;</b>');
  assert.equal(html`<p>${html`<i>${'a<b'}</i>`}${cru('<br>')}</p>`.toString(), '<p><i>a&lt;b</i><br></p>');
  assert.equal(html`<ul>${['a', 'b'].map((x) => html`<li>${x}</li>`)}</ul>`.toString(), '<ul><li>a</li><li>b</li></ul>');
  assert.equal(html`${null}${undefined}${0}`.toString(), '0');
});

test('html: booleano solto some; dentro de atributo vira "true" ou "false"', () => {
  const ativo = true;
  assert.equal(html`<p>${ativo && 'sim'}${!ativo && 'não'}</p>`.toString(), '<p>sim</p>');
  assert.equal(html`<button aria-pressed="${ativo}" aria-checked='${!ativo}'>x</button>`.toString(), `<button aria-pressed="true" aria-checked='false'>x</button>`);
  assert.equal(html`<i class="a ${ativo ? 'b' : ''}"></i>`.toString(), '<i class="a b"></i>');
});

test('lerNumero: vírgula decimal, ponto de milhar e ponto decimal', () => {
  assert.equal(lerNumero('84,5'), 84.5);
  assert.equal(lerNumero('84.5'), 84.5);
  assert.equal(lerNumero('1.234,5'), 1234.5);
  assert.equal(lerNumero('10.000'), 10000); // o app mostra a meta de passos assim
  assert.equal(lerNumero('1.234.567'), 1234567);
  assert.equal(lerNumero(' 2 950 '), 2950);
  assert.equal(lerNumero('1.5'), 1.5);
  assert.equal(lerNumero('0,5'), 0.5);
  assert.equal(lerNumero(''), null);
  assert.equal(lerNumero('abc'), null);
});

test('números por extenso do jeito brasileiro', () => {
  assert.equal(num(12345.6), '12.346');
  assert.equal(num(84.55, 1), '84,6');
  assert.equal(num(0.0462, 3), '0,046'); // calorias por passo: três casas
  assert.equal(num(12, 2), '12,00');
  assert.equal(num(NaN), '–');
  assert.equal(gramas(162.4), '162');
  assert.equal(gramas(7.25), '7,3');
  assert.equal(gramas(7), '7');
  assert.equal(litros(950), '950 ml');
  assert.equal(litros(2850), '2,85 L');
});

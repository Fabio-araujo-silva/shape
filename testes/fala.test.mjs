// Ditado do navegador: juntar os pedaços reconhecidos e o ciclo de ouvir.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { juntarFala, ouvir, temDitado } from '../web/src/fala.js';

test('juntar: pedaços em sequência viram uma frase só, sem espaço sobrando', () => {
  assert.equal(juntarFala(['dois ovos mexidos', ' um pão francês ', '', null, 'e  café com leite']), 'dois ovos mexidos um pão francês e café com leite');
  assert.equal(juntarFala([]), '');
  assert.equal(juntarFala([undefined, '   ']), '');
});

test('juntar: o Chrome do Android repete o que já foi dito em cada pedaço; vale o mais completo', () => {
  assert.equal(juntarFala(['dois', 'dois ovos', 'Dois ovos mexidos']), 'Dois ovos mexidos');
  // e segue juntando o que vier depois sem repetir
  assert.equal(juntarFala(['dois', 'dois ovos', 'e um pão']), 'dois ovos e um pão');
});

test('sem a API de fala (aqui, no Node) o ditado não existe', () => {
  assert.equal(temDitado(), false);
});

/** Um reconhecedor de mentira com a mesma cara do navegador. */
function reconhecedor() {
  const feitos = [];
  class Falso {
    constructor() {
      feitos.push(this);
      this.chamadas = [];
    }
    start() {
      this.chamadas.push('start');
    }
    stop() {
      this.chamadas.push('stop');
    }
    abort() {
      this.chamadas.push('abort');
    }
    /** O navegador entendeu estes pedaços (o último ainda pode mudar). */
    ouve(...textos) {
      this.onresult({ results: textos.map((transcript, i) => Object.assign([{ transcript }], { isFinal: i < textos.length - 1 })) });
    }
  }
  return { Falso, feitos };
}

test('ouvir: configura português, mostra o texto ao vivo e entrega tudo no fim', () => {
  const { Falso, feitos } = reconhecedor();
  const visto = [];
  let fim = null;
  let erro = null;
  const o = ouvir({ Classe: Falso, aoTexto: (t) => visto.push(t), aoFim: (t) => (fim = t), aoErro: (e) => (erro = e) });
  const rec = feitos[0];
  assert.deepEqual([rec.lang, rec.continuous, rec.interimResults], ['pt-BR', true, true]);
  assert.deepEqual(rec.chamadas, ['start']);

  rec.ouve('dois ovos');
  rec.ouve('dois ovos mexidos', 'e um pão');
  assert.deepEqual(visto, ['dois ovos', 'dois ovos mexidos e um pão']);

  o.parar();
  assert.deepEqual(rec.chamadas, ['start', 'stop']);
  rec.onend();
  rec.onend(); // o navegador às vezes avisa duas vezes: só conta a primeira
  assert.equal(fim, 'dois ovos mexidos e um pão');
  assert.equal(erro, null);
});

test('ouvir: acabou sem nada dito → diz o motivo; com algo dito, o erro do fim não joga fora', () => {
  for (const [codigo, esperado] of [['not-allowed', 'bloqueado'], ['service-not-allowed', 'bloqueado'], ['audio-capture', 'sem-microfone'], ['network', 'rede'], ['no-speech', 'nada'], ['coisa-nova', 'falhou']]) {
    const { Falso, feitos } = reconhecedor();
    let erro = null;
    ouvir({ Classe: Falso, aoErro: (e) => (erro = e), aoFim: () => assert.fail('não devia ter fim') });
    feitos[0].onerror({ error: codigo });
    feitos[0].onend();
    assert.equal(erro, esperado, codigo);
  }

  // silêncio total, sem erro nenhum: também é "nada"
  const mudo = reconhecedor();
  let erroDoMudo = null;
  ouvir({ Classe: mudo.Falso, aoErro: (e) => (erroDoMudo = e) });
  mudo.feitos[0].onend();
  assert.equal(erroDoMudo, 'nada');

  // a rede caiu depois de a pessoa já ter falado: aproveita o que entendeu
  const caiu = reconhecedor();
  let fim = null;
  ouvir({ Classe: caiu.Falso, aoFim: (t) => (fim = t), aoErro: () => assert.fail('não devia dar erro') });
  caiu.feitos[0].ouve('uma banana');
  caiu.feitos[0].onerror({ error: 'network' });
  caiu.feitos[0].onend();
  assert.equal(fim, 'uma banana');
});

test('ouvir: cancelar larga o microfone e não chama mais ninguém', () => {
  const { Falso, feitos } = reconhecedor();
  const o = ouvir({ Classe: Falso, aoFim: () => assert.fail('cancelado não termina'), aoErro: () => assert.fail('cancelado não erra') });
  feitos[0].ouve('arroz');
  o.cancelar();
  assert.deepEqual(feitos[0].chamadas, ['start', 'abort']);
  feitos[0].onerror({ error: 'aborted' });
  feitos[0].onend();
});

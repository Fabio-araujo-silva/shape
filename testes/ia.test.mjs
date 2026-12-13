// IA: a foto, a fala e o texto viram itens do diário. Aqui o Claude e a
// ElevenLabs são de mentira: nenhuma chamada sai da máquina.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import taco from '../dados/taco.json' with { type: 'json' };
import { montarBase } from '../nucleo/alimentos.js';
import { limparLancamento } from '../nucleo/diario.js';
import { criarApp } from '../servidor/app.js';
import { criarIa, ErroIa, instrucoes, itensDaSaida, MODELO_PADRAO } from '../servidor/ia.js';
import { criarRepoMemoria } from '../servidor/repo-memoria.js';
import { lerAdmins } from '../servidor/roteador.js';

const base = montarBase(taco);
const arroz = base.find((a) => /^Arroz, tipo 1, cozido/.test(a.n));
const IMAGEM = 'A'.repeat(600);
const AUDIO = 'B'.repeat(800);

/** Um Claude de mentira: guarda o que recebeu e devolve o que mandarem. */
function claudeFalso(resposta) {
  const pedidos = [];
  return {
    pedidos,
    beta: {
      messages: {
        parse: async (params, opcoes) => {
          pedidos.push({ params, opcoes });
          const r = typeof resposta === 'function' ? resposta(params) : resposta;
          if (r instanceof Error) throw r;
          return { stop_reason: 'end_turn', model: 'modelo-de-teste', ...r };
        },
      },
    },
  };
}

const saida = (itens, observacao = '') => ({ parsed_output: { itens, observacao } });

test('saída do modelo: linha da tabela manda nos nutrientes; fora dela vale a composição estimada', () => {
  const itens = itensDaSaida(
    {
      itens: [
        { nome: 'Arroz branco', ref: arroz.ref, gramas: 150.4, medida: '4 colheres de servir', por100: { kcal: 999, p: 99, c: 99, g: 99, f: 9 }, confianca: 'alta' },
        { nome: 'Molho da casa', ref: null, gramas: 30, medida: '2 colheres de sopa', por100: { kcal: 2000, p: 1.26, c: 5, g: 300, f: 0 }, confianca: 'baixa' },
        { nome: 'Suco de laranja', ref: null, gramas: 200, medida: '1 copo', por100: { kcal: 45, p: 0.7, c: 10, g: 0.1, f: 0.2 }, confianca: 'talvez' },
        { nome: 'Nada', ref: arroz.ref, gramas: 0, medida: '', por100: null, confianca: 'alta' },
        { nome: '', ref: arroz.ref, gramas: 100, medida: '', por100: null, confianca: 'alta' },
      ],
    },
    base,
    'foto',
  );
  assert.equal(itens.length, 3);
  // o modelo só aponta a linha: os números são os da TACO, não os que ele inventou
  assert.deepEqual(itens[0].por100, { k: arroz.k, p: arroz.p, c: arroz.c, g: arroz.g, f: arroz.f });
  assert.equal(itens[0].ref, arroz.ref);
  assert.equal(itens[0].gramas, 150);
  assert.equal(itens[0].unidade, 'g');
  assert.equal(itens[0].origem, 'foto');
  assert.equal(itens[0].medida, '4 colheres de servir');
  // estimativa fora da tabela fica dentro do possível
  assert.deepEqual(itens[1].por100, { k: 900, p: 1.3, c: 5, g: 100, f: 0 });
  assert.equal(itens[1].ref, undefined);
  assert.equal(itens[1].confianca, 'baixa');
  // bebida vai em ml; confiança desconhecida vira média
  assert.equal(itens[2].unidade, 'ml');
  assert.equal(itens[2].confianca, 'media');
  // o que sai daqui entra no diário sem ajuste
  for (const item of itens) assert.ok(limparLancamento({ ...item, refeicao: 'almoco' }, { id: 'x', em: 'agora' }).kcal >= 0);
});

test('saída do modelo: linha que não existe cai na busca pelo nome; sem nada, o item some', () => {
  const itens = itensDaSaida(
    {
      itens: [
        { nome: 'Feijão carioca cozido', ref: 'taco:99999', gramas: 140, medida: '1 concha', por100: null, confianca: 'media' },
        { nome: 'Xyzwq', ref: 'taco:99999', gramas: 50, medida: '', por100: null, confianca: 'media' },
      ],
    },
    base,
    'texto',
  );
  assert.equal(itens.length, 1);
  assert.match(itens[0].daTabela, /Feij/);
  assert.equal(itensDaSaida(null, base, 'texto').length, 0);
});

test('foto: o pedido leva a imagem, a tabela em cache, o formato da resposta e o modelo reserva', async () => {
  const claude = claudeFalso(saida([{ nome: 'Arroz', ref: arroz.ref, gramas: 120, medida: '3 colheres', por100: null, confianca: 'alta' }], 'Não dá pra ver o óleo.'));
  const ia = criarIa({ cliente: claude });
  const r = await ia.foto({ imagem: IMAGEM, tipo: 'image/jpeg', dica: '  frango   grelhado ' });
  assert.equal(r.itens.length, 1);
  assert.equal(r.observacao, 'Não dá pra ver o óleo.');

  const { params, opcoes } = claude.pedidos[0];
  assert.equal(params.model, MODELO_PADRAO);
  assert.equal(params.thinking, undefined); // neste modelo o raciocínio é sempre ligado: não se manda nada
  assert.equal(params.tool_choice, undefined);
  assert.deepEqual(params.betas, ['server-side-fallback-2026-07-01']);
  assert.equal(params.fallbacks, 'default');
  assert.equal(params.output_config.effort, 'medium');
  assert.equal(params.output_config.format.type, 'json_schema');
  assert.equal(params.output_config.format.schema.additionalProperties, false);
  assert.deepEqual(params.system[0].cache_control, { type: 'ephemeral' });
  assert.equal(params.system[0].text, instrucoes(base)); // idêntico em toda chamada, senão o cache não pega
  assert.ok(params.system[0].text.includes(`${arroz.ref}|${arroz.n}|`));
  assert.deepEqual(params.messages[0].content[0], { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: IMAGEM } });
  assert.match(params.messages[0].content[1].text, /frango grelhado$/);
  assert.equal(opcoes.maxRetries, 1);
  assert.ok(opcoes.timeout <= 35_000);
  assert.ok(opcoes.signal instanceof AbortSignal);
});

test('foto: arquivo que não é imagem nem chega no modelo', async () => {
  const claude = claudeFalso(saida([]));
  const ia = criarIa({ cliente: claude });
  await assert.rejects(ia.foto({ imagem: IMAGEM, tipo: 'application/pdf' }), (e) => e instanceof ErroIa && e.status === 400);
  await assert.rejects(ia.foto({ imagem: 'curta', tipo: 'image/jpeg' }), (e) => e.tipo === 'ia-foto');
  await assert.rejects(ia.foto({ imagem: `${'*'.repeat(600)}`, tipo: 'image/png' }), (e) => e.tipo === 'ia-foto');
  assert.equal(claude.pedidos.length, 0);
});

test('modelo recusou ou cortou a resposta: erro claro, nunca item pela metade', async () => {
  const recusa = criarIa({ cliente: claudeFalso({ stop_reason: 'refusal', parsed_output: null }) });
  await assert.rejects(recusa.texto({ texto: 'dois ovos' }), (e) => e.tipo === 'ia-recusou' && e.status === 422);
  const cortada = criarIa({ cliente: claudeFalso({ stop_reason: 'max_tokens', parsed_output: { itens: [{ nome: 'Ovo', ref: null, gramas: 50, medida: '', por100: null, confianca: 'alta' }], observacao: '' } }) });
  await assert.rejects(cortada.texto({ texto: 'dois ovos' }), (e) => e.tipo === 'ia-incompleta');
  const vazia = criarIa({ cliente: claudeFalso({ parsed_output: null }) });
  await assert.rejects(vazia.texto({ texto: 'dois ovos' }), (e) => e.tipo === 'ia-incompleta');
  await assert.rejects(vazia.texto({ texto: ' ' }), (e) => e.tipo === 'ia-vazio' && e.status === 400);
});

test('voz: a fala é transcrita e o texto segue pro modelo com esforço baixo', async () => {
  const chamadas = [];
  const eleven = async (url, opcoes) => {
    chamadas.push({ url, opcoes });
    return { ok: true, status: 200, json: async () => ({ text: '  dois ovos mexidos e   um pão francês ' }) };
  };
  const claude = claudeFalso(saida([{ nome: 'Ovo mexido', ref: null, gramas: 100, medida: '2 unidades', por100: { kcal: 170, p: 11, c: 1.5, g: 13, f: 0 }, confianca: 'media' }]));
  const ia = criarIa({ cliente: claude, chaveEleven: 'chave-de-teste', buscarHttp: eleven });
  const r = await ia.voz({ audio: AUDIO, tipo: 'audio/webm;codecs=opus' });
  assert.equal(r.transcricao, 'dois ovos mexidos e um pão francês');
  assert.equal(r.itens[0].origem, 'voz');

  assert.equal(chamadas[0].url, 'https://api.elevenlabs.io/v1/speech-to-text');
  assert.equal(chamadas[0].opcoes.headers['xi-api-key'], 'chave-de-teste');
  const f = chamadas[0].opcoes.body;
  assert.equal(f.get('model_id'), 'scribe_v2');
  assert.equal(f.get('language_code'), 'pt');
  assert.equal(f.get('file').type, 'audio/webm');
  assert.equal(f.get('file').name, 'fala.webm');
  assert.equal(f.get('file').size, 600); // 800 letras de base64 = 600 bytes
  assert.equal(claude.pedidos[0].params.output_config.effort, 'low');
  assert.match(claude.pedidos[0].params.messages[0].content[0].text, /dois ovos mexidos e um pão francês$/);
});

test('voz: sem a chave de transcrição o recurso nem existe; áudio mudo e chave sem permissão têm mensagem própria', async () => {
  assert.equal(criarIa({ cliente: claudeFalso(saida([])) }).voz, null);
  assert.equal(criarIa({}).foto, null);
  const com = (resposta) => criarIa({ cliente: claudeFalso(saida([])), chaveEleven: 'k', buscarHttp: async () => resposta });
  await assert.rejects(com({ ok: true, status: 200, json: async () => ({ text: '' }) }).voz({ audio: AUDIO, tipo: 'audio/mp4' }), (e) => e.tipo === 'voz-vazia' && e.status === 422);
  await assert.rejects(com({ ok: false, status: 401, json: async () => ({}) }).voz({ audio: AUDIO, tipo: 'audio/mp4' }), (e) => e.tipo === 'voz-chave' && e.status === 503);
  await assert.rejects(com({ ok: false, status: 500, json: async () => ({}) }).voz({ audio: AUDIO, tipo: 'audio/mp4' }), (e) => e.tipo === 'voz-fora');
  await assert.rejects(com({ ok: true, status: 200, json: async () => ({ text: 'oi' }) }).voz({ audio: AUDIO, tipo: 'text/plain' }), (e) => e.status === 400);
});

// ---------- rotas ----------

const DONO = { sub: 'g:dono', email: 'dono@exemplo.com', nome: 'Dono' };
const AMIGA = { sub: 'g:amiga', email: 'amiga@exemplo.com', nome: 'Amiga' };

async function montar({ ia, teto }) {
  const repo = criarRepoMemoria();
  const app = criarApp({ repo, admins: lerAdmins(DONO.email), servicos: { ia: ia ? { ...ia, teto } : null }, agora: () => new Date('2026-12-13T15:00:00Z') });
  const como = async (token, metodo, rota, corpo) => app.despachar({ metodo, rota, corpo }, await repo.pessoaDoToken(token));
  await como(DONO, 'PUT', '/admin/acesso', { email: AMIGA.email, acesso: 'autorizado' });
  return { repo, como };
}

test('rotas de IA: só o dono usa, e só ele vê os botões', async () => {
  const ia = criarIa({ cliente: claudeFalso(saida([{ nome: 'Arroz', ref: arroz.ref, gramas: 100, medida: '', por100: null, confianca: 'alta' }])), chaveEleven: 'k', buscarHttp: async () => ({ ok: true, status: 200, json: async () => ({ text: 'arroz' }) }) });
  const { como } = await montar({ ia });

  const dono = await como(DONO, 'GET', '/eu');
  assert.deepEqual([dono.corpo.recursos.foto, dono.corpo.recursos.voz, dono.corpo.recursos.texto], [true, true, true]);
  const amiga = await como(AMIGA, 'GET', '/eu');
  assert.equal(amiga.corpo.acesso, 'autorizado');
  assert.deepEqual([amiga.corpo.recursos.foto, amiga.corpo.recursos.voz, amiga.corpo.recursos.texto], [false, false, false]);

  const negado = await como(AMIGA, 'POST', '/ia/texto', { texto: 'arroz' });
  assert.equal(negado.status, 403);
  assert.equal(negado.corpo.erro, 'ia-so-dono');
  assert.deepEqual((await como(AMIGA, 'GET', '/ia/uso')).corpo, { hoje: 0, teto: 0 });

  const ok = await como(DONO, 'POST', '/ia/texto', { texto: 'arroz' });
  assert.equal(ok.status, 200);
  assert.equal(ok.corpo.itens[0].ref, arroz.ref);
  assert.equal(ok.corpo.itens[0].origem, 'texto');
  assert.deepEqual(ok.corpo.uso, { hoje: 1, teto: 40 });
  assert.equal((await como(DONO, 'POST', '/ia/foto', { imagem: IMAGEM, tipo: 'image/jpeg' })).status, 200);
  const voz = await como(DONO, 'POST', '/ia/voz', { audio: AUDIO, tipo: 'audio/webm' });
  assert.equal(voz.corpo.transcricao, 'arroz');
  assert.deepEqual((await como(DONO, 'GET', '/ia/uso')).corpo, { hoje: 3, teto: 40 });
});

test('rotas de IA: o que o navegador ditou chega como texto e entra no diário como voz', async () => {
  // servidor só com o Claude (sem chave de transcrição): a voz do servidor nem aparece
  const claude = claudeFalso(saida([{ nome: 'Arroz', ref: arroz.ref, gramas: 100, medida: '', por100: null, confianca: 'alta' }]));
  const { como } = await montar({ ia: criarIa({ cliente: claude }) });
  const eu = await como(DONO, 'GET', '/eu');
  assert.deepEqual([eu.corpo.recursos.voz, eu.corpo.recursos.texto], [false, true]);

  const falado = await como(DONO, 'POST', '/ia/texto', { texto: 'quatro colheres de arroz', falado: true });
  assert.equal(falado.status, 200);
  assert.equal(falado.corpo.itens[0].origem, 'voz');
  assert.match(claude.pedidos[0].params.messages[0].content[0].text, /quatro colheres de arroz$/);
  // qualquer outra coisa no campo continua sendo texto digitado
  assert.equal((await como(DONO, 'POST', '/ia/texto', { texto: 'arroz', falado: 'sim' })).corpo.itens[0].origem, 'texto');
});

test('rotas de IA: teto por dia, e chamada que falhou antes de analisar não conta', async () => {
  let falhar = null;
  const ia = criarIa({ cliente: claudeFalso(() => falhar ?? saida([])) });
  const { como, repo } = await montar({ ia, teto: 2 });

  // entrada ruim: devolve a chamada
  const ruim = await como(DONO, 'POST', '/ia/foto', { imagem: 'x', tipo: 'image/jpeg' });
  assert.equal(ruim.status, 400);
  assert.equal(ruim.corpo.erro, 'ia-foto');
  assert.equal((await como(DONO, 'GET', '/ia/uso')).corpo.hoje, 0);

  // recusa do modelo conta (a análise aconteceu)
  falhar = { stop_reason: 'refusal', parsed_output: null };
  const recusa = await como(DONO, 'POST', '/ia/texto', { texto: 'algo' });
  assert.equal(recusa.status, 422);
  assert.equal(recusa.corpo.erro, 'ia-recusou');
  falhar = null;

  assert.equal((await como(DONO, 'POST', '/ia/texto', { texto: 'arroz e feijão' })).corpo.uso.hoje, 2);
  const cheio = await como(DONO, 'POST', '/ia/texto', { texto: 'mais um' });
  assert.equal(cheio.status, 429);
  assert.equal(cheio.corpo.erro, 'ia-teto');
  assert.deepEqual(cheio.corpo.uso, { hoje: 2, teto: 2 });
  assert.equal(ia ? (await repo.ler((await repo.pessoaDoToken(DONO)).id, 'uso-ia', '2026-12-13')).chamadas : 0, 2);
});

test('rotas de IA: servidor sem chave responde que o recurso está desligado', async () => {
  const { como } = await montar({ ia: null });
  const r = await como(DONO, 'POST', '/ia/foto', { imagem: IMAGEM, tipo: 'image/jpeg' });
  assert.equal(r.status, 503);
  assert.equal(r.corpo.erro, 'ia-desligada');
  assert.equal((await como(DONO, 'GET', '/eu')).corpo.recursos.foto, false);
});

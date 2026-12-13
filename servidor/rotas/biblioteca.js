// A biblioteca de comida de cada pessoa: recentes e frequentes, os alimentos
// que ela cadastrou e as refeições salvas (um toque lança o café de sempre).
import { limparLancamento } from '../../nucleo/diario.js';
import { gerarId } from '../cripto.js';
import { Falha } from '../roteador.js';
import { validar } from './comum.js';

const texto = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

function limparAlimento(b) {
  const n = texto(b.n ?? b.nome, 120);
  if (!n) throw Object.assign(new Error('campo inválido'), { campo: 'nome' });
  const num = (v, campo, max) => {
    const x = Number(v ?? 0);
    if (!Number.isFinite(x) || x < 0 || x > max) throw Object.assign(new Error('campo inválido'), { campo });
    return Math.round(x * 100) / 100;
  };
  const a = { n, k: num(b.k, 'kcal', 950), p: num(b.p, 'p', 100), c: num(b.c, 'c', 100), g: num(b.g, 'g', 100), f: num(b.f, 'f', 100) };
  const marca = texto(b.marca, 80);
  if (marca) a.marca = marca;
  const codigo = String(b.codigo ?? '').replace(/\D/g, '').slice(0, 14);
  if (codigo.length >= 8) a.codigo = codigo;
  // a porção do rótulo: { nome: 'unidade', g: 25 }
  const medidas = (Array.isArray(b.medidas) ? b.medidas : []).slice(0, 6).map((m) => ({ nome: texto(m?.nome, 40), g: Number(m?.g) })).filter((m) => m.nome && m.g > 0 && m.g <= 5000);
  if (medidas.length) a.medidas = medidas;
  if (b.liquido === true) a.liquido = true;
  return a;
}

export function rotasDaBiblioteca(r) {
  // Uma chamada só abre a tela de adicionar: recentes, meus alimentos e refeições salvas.
  r.em('GET /biblioteca', async ({ repo, pessoa }) => {
    const [freq, meus, refeicoes] = await Promise.all([repo.ler(pessoa.id, 'frequentes', ''), repo.listar(pessoa.id, 'alimento'), repo.listar(pessoa.id, 'refeicao-salva')]);
    const itens = Object.values(freq?.itens ?? {});
    return {
      recentes: [...itens].sort((a, b) => (a.ultimo < b.ultimo ? 1 : -1)).slice(0, 40).map((x) => ({ ...x.item, vezes: x.vezes, refeicaoUsada: x.refeicao })),
      frequentes: [...itens].filter((x) => x.vezes > 1).sort((a, b) => b.vezes - a.vezes).slice(0, 20).map((x) => ({ ...x.item, vezes: x.vezes, refeicaoUsada: x.refeicao })),
      meus: meus.map((m) => ({ ...m.doc, ref: `meu:${m.chave}` })),
      refeicoes: refeicoes.map((m) => ({ ...m.doc, id: m.chave })),
    };
  });

  r.em('POST /alimentos', async ({ corpo, repo, pessoa }) => {
    const a = validar(() => limparAlimento(corpo));
    if ((await repo.listar(pessoa.id, 'alimento')).length >= 500) throw new Falha(400, 'Você já tem alimentos demais cadastrados.');
    const id = gerarId();
    await repo.alterar(pessoa.id, 'alimento', id, () => a);
    return { alimento: { ...a, ref: `meu:${id}` } };
  });

  r.em('PUT /alimentos/:id', async ({ params, corpo, repo, pessoa }) => {
    const a = validar(() => limparAlimento(corpo));
    const gravado = await repo.alterar(pessoa.id, 'alimento', params.id, (atual) => (atual ? a : undefined));
    if (!gravado) throw new Falha(404, 'Esse alimento não existe mais.');
    return { alimento: { ...a, ref: `meu:${params.id}` } };
  });

  r.em('DELETE /alimentos/:id', async ({ params, repo, pessoa }) => {
    await repo.alterar(pessoa.id, 'alimento', params.id, () => null);
    return { ok: true };
  });

  // { nome, itens: [lançamento…] } — guarda uma refeição pra lançar de novo com um toque
  r.em('POST /refeicoes', async ({ corpo, repo, pessoa }) => {
    const nome = texto(corpo.nome, 60);
    const brutos = Array.isArray(corpo.itens) ? corpo.itens : [];
    if (!nome || !brutos.length || brutos.length > 40) throw new Falha(400, 'Dê um nome e de 1 a 40 itens.');
    const itens = validar(() => brutos.map((b) => limparLancamento({ ...b, refeicao: 'x' }, { id: '', em: '' }))).map(({ id: _, em: __, refeicao: ___, chaveExterna: ____, ...resto }) => resto);
    if ((await repo.listar(pessoa.id, 'refeicao-salva')).length >= 100) throw new Falha(400, 'Você já tem refeições salvas demais.');
    const id = gerarId();
    await repo.alterar(pessoa.id, 'refeicao-salva', id, () => ({ nome, itens }));
    return { refeicao: { id, nome, itens } };
  });

  r.em('DELETE /refeicoes/:id', async ({ params, repo, pessoa }) => {
    await repo.alterar(pessoa.id, 'refeicao-salva', params.id, () => null);
    return { ok: true };
  });

  r.em('DELETE /recentes', async ({ repo, pessoa }) => {
    await repo.alterar(pessoa.id, 'frequentes', '', () => null);
    return { ok: true };
  });
}

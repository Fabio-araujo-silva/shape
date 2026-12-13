// A mesma bateria roda nos dois repositórios: memória e Postgres (PGlite, em memória).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { criarRepoMemoria } from '../servidor/repo-memoria.js';
import { conexaoPglite, criarRepoPg } from '../servidor/repo-pg.js';

const fabricas = {
  memoria: async () => criarRepoMemoria(),
  postgres: async () => criarRepoPg(conexaoPglite(new PGlite())),
};

const ANA = { sub: 'google:1', email: 'Ana@Exemplo.com', nome: 'Ana', foto: null };
const BIA = { sub: 'google:2', email: 'bia@exemplo.com', nome: 'Bia', foto: 'https://x/y.png' };

for (const [nome, fabrica] of Object.entries(fabricas)) {
  test(`${nome}: pessoa nasce pendente, e-mail em minúsculas, e é a mesma no segundo login`, async () => {
    const repo = await fabrica();
    const a = await repo.pessoaDoToken(ANA);
    assert.equal(a.acesso, 'pendente');
    assert.equal(a.email, 'ana@exemplo.com');
    const de_novo = await repo.pessoaDoToken({ ...ANA, nome: 'Ana Maria' });
    assert.equal(de_novo.id, a.id);
    assert.equal(de_novo.nome, 'Ana Maria');
  });

  test(`${nome}: acesso liberado antes do primeiro login vale quando a pessoa entra`, async () => {
    const repo = await fabrica();
    await repo.definirAcesso('BIA@exemplo.com', 'autorizado', 'dono@exemplo.com');
    const b = await repo.pessoaDoToken(BIA);
    assert.equal(b.acesso, 'autorizado');
    assert.equal(b.acessoPor, 'dono@exemplo.com');
    assert.equal(b.sub, 'google:2');
    assert.equal((await repo.pessoas()).length, 1);
    const negada = await repo.definirAcesso('bia@exemplo.com', 'negado', 'dono@exemplo.com');
    assert.equal(negada.acesso, 'negado');
    assert.equal((await repo.pessoaDoToken(BIA)).acesso, 'negado');
  });

  test(`${nome}: docs são por pessoa, tipo e chave`, async () => {
    const repo = await fabrica();
    const a = await repo.pessoaDoToken(ANA);
    const b = await repo.pessoaDoToken(BIA);
    assert.equal(await repo.ler(a.id, 'dia', '2026-12-13'), null);
    await repo.alterar(a.id, 'dia', '2026-12-13', () => ({ aguaMl: 950 }));
    await repo.alterar(a.id, 'dia', '2026-12-13', (d) => ({ ...d, aguaMl: d.aguaMl + 950 }));
    assert.deepEqual(await repo.ler(a.id, 'dia', '2026-12-13'), { aguaMl: 1900 });
    assert.equal(await repo.ler(b.id, 'dia', '2026-12-13'), null);
    assert.equal(await repo.ler(a.id, 'perfil', ''), null);
  });

  test(`${nome}: alterar devolvendo undefined não muda e null apaga`, async () => {
    const repo = await fabrica();
    const a = await repo.pessoaDoToken(ANA);
    await repo.alterar(a.id, 'perfil', '', () => ({ alturaCm: 180 }));
    assert.deepEqual(await repo.alterar(a.id, 'perfil', '', () => undefined), { alturaCm: 180 });
    assert.deepEqual(await repo.ler(a.id, 'perfil', ''), { alturaCm: 180 });
    assert.equal(await repo.alterar(a.id, 'perfil', '', () => null), null);
    assert.equal(await repo.ler(a.id, 'perfil', ''), null);
  });

  test(`${nome}: listar em ordem de chave, com intervalo e limite (os últimos)`, async () => {
    const repo = await fabrica();
    const a = await repo.pessoaDoToken(ANA);
    for (const dia of ['2026-12-03', '2026-12-01', '2026-12-02', '2026-11-30']) await repo.alterar(a.id, 'dia', dia, () => ({ dia }));
    await repo.alterar(a.id, 'medida', '2026-12-02', () => ({ pesoKg: 100 }));
    const todos = await repo.listar(a.id, 'dia');
    assert.deepEqual(todos.map((x) => x.chave), ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03']);
    assert.deepEqual((await repo.listar(a.id, 'dia', { de: '2026-12-01', ate: '2026-12-02' })).map((x) => x.chave), ['2026-12-01', '2026-12-02']);
    assert.deepEqual((await repo.listar(a.id, 'dia', { limite: 2 })).map((x) => x.chave), ['2026-12-02', '2026-12-03']);
    assert.deepEqual((await repo.listar(a.id, 'dia', { limite: 1 }))[0].doc, { dia: '2026-12-03' });
  });

  test(`${nome}: escritas simultâneas no mesmo doc não se perdem`, async () => {
    const repo = await fabrica();
    const a = await repo.pessoaDoToken(ANA);
    await Promise.all(Array.from({ length: 12 }, () => repo.alterar(a.id, 'dia', '2026-12-13', (d) => ({ n: (d?.n ?? 0) + 1 }))));
    assert.deepEqual(await repo.ler(a.id, 'dia', '2026-12-13'), { n: 12 });
  });

  test(`${nome}: chave de integração acha o dono e some quando apagada`, async () => {
    const repo = await fabrica();
    const a = await repo.pessoaDoToken(ANA);
    const b = await repo.pessoaDoToken(BIA);
    const c = await repo.criarChave(a.id, 'bandeco', 'hash-da-ana', 'Bandejão');
    assert.equal(c.usadoEm, null);
    const dona = await repo.pessoaDaChave('hash-da-ana');
    assert.equal(dona.pessoa.id, a.id);
    assert.equal(dona.chave.tipo, 'bandeco');
    assert.equal(await repo.pessoaDaChave('outra'), null);
    const lista = await repo.chaves(a.id);
    assert.equal(lista.length, 1);
    assert.ok(lista[0].usadoEm);
    assert.equal(lista[0].hash, undefined);
    assert.equal(await repo.apagarChave(b.id, c.id), false);
    assert.equal(await repo.apagarChave(a.id, c.id), true);
    assert.equal(await repo.pessoaDaChave('hash-da-ana'), null);
  });
}

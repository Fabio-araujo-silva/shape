// O portão: entra quem quiser com o Google, usa só quem o dono autorizar.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarApp } from '../servidor/app.js';
import { cifrar, decifrar, gerarChave, sha256Hex } from '../servidor/cripto.js';
import { criarRepoMemoria } from '../servidor/repo-memoria.js';
import { lerAdmins } from '../servidor/roteador.js';

const DONO = { sub: 'google:dono', email: 'dono@exemplo.com', nome: 'Dono' };
const VISITA = { sub: 'google:visita', email: 'visita@exemplo.com', nome: 'Visita' };

async function montar() {
  const repo = criarRepoMemoria();
  const app = criarApp({ repo, admins: lerAdmins('Dono@Exemplo.com') });
  const como = async (token, metodo, rota, corpo) => app.despachar({ metodo, rota, corpo }, token && (await repo.pessoaDoToken(token)));
  return { repo, app, como };
}

test('sem login: 401 em qualquer rota', async () => {
  const { como } = await montar();
  const r = await como(null, 'GET', '/eu');
  assert.equal(r.status, 401);
  assert.equal(r.corpo.erro, 'entrar');
});

test('o dono já nasce autorizado, mesmo com o banco dizendo "pendente"', async () => {
  const { como } = await montar();
  const r = await como(DONO, 'GET', '/eu');
  assert.equal(r.status, 200);
  assert.equal(r.corpo.acesso, 'autorizado');
  assert.equal(r.corpo.conta.admin, true);
  assert.ok('perfil' in r.corpo);
});

test('visita entra, fica pendente e não recebe nada além da própria conta', async () => {
  const { como } = await montar();
  const eu = await como(VISITA, 'GET', '/eu');
  assert.equal(eu.status, 200);
  assert.equal(eu.corpo.acesso, 'pendente');
  assert.equal(eu.corpo.conta.admin, false);
  assert.equal('perfil' in eu.corpo, false);
  const admin = await como(VISITA, 'GET', '/admin/pessoas');
  assert.equal(admin.status, 403);
  const libera = await como(VISITA, 'PUT', '/admin/acesso', { email: VISITA.email, acesso: 'autorizado' });
  assert.equal(libera.status, 403);
});

test('o dono vê o pedido, libera, e a visita passa a usar; depois tira e ela volta a ser barrada', async () => {
  const { como } = await montar();
  await como(VISITA, 'GET', '/eu');
  const lista = await como(DONO, 'GET', '/admin/pessoas');
  const pedido = lista.corpo.pessoas.find((p) => p.email === VISITA.email);
  assert.equal(pedido.acesso, 'pendente');
  assert.equal(pedido.entrou, true);
  assert.equal(lista.corpo.pessoas.find((p) => p.email === DONO.email).dono, true);

  assert.equal((await como(DONO, 'PUT', '/admin/acesso', { email: 'VISITA@exemplo.com', acesso: 'autorizado' })).status, 200);
  assert.equal((await como(VISITA, 'GET', '/eu')).corpo.acesso, 'autorizado');

  assert.equal((await como(DONO, 'PUT', '/admin/acesso', { email: VISITA.email, acesso: 'negado' })).status, 200);
  assert.equal((await como(VISITA, 'GET', '/eu')).corpo.acesso, 'negado');
});

test('o dono libera um e-mail que ainda nem entrou; não mexe no próprio acesso; recusa lixo', async () => {
  const { como } = await montar();
  assert.equal((await como(DONO, 'PUT', '/admin/acesso', { email: 'nova@exemplo.com', acesso: 'autorizado' })).status, 200);
  const nova = (await como(DONO, 'GET', '/admin/pessoas')).corpo.pessoas.find((p) => p.email === 'nova@exemplo.com');
  assert.equal(nova.entrou, false);
  assert.equal((await como({ sub: 'google:nova', email: 'nova@exemplo.com', nome: 'Nova' }, 'GET', '/eu')).corpo.acesso, 'autorizado');
  assert.equal((await como(DONO, 'PUT', '/admin/acesso', { email: DONO.email, acesso: 'negado' })).status, 400);
  assert.equal((await como(DONO, 'PUT', '/admin/acesso', { email: 'sem-arroba', acesso: 'autorizado' })).status, 400);
  assert.equal((await como(DONO, 'PUT', '/admin/acesso', { email: 'a@b.co', acesso: 'rei' })).status, 400);
});

test('rota que não existe: 404; método errado: 405', async () => {
  const { como } = await montar();
  assert.equal((await como(DONO, 'GET', '/nao-existe')).status, 404);
  assert.equal((await como(DONO, 'DELETE', '/eu')).status, 405);
});

test('cripto: chave de integração, hash estável e cifra que só abre com o segredo certo', async () => {
  const chave = gerarChave();
  assert.match(chave, /^shp_[\w-]{40,}$/);
  assert.notEqual(chave, gerarChave());
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const cifrado = await cifrar('segredo do hevy', 's1');
  assert.notEqual(cifrado, await cifrar('segredo do hevy', 's1'));
  assert.equal(await decifrar(cifrado, 's1'), 'segredo do hevy');
  await assert.rejects(decifrar(cifrado, 's2'));
});

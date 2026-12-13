// Chaves de integração e as rotas que outros sites chamam com elas.
//
// O bandejão (outro site, sem login) guarda uma chave "shp_…" que a pessoa
// gerou aqui e manda o prato montado pra /api/externo/refeicao. A chave só
// serve pra isso: não lê o diário nem mexe em mais nada.
//
// No sentido contrário, o Shape manda os totais do dia pra Ofensiva (o app de
// hábitos). Isso acontece sozinho a cada mudança (aposMudar); aqui fica só a
// rota do botão "mandar este dia agora".
import { ehDia } from '../../nucleo/datas.js';
import { limparLancamento } from '../../nucleo/diario.js';
import { refeicoesDe } from '../../nucleo/metas.js';
import { gerarChave, gerarId, sha256Hex } from '../cripto.js';
import { Falha } from '../roteador.js';
import { aposMudar, conferirDia, estadoDoDia, hojeDe, lerPerfil, mudarDia, validar } from './comum.js';

const TIPOS = { bandeco: 'Bandejão' };

/** Em que refeição da pessoa cai o "almoço" ou o "jantar" de quem mandou. */
function refeicaoDaPessoa(perfil, pedida) {
  const lista = refeicoesDe(perfil);
  const direta = lista.find((x) => x.id === pedida);
  if (direta) return direta.id;
  const pista = pedida === 'jantar' ? /jant|noite/i : /almo/i;
  return (lista.find((x) => pista.test(x.nome)) ?? lista[Math.min(lista.length - 1, pedida === 'jantar' ? 3 : 1)]).id;
}

export function rotasDeIntegracao(r) {
  r.em('GET /chaves', async ({ repo, pessoa }) => ({ chaves: await repo.chaves(pessoa.id) }));

  // { tipo: 'bandeco' } → a chave aparece UMA vez (no banco fica só o hash dela)
  r.em('POST /chaves', async ({ corpo, repo, pessoa }) => {
    const tipo = corpo.tipo in TIPOS ? corpo.tipo : null;
    if (!tipo) throw new Falha(400, 'Tipo de integração desconhecido.');
    const atuais = await repo.chaves(pessoa.id);
    // uma chave por integração: gerar outra desliga a antiga
    for (const c of atuais.filter((x) => x.tipo === tipo)) await repo.apagarChave(pessoa.id, c.id);
    const chave = gerarChave();
    const criada = await repo.criarChave(pessoa.id, tipo, await sha256Hex(chave), TIPOS[tipo]);
    return { chave, ...criada };
  });

  r.em('DELETE /chaves/:id', async ({ params, repo, pessoa }) => ({ ok: await repo.apagarChave(pessoa.id, params.id) }));

  // ---- ofensiva ----

  // { dia? } — manda os totais desse dia (padrão: hoje) e devolve o que ficou marcado em cada hábito de lá
  r.em('POST /ofensiva/sincronizar', async (c) => {
    const { corpo, repo, pessoa, servicos } = c;
    if (!servicos.ofensiva) throw new Falha(503, 'A ligação com a Ofensiva não está configurada neste servidor.', { erro: 'sem-ofensiva' });
    const perfil = await lerPerfil(repo, pessoa);
    if (perfil?.integracoes?.ofensiva !== true) throw new Falha(400, 'Ligue a Ofensiva antes de mandar o dia.', { erro: 'desligada' });
    const dia = ehDia(corpo.dia) ? corpo.dia : hojeDe(perfil, c.agora);
    conferirDia(dia, perfil, c.agora);
    const estado = await estadoDoDia({ repo, pessoa, dia, perfil });
    try {
      const r = await servicos.ofensiva.enviar(pessoa, estado);
      return { ok: true, dia, habitos: r.habitos, semHabitos: r.motivo === 'sem-habitos' };
    } catch (erro) {
      if (erro?.erro === 'sem-conta') throw new Falha(404, 'Não achei a sua conta na Ofensiva. Entre lá uma vez com este mesmo Google e tente de novo.', { erro: 'sem-conta' });
      throw new Falha(502, 'A Ofensiva não respondeu agora. Tente de novo em instantes.', { erro: 'ofensiva-fora' });
    }
  });

  // ---- chamadas com a chave (de outro site) ----

  // Pra quem conectou conferir que a chave vale e mostrar o primeiro nome.
  r.em('GET /externo/eu', async ({ pessoa }) => ({ ok: true, nome: String(pessoa.nome ?? '').split(' ')[0] || null }));

  // { dia, refeicao: 'almoco'|'jantar', chaveExterna, itens: [{ nome, gramas, qtd, unidade, kcal, p, c, g, f }] }
  // Troca tudo o que tinha chegado antes com a mesma chaveExterna: mandar de novo corrige, não duplica.
  r.em('POST /externo/refeicao', async (c) => {
    const { corpo, repo, pessoa } = c;
    const dia = String(corpo.dia ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new Falha(400, 'Dia inválido.');
    const chaveExterna = String(corpo.chaveExterna ?? '').trim().slice(0, 120);
    if (!chaveExterna) throw new Falha(400, 'Falta a identificação da refeição.');
    const brutos = Array.isArray(corpo.itens) ? corpo.itens : null;
    if (!brutos || brutos.length > 40) throw new Falha(400, 'Mande até 40 itens.');
    const perfil = await lerPerfil(repo, pessoa);
    conferirDia(dia, perfil, c.agora);
    const refeicao = refeicaoDaPessoa(perfil, corpo.refeicao === 'jantar' ? 'jantar' : 'almoco');
    const em = c.agora().toISOString();
    const novos = validar(() => brutos.map((b) => limparLancamento({ ...b, refeicao, chaveExterna, origem: 'bandeco' }, { id: gerarId(), em })));

    const { doc } = await mudarDia({ repo, pessoa, dia, idem: c.idem }, (d) => {
      d.lancamentos = d.lancamentos.filter((l) => l.chaveExterna !== chaveExterna);
      if (d.lancamentos.length + novos.length > 300) throw new Falha(400, 'Esse dia já tem lançamentos demais.');
      d.lancamentos.push(...novos);
    });
    const estado = await estadoDoDia({ repo, pessoa, dia, perfil, doc });
    await aposMudar(c, estado, perfil);
    // quem mandou só fica sabendo do que mandou
    return { ok: true, dia, refeicao, itens: novos.length, kcal: novos.reduce((s, l) => s + l.kcal, 0) };
  });

  // ?dia=&chave= — tira o que tinha sido mandado
  r.em('DELETE /externo/refeicao', async (c) => {
    const { consulta, repo, pessoa } = c;
    const dia = String(consulta.dia ?? '');
    const chaveExterna = String(consulta.chave ?? '').slice(0, 120);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !chaveExterna) throw new Falha(400, 'Diga o dia e a refeição.');
    const perfil = await lerPerfil(repo, pessoa);
    const { doc } = await mudarDia({ repo, pessoa, dia, idem: null }, (d) => {
      const antes = d.lancamentos.length;
      d.lancamentos = d.lancamentos.filter((l) => l.chaveExterna !== chaveExterna);
      return d.lancamentos.length !== antes;
    });
    await aposMudar(c, await estadoDoDia({ repo, pessoa, dia, perfil, doc }), perfil);
    return { ok: true, dia };
  });
}

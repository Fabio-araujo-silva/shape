// O diário: comida por refeição, água, passos, andares, treinos e o fechamento.
// Toda rota devolve o estado inteiro do dia (doc + resumo + corpo): o app só
// troca o que tem na tela pelo que voltou.
import { intervalo } from '../../nucleo/datas.js';
import { limparLancamento, mudarQuantidade, resumoDoDia, temRegistro } from '../../nucleo/diario.js';
import { refeicoesDe } from '../../nucleo/metas.js';
import { gastoPorTempo, INTENSIDADES, MAX_KCAL_DO_TREINO, MODELOS, montarTreino, passosPorTempo } from '../../nucleo/treino.js';
import { gerarId } from '../cripto.js';
import { Falha } from '../roteador.js';
import { aposMudar, conferirDia, corpoNoDia, estadoDoDia, lerMedidas, lerPerfil, mudarDia, validar } from './comum.js';

const MAX_LANCAMENTOS = 300;

/** Guarda o que a pessoa lançou pra aparecer em "recentes" e "frequentes". */
async function lembrar(repo, pessoa, lancamentos, agora) {
  const novos = lancamentos.filter((l) => l.origem !== 'bandeco' && l.origem !== 'copia');
  if (!novos.length) return;
  await repo.alterar(pessoa.id, 'frequentes', '', (atual) => {
    const itens = atual?.itens ?? {};
    for (const l of novos) {
      const chave = (l.ref || l.nome.toLowerCase()).slice(0, 120);
      const { id: _, refeicao: __, em: ___, chaveExterna: ____, ...item } = l;
      itens[chave] = { vezes: (itens[chave]?.vezes ?? 0) + 1, ultimo: agora, refeicao: l.refeicao, item };
    }
    // fica com os 150 mais recentes
    const ordenado = Object.entries(itens).sort((a, b) => (a[1].ultimo < b[1].ultimo ? 1 : -1)).slice(0, 150);
    return { itens: Object.fromEntries(ordenado) };
  });
}

export function rotasDoDia(r) {
  const ctxDoDia = async (c) => {
    const perfil = await lerPerfil(c.repo, c.pessoa);
    conferirDia(c.params.dia, perfil, c.agora);
    return { perfil, dia: c.params.dia };
  };

  const responder = async (c, perfil, doc) => {
    const estado = await estadoDoDia({ repo: c.repo, pessoa: c.pessoa, dia: c.params.dia, perfil, doc });
    await aposMudar(c, estado, perfil);
    return estado;
  };

  r.em('GET /dia/:dia', async (c) => estadoDoDia({ repo: c.repo, pessoa: c.pessoa, dia: c.params.dia }));

  // { itens: [lançamento, …] } ou um lançamento só
  r.em('POST /dia/:dia/lancamentos', async (c) => {
    const { perfil, dia } = await ctxDoDia(c);
    const brutos = Array.isArray(c.corpo.itens) ? c.corpo.itens : [c.corpo];
    if (!brutos.length || brutos.length > 60) throw new Falha(400, 'Mande de 1 a 60 itens por vez.');
    const refeicoes = new Set(refeicoesDe(perfil).map((x) => x.id));
    const em = c.agora().toISOString();
    const novos = validar(() => brutos.map((b) => limparLancamento(b, { id: gerarId(), em })));
    for (const l of novos) if (!refeicoes.has(l.refeicao)) throw new Falha(400, `Refeição desconhecida: ${l.refeicao}.`);

    const { doc, saida } = await mudarDia({ ...c, dia }, (d) => {
      if (d.lancamentos.length + novos.length > MAX_LANCAMENTOS) throw new Falha(400, 'Esse dia já tem lançamentos demais.');
      d.lancamentos.push(...novos);
      return true;
    });
    if (saida) await lembrar(c.repo, c.pessoa, novos, em);
    return responder(c, perfil, doc);
  });

  // muda quantidade, refeição, nome ou os números de um lançamento
  r.em('PATCH /dia/:dia/lancamentos/:id', async (c) => {
    const { perfil, dia } = await ctxDoDia(c);
    const b = c.corpo;
    const { doc } = await mudarDia({ ...c, dia }, (d) => {
      const i = d.lancamentos.findIndex((l) => l.id === c.params.id);
      if (i < 0) throw new Falha(404, 'Esse lançamento não existe mais.');
      let l = d.lancamentos[i];
      if (b.qtd != null || b.gramas != null) {
        const qtd = b.qtd == null ? null : Number(b.qtd);
        const gramas = b.gramas == null ? null : Number(b.gramas);
        if ((qtd != null && !(qtd > 0 && qtd <= 100000)) || (gramas != null && !(gramas > 0 && gramas <= 20000))) throw new Falha(400, 'Quantidade inválida.');
        l = mudarQuantidade(l, { qtd, gramas });
      }
      // edição livre dos números (lançamento sem tabela) ou troca de refeição/nome
      const editado = validar(() => limparLancamento({ ...l, ...Object.fromEntries(['nome', 'refeicao', 'kcal', 'p', 'c', 'g', 'f', 'unidade', 'gramasPorUnidade'].filter((k) => k in b).map((k) => [k, b[k]])), por100: 'kcal' in b || 'p' in b || 'c' in b || 'g' in b ? null : l.por100 }, { id: l.id, em: l.em, origemPadrao: l.origem }));
      if (!refeicoesDe(perfil).some((x) => x.id === editado.refeicao)) throw new Falha(400, 'Refeição desconhecida.');
      d.lancamentos[i] = editado;
    });
    return responder(c, perfil, doc);
  });

  r.em('DELETE /dia/:dia/lancamentos/:id', async (c) => {
    const { perfil, dia } = await ctxDoDia(c);
    const { doc } = await mudarDia({ ...c, dia }, (d) => {
      d.lancamentos = d.lancamentos.filter((l) => l.id !== c.params.id);
    });
    return responder(c, perfil, doc);
  });

  // { de: 'AAAA-MM-DD', refeicao?: id, para?: id } — copia uma refeição (ou o dia todo) de outro dia
  r.em('POST /dia/:dia/copiar', async (c) => {
    const { perfil, dia } = await ctxDoDia(c);
    const de = String(c.corpo.de ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(de)) throw new Falha(400, 'Diga de que dia copiar.');
    const origem = await c.repo.ler(c.pessoa.id, 'dia', de);
    const escolhidos = (origem?.lancamentos ?? []).filter((l) => !c.corpo.refeicao || l.refeicao === c.corpo.refeicao);
    if (!escolhidos.length) throw new Falha(404, 'Não tem nada pra copiar nesse dia.');
    const para = c.corpo.para && refeicoesDe(perfil).some((x) => x.id === c.corpo.para) ? c.corpo.para : null;
    const em = c.agora().toISOString();
    const { doc } = await mudarDia({ ...c, dia }, (d) => {
      if (d.lancamentos.length + escolhidos.length > MAX_LANCAMENTOS) throw new Falha(400, 'Esse dia já tem lançamentos demais.');
      for (const l of escolhidos) {
        const { chaveExterna: _, ...resto } = l;
        d.lancamentos.push({ ...resto, id: gerarId(), em, refeicao: para ?? l.refeicao, origem: 'copia' });
      }
    });
    return responder(c, perfil, doc);
  });

  // { ml } — soma (ou tira, se negativo) água. É o botão do copo.
  r.em('POST /dia/:dia/agua', async (c) => {
    const { perfil, dia } = await ctxDoDia(c);
    const ml = Number(c.corpo.ml);
    if (!Number.isFinite(ml) || ml === 0 || Math.abs(ml) > 5000) throw new Falha(400, 'Quantidade de água inválida.');
    const { doc } = await mudarDia({ ...c, dia }, (d) => {
      d.aguaMl = Math.min(30000, Math.max(0, Math.round((d.aguaMl || 0) + ml)));
    });
    return responder(c, perfil, doc);
  });

  // { passos?, andares? } — os totais do dia (o que o relógio mostra)
  r.em('PUT /dia/:dia/atividade', async (c) => {
    const { perfil, dia } = await ctxDoDia(c);
    const ler = (v, max) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > max) throw new Falha(400, 'Número inválido.');
      return Math.round(n);
    };
    const { doc } = await mudarDia({ ...c, dia }, (d) => {
      if ('passos' in c.corpo) d.passos = ler(c.corpo.passos, 200000);
      if ('andares' in c.corpo) d.andares = ler(c.corpo.andares, 2000);
    });
    return responder(c, perfil, doc);
  });

  // Marca o treino do dia. O gasto sai do algoritmo (séries, descanso e peso).
  //   { modeloId }                         um dos modelos prontos (Push, Pull, Legs…)
  //   { hevy: { treinoId } }               um treino feito, importado do Hevy
  //   { hevy: { rotinaId } }               uma rotina do Hevy (o treino planejado)
  //   { manual: { nome, minutos, intensidade } }
  //   duracaoMin? troca a duração estimada
  r.em('POST /dia/:dia/treinos', async (c) => {
    const { perfil, dia } = await ctxDoDia(c);
    const b = c.corpo;
    const corpo = corpoNoDia(perfil, await lerMedidas(c.repo, c.pessoa), dia);
    if (!corpo) throw new Falha(400, 'Registre seu peso e sua altura pra calcular o gasto do treino.', { erro: 'sem-corpo' });
    const { pesoKg, alturaCm, sexo } = corpo;
    const duracao = b.duracaoMin == null ? null : Number(b.duracaoMin);
    if (duracao != null && !(duracao >= 5 && duracao <= 600)) throw new Falha(400, 'Duração inválida.');

    let treino;
    if (b.manual) {
      const nome = String(b.manual.nome ?? '').trim().slice(0, 80);
      const minutos = Number(b.manual.minutos);
      if (!nome || !(minutos >= 1 && minutos <= 600)) throw new Falha(400, 'Diga o nome e os minutos da atividade.');
      const intensidade = INTENSIDADES.some((i) => i.id === b.manual.intensidade) ? b.manual.intensidade : 'moderada';
      treino = { nome, origem: 'manual', kcal: gastoPorTempo({ pesoKg, minutos, intensidade }), duracaoMin: Math.round(minutos), duracaoEstimada: false, series: 0, intensidade, volume: {}, exercicios: [] };
      // caminhada, corrida e jogo: os passos dessa atividade já estão na contagem do relógio
      const passos = passosPorTempo({ nome, minutos });
      if (passos > 0) treino.passos = passos;
    } else if (b.modeloId) {
      const modelo = MODELOS.find((m) => m.id === b.modeloId);
      if (!modelo) throw new Falha(404, 'Modelo de treino desconhecido.');
      treino = montarTreino({ nome: modelo.nome, origem: 'modelo', exercicios: modelo.exercicios, pesoKg, alturaCm, sexo, duracaoMin: duracao, extra: { modeloId: modelo.id } });
    } else if (b.hevy) {
      const hevy = await c.repo.ler(c.pessoa.id, 'hevy', '');
      const feito = b.hevy.treinoId ? hevy?.treinos?.find((t) => t.id === String(b.hevy.treinoId)) : null;
      const rotina = b.hevy.rotinaId ? hevy?.rotinas?.find((t) => t.id === String(b.hevy.rotinaId)) : null;
      const fonte = feito ?? rotina;
      if (!fonte) throw new Falha(404, 'Esse treino não está mais na sua lista do Hevy. Sincronize de novo.');
      treino = montarTreino({
        nome: fonte.titulo,
        origem: 'hevy',
        exercicios: fonte.exercicios,
        pesoKg,
        alturaCm,
        sexo,
        duracaoMin: duracao ?? (feito ? feito.duracaoMin : null),
        extra: feito ? { hevyTreinoId: feito.id, inicio: feito.inicio ?? null } : { hevyRotinaId: rotina.id },
      });
    } else throw new Falha(400, 'Diga qual treino você fez.');

    treino.id = gerarId();
    treino.em = c.agora().toISOString();
    const { doc } = await mudarDia({ ...c, dia }, (d) => {
      // o mesmo treino do Hevy marcado de novo troca o anterior
      if (treino.hevyTreinoId) d.treinos = d.treinos.filter((t) => t.hevyTreinoId !== treino.hevyTreinoId);
      if (d.treinos.length >= 8) throw new Falha(400, 'Esse dia já tem treinos demais.');
      d.treinos.push(treino);
    });
    return responder(c, perfil, doc);
  });

  // { kcal } — a pessoa pode corrigir o gasto (ex.: o relógio mediu outro valor)
  r.em('PATCH /dia/:dia/treinos/:id', async (c) => {
    const { perfil, dia } = await ctxDoDia(c);
    const kcal = Number(c.corpo.kcal);
    if (!(kcal >= 0 && kcal <= MAX_KCAL_DO_TREINO)) throw new Falha(400, 'Gasto inválido.');
    const { doc } = await mudarDia({ ...c, dia }, (d) => {
      const t = d.treinos.find((x) => x.id === c.params.id);
      if (!t) throw new Falha(404, 'Esse treino não existe mais.');
      t.kcalCalculada ??= t.kcal;
      t.kcal = Math.round(kcal);
      t.ajustado = t.kcal !== t.kcalCalculada;
    });
    return responder(c, perfil, doc);
  });

  r.em('DELETE /dia/:dia/treinos/:id', async (c) => {
    const { perfil, dia } = await ctxDoDia(c);
    const { doc } = await mudarDia({ ...c, dia }, (d) => {
      d.treinos = d.treinos.filter((t) => t.id !== c.params.id);
    });
    return responder(c, perfil, doc);
  });

  // { fechado: true|false } — fecha o dia: a conta final fica guardada no histórico
  r.em('PUT /dia/:dia/fechamento', async (c) => {
    const { perfil, dia } = await ctxDoDia(c);
    const { doc } = await mudarDia({ ...c, dia }, (d) => {
      if (c.corpo.fechado === false) delete d.fechado;
      else d.fechado = { em: c.agora().toISOString() };
    });
    return responder(c, perfil, doc);
  });

  // ?de=&ate= — um resumo por dia, pros gráficos, a semana e o calendário
  r.em('GET /historico', async (c) => {
    const { de, ate } = c.consulta;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(de ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(ate ?? '') || de > ate) throw new Falha(400, 'Período inválido.');
    if (intervalo(de, ate).length > 400) throw new Falha(400, 'Período longo demais.');
    const [perfil, docs, medidas] = await Promise.all([lerPerfil(c.repo, c.pessoa), c.repo.listar(c.pessoa.id, 'dia', { de, ate }), lerMedidas(c.repo, c.pessoa)]);
    const dias = docs
      .filter((d) => temRegistro(d.doc))
      .map(({ chave: dia, doc }) => {
        const corpo = corpoNoDia(perfil, medidas, dia);
        const s = resumoDoDia({ doc, perfil, corpo });
        return {
          dia,
          ...s.consumido,
          aguaMl: s.agua.ml,
          passos: s.passos.n,
          andares: s.andares,
          treinos: (doc.treinos ?? []).map((t) => ({ nome: t.nome, kcal: t.kcal, volume: t.volume ?? {} })),
          gasto: s.gasto?.total ?? null,
          exercicio: s.exercicio,
          saldo: s.saldo,
          batidas: s.batidas,
          fechado: !!doc.fechado,
        };
      });
    return { de, ate, dias, medidas: medidas.filter((m) => m.dia >= de && m.dia <= ate), metas: perfil?.metas ?? {} };
  });
}

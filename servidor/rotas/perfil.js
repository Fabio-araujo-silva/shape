// Perfil (metas, refeições, ajustes), medidas do corpo e a tela "Corpo".
import { diaNoFuso, ehDia, somarDias } from '../../nucleo/datas.js';
import { limparPerfil, metasSugeridas, RITMOS } from '../../nucleo/metas.js';
import { ativacoes, somarVolumes } from '../../nucleo/treino.js';
import { Falha } from '../roteador.js';
import { conferirDia, corpoNoDia, hojeDe, lerMedidas, lerPerfil, validar } from './comum.js';

const CAMPOS_DA_MEDIDA = [
  ['pesoKg', 25, 400],
  ['bf', 0.02, 0.7],
  ['cinturaCm', 40, 250],
  ['pescocoCm', 20, 80],
  ['quadrilCm', 50, 250],
];

/** Confere uma medida. BF pode chegar em % (26,5) ou em fração (0,265). */
export function limparMedida(bruto, anterior = {}) {
  const m = { ...anterior };
  for (const [campo, min, max] of CAMPOS_DA_MEDIDA) {
    if (!(campo in bruto)) continue;
    if (bruto[campo] === null || bruto[campo] === '') {
      delete m[campo];
      continue;
    }
    let v = Number(bruto[campo]);
    if (campo === 'bf' && v > 1) v /= 100;
    if (!Number.isFinite(v) || v < min || v > max) throw Object.assign(new Error('campo inválido'), { campo });
    m[campo] = campo === 'bf' ? Math.round(v * 1000) / 1000 : Math.round(v * 10) / 10;
  }
  if (typeof bruto.origem === 'string') m.origem = bruto.origem.slice(0, 20);
  return m;
}

export function rotasDoPerfil(r) {
  // Grava o que vier (só os campos conhecidos). Serve pro começo e pros ajustes.
  r.em('PUT /perfil', async ({ corpo, repo, pessoa, agora }) => {
    const perfil = await repo.alterar(pessoa.id, 'perfil', '', (atual) =>
      validar(() => limparPerfil(corpo, atual ?? {}, { hoje: diaNoFuso(agora(), typeof corpo.fuso === 'string' ? corpo.fuso : atual?.fuso || undefined) })),
    );
    return { perfil };
  });

  // ?ritmo=&passos= — metas calculadas pro corpo de hoje (a tela de metas oferece, a pessoa decide).
  // `conta` diz de onde a sugestão saiu: o gasto de um dia assim e o saldo que ela dá.
  r.em('GET /metas/sugestao', async ({ consulta, repo, pessoa, agora }) => {
    const perfil = await lerPerfil(repo, pessoa);
    const hoje = hojeDe(perfil, agora);
    const corpo = corpoNoDia(perfil, await lerMedidas(repo, pessoa), hoje);
    if (!corpo || corpo.idade == null) throw new Falha(400, 'Faltam peso, altura ou data de nascimento.', { erro: 'sem-corpo' });
    const ritmo = RITMOS.some((x) => x.id === consulta.ritmo) ? consulta.ritmo : perfil?.ritmo ?? 'manter';
    // "0" é resposta válida (quem não conta passos); sem o parâmetro vale a meta que a pessoa já tem
    const pedidos = consulta.passos == null || consulta.passos === '' ? NaN : Number(consulta.passos);
    const passos = pedidos >= 0 ? Math.min(100000, Math.round(pedidos)) : perfil?.metas?.passos;
    const { conta, ...metas } = metasSugeridas({ ...corpo, bf: corpo.metodo === 'estimado' ? null : corpo.bf, ritmo, ajustes: perfil ?? {}, ...(passos != null ? { passos } : {}) });
    return { ritmo, metas, conta };
  });

  r.em('GET /medidas', async ({ repo, pessoa }) => ({ medidas: await lerMedidas(repo, pessoa) }));

  // { pesoKg?, bf?, cinturaCm?, pescocoCm?, quadrilCm? } — junta com o que já tinha no dia
  r.em('PUT /medidas/:dia', async ({ params, corpo, repo, pessoa, agora }) => {
    const perfil = await lerPerfil(repo, pessoa);
    conferirDia(params.dia, perfil, agora);
    const medida = await repo.alterar(pessoa.id, 'medida', params.dia, (atual) => {
      const m = validar(() => limparMedida(corpo, atual ?? {}));
      return Object.keys(m).some((k) => k !== 'origem') ? m : null;
    });
    const hoje = hojeDe(perfil, agora);
    const medidas = await lerMedidas(repo, pessoa);
    return { medida: medida ? { ...medida, dia: params.dia } : null, medidas, corpo: corpoNoDia(perfil, medidas, hoje) };
  });

  r.em('DELETE /medidas/:dia', async ({ params, repo, pessoa, agora }) => {
    await repo.alterar(pessoa.id, 'medida', params.dia, () => null);
    const perfil = await lerPerfil(repo, pessoa);
    const medidas = await lerMedidas(repo, pessoa);
    return { medidas, corpo: corpoNoDia(perfil, medidas, hojeDe(perfil, agora)) };
  });

  // ?dia= — tudo da tela Corpo: composição, medidas e os músculos trabalhados no dia e na semana
  r.em('GET /corpo', async ({ consulta, repo, pessoa, agora }) => {
    const perfil = await lerPerfil(repo, pessoa);
    const dia = ehDia(consulta.dia) ? consulta.dia : hojeDe(perfil, agora);
    const [medidas, docs] = await Promise.all([lerMedidas(repo, pessoa), repo.listar(pessoa.id, 'dia', { de: somarDias(dia, -6), ate: dia })]);
    const treinos = docs.flatMap((d) => (d.doc.treinos ?? []).map((t) => ({ dia: d.chave, id: t.id, nome: t.nome, kcal: t.kcal, duracaoMin: t.duracaoMin, volume: t.volume ?? {} })));
    const doDia = somarVolumes(treinos.filter((t) => t.dia === dia).map((t) => t.volume));
    const daSemana = somarVolumes(treinos.map((t) => t.volume));
    return {
      dia,
      corpo: corpoNoDia(perfil, medidas, dia),
      medidas,
      treinos,
      dia1: { volume: doDia, ativacoes: ativacoes(doDia, 5) },
      semana: { volume: daSemana, ativacoes: ativacoes(daSemana, 10) },
    };
  });
}

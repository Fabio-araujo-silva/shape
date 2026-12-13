// Hevy: a pessoa cola a chave da API dela (fica cifrada no banco) e o app traz
// as rotinas e os treinos feitos, pra marcar no dia com um toque. Quem não tem
// o Hevy Pro importa o CSV exportado pelo app do Hevy.
import { medidaDoHevy, modelosDoHevy, rotinaDoHevy, treinoDoHevy, treinosDoCsv } from '../../nucleo/hevy.js';
import { volumePorGrupo } from '../../nucleo/treino.js';
import { cifrar, decifrar } from '../cripto.js';
import { ErroHevy } from '../hevy.js';
import { Falha } from '../roteador.js';
import { lerPerfil } from './comum.js';

const MAX_TREINOS = 60;

/** O que a lista do app mostra de um treino ou rotina (sem as séries todas). */
function resumir(t) {
  const volume = volumePorGrupo(t.exercicios ?? []);
  return {
    id: t.id,
    titulo: t.titulo,
    dia: t.dia ?? null,
    duracaoMin: t.duracaoMin ?? null,
    exercicios: (t.exercicios ?? []).length,
    series: (t.exercicios ?? []).reduce((s, e) => s + (e.series?.length ?? 0), 0),
    grupos: Object.entries(volume).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([g]) => g),
  };
}

const publico = (doc) => ({
  conectado: !!doc?.chave,
  usuario: doc?.usuario ?? null,
  sincronizadoEm: doc?.sincronizadoEm ?? null,
  csvEm: doc?.csvEm ?? null,
  rotinas: (doc?.rotinas ?? []).map(resumir),
  treinos: (doc?.treinos ?? []).map(resumir),
});

const traduzir = (erro) => {
  if (erro instanceof ErroHevy) throw new Falha(erro.tipo === 'chave' ? 400 : 502, erro.message, { erro: `hevy-${erro.tipo}` });
  throw erro;
};

/** Junta treinos novos com os que já estavam (pelo id), do mais novo pro mais antigo. */
function juntarTreinos(antigos = [], novos = []) {
  const porId = new Map(antigos.map((t) => [t.id, t]));
  for (const t of novos) porId.set(t.id, t);
  return [...porId.values()].sort((a, b) => ((a.inicio ?? a.dia ?? '') < (b.inicio ?? b.dia ?? '') ? 1 : -1)).slice(0, MAX_TREINOS);
}

export function rotasDoHevy(r) {
  async function sincronizar({ repo, pessoa, servicos, agora }, chave, { comMedidas = true } = {}) {
    const hevy = servicos.hevy;
    const perfil = await lerPerfil(repo, pessoa);
    const atual = (await repo.ler(pessoa.id, 'hevy', '')) ?? {};
    const [usuario, rotinasBrutas, treinosBrutos, medidasBrutas] = await Promise.all([hevy.usuario(chave), hevy.rotinas(chave), hevy.treinos(chave), comMedidas ? hevy.medidas(chave).catch(() => []) : []]).catch(traduzir);

    // os grupos musculares vêm dos "modelos de exercício": só busca de novo se aparecer um desconhecido
    let modelos = atual.modelos ?? {};
    const usados = [...rotinasBrutas, ...treinosBrutos].flatMap((t) => (t.exercises ?? []).map((e) => e.exercise_template_id));
    if (usados.some((id) => id && !(id in modelos))) modelos = modelosDoHevy(await hevy.modelos(chave).catch(traduzir));
    // guarda só os que a pessoa usa (a lista inteira tem centenas)
    const enxutos = Object.fromEntries([...new Set(usados)].filter((id) => id in modelos).map((id) => [id, modelos[id]]));

    const rotinas = rotinasBrutas.map((x) => rotinaDoHevy(x, modelos));
    const treinos = treinosBrutos.map((x) => treinoDoHevy(x, modelos, perfil?.fuso || 'America/Sao_Paulo'));

    let medidasNovas = 0;
    for (const m of medidasBrutas.map(medidaDoHevy).filter(Boolean)) {
      const { dia, ...campos } = m;
      // nunca passa por cima do que a pessoa registrou aqui
      await repo.alterar(pessoa.id, 'medida', dia, (existente) => {
        if (existente) return undefined;
        medidasNovas++;
        return { ...campos, origem: 'hevy' };
      });
    }

    const doc = await repo.alterar(pessoa.id, 'hevy', '', (d) => ({
      ...(d ?? {}),
      usuario: { nome: usuario?.name ?? null, usuario: usuario?.username ?? null },
      sincronizadoEm: agora().toISOString(),
      modelos: enxutos,
      rotinas,
      treinos: juntarTreinos((d?.treinos ?? []).filter((t) => t.id.startsWith('csv:')), treinos),
    }));
    return { ...publico(doc), medidasNovas };
  }

  r.em('GET /hevy', async ({ repo, pessoa, servicos }) => ({ ...publico(await repo.ler(pessoa.id, 'hevy', '')), disponivel: !!(servicos.hevy && servicos.segredo) }));

  // { chave } — confere com o Hevy, guarda cifrada e já traz tudo
  r.em('PUT /hevy/chave', async (c) => {
    const { corpo, repo, pessoa, servicos } = c;
    if (!servicos.hevy || !servicos.segredo) throw new Falha(503, 'A ligação com o Hevy não está configurada neste servidor.');
    const chave = String(corpo.chave ?? '').trim();
    if (!/^[\w-]{20,100}$/.test(chave)) throw new Falha(400, 'Isso não parece uma chave da API do Hevy.');
    await servicos.hevy.usuario(chave).catch(traduzir);
    const cifrada = await cifrar(chave, servicos.segredo);
    await repo.alterar(pessoa.id, 'hevy', '', (d) => ({ ...(d ?? {}), chave: cifrada }));
    return sincronizar(c, chave);
  });

  r.em('POST /hevy/sincronizar', async (c) => {
    const { repo, pessoa, servicos } = c;
    const doc = await repo.ler(pessoa.id, 'hevy', '');
    if (!doc?.chave || !servicos.hevy || !servicos.segredo) throw new Falha(400, 'Conecte o Hevy primeiro.', { erro: 'hevy-desconectado' });
    let chave;
    try {
      chave = await decifrar(doc.chave, servicos.segredo);
    } catch {
      throw new Falha(400, 'Não consegui abrir a chave guardada. Cole a chave do Hevy de novo.', { erro: 'hevy-chave' });
    }
    return sincronizar(c, chave, { comMedidas: c.corpo.medidas !== false });
  });

  // { texto } — o CSV de "Exportar dados" do Hevy (funciona sem o Pro)
  r.em('POST /hevy/csv', async ({ corpo, repo, pessoa, agora }) => {
    let treinos;
    try {
      treinos = treinosDoCsv(String(corpo.texto ?? ''));
    } catch (erro) {
      throw new Falha(400, erro.message);
    }
    if (!treinos.length) throw new Falha(400, 'Não achei nenhum treino nesse arquivo.');
    const recentes = treinos.slice(0, MAX_TREINOS);
    // sem a API não há rotinas: o treino mais recente de cada nome vira o modelo dele
    const porNome = new Map();
    for (const t of treinos) if (!porNome.has(t.titulo)) porNome.set(t.titulo, { id: `csv-rotina:${t.titulo}`.slice(0, 80), titulo: t.titulo, pasta: null, exercicios: t.exercicios });
    const doc = await repo.alterar(pessoa.id, 'hevy', '', (d) => ({
      ...(d ?? {}),
      csvEm: agora().toISOString(),
      rotinas: d?.chave && d.rotinas?.length ? d.rotinas : [...porNome.values()].slice(0, 30),
      treinos: juntarTreinos(d?.treinos ?? [], recentes),
    }));
    return { ...publico(doc), importados: treinos.length };
  });

  // desliga e apaga tudo o que veio do Hevy (os treinos já marcados nos dias ficam)
  r.em('DELETE /hevy', async ({ repo, pessoa }) => {
    await repo.alterar(pessoa.id, 'hevy', '', () => null);
    return publico(null);
  });
}

// Hoje: o painel do dia. Calorias (meta − alimentos + exercício), macros, o
// botão da água, o gasto do dia aberto em parcelas, movimento, treino e as refeições.
import { porRefeicao } from '../../../nucleo/diario.js';
import { COPO_PADRAO_ML, refeicoesDe } from '../../../nucleo/metas.js';
import { nomeDoGrupo } from '../../../nucleo/treino.js';
import { avisar, avisarErro, comBotao } from '../avisos.js';
import { delegar, gramas, html, lerNumero, litros, num, pintar } from '../dom.js';
import { loja, mudarDia, recarregar } from '../estado.js';
import { abrirFolha } from '../folha.js';
import { anel, barra } from '../graficos.js';
import { icone } from '../icones.js';

const MACROS = [
  { id: 'p', nome: 'Proteína', cor: 'var(--proteina)' },
  { id: 'g', nome: 'Gordura', cor: 'var(--gordura)' },
  { id: 'c', nome: 'Carboidrato', cor: 'var(--carbo)' },
];

export const copoDe = (perfil) => perfil?.copoMl || COPO_PADRAO_ML;

/** "Ovo, de galinha, inteiro, cozido" → "Ovo": a tabela separa por vírgula, e a prévia da refeição também. */
export const nomeCurto = (nome) => String(nome ?? '').split(',')[0].replace(/\s*\(.*\)\s*$/, '').trim();

function cartaoCalorias(r) {
  if (r.metas.kcal == null) {
    return html`<section class="cartao vazio"><b>Defina suas metas</b>Com a meta de calorias o painel mostra quanto ainda resta no dia.
      <div class="folha-acoes"><a class="botao" href="#/mais">Ajustar metas</a></div></section>`;
  }
  const passou = r.restante < 0;
  const miolo = html`<b class="numero anel-numero">${num(Math.abs(r.restante))}</b><small class="suave">${passou ? 'kcal acima' : 'kcal restam'}</small>`;
  return html`<section class="cartao calorias">
    <header><h2>Calorias</h2><span class="suave formula">meta − alimentos${r.somaExercicio ? ' + exercício' : ''}</span></header>
    <div class="calorias-corpo">
      ${anel({
        fracao: r.consumido.kcal / r.disponivel,
        cor: passou ? 'var(--serio)' : 'var(--destaque)',
        miolo,
        rotulo: passou ? `Passou ${num(-r.restante)} kcal da meta` : `Restam ${num(r.restante)} de ${num(r.disponivel)} kcal`,
      })}
      <dl class="conta">
        <div><dt>${icone('meta', 18)}Meta</dt><dd class="numero">${num(r.metas.kcal)}</dd></div>
        <div><dt>${icone('prato', 18)}Alimentos</dt><dd class="numero">${num(r.consumido.kcal)}</dd></div>
        <div><dt>${icone('fogo', 18)}Exercício</dt><dd class="numero">${num(r.somaExercicio ? r.exercicioSomado : r.exercicio)}</dd></div>
      </dl>
    </div>
    ${passou && html`<p class="estado serio">${icone('alerta', 17)}Passou ${num(-r.restante)} kcal da meta de hoje</p>`}
    ${!r.somaExercicio && r.exercicio > 0 && html`<p class="fraco nota-p">O exercício não aumenta a sua meta (dá pra mudar em Mais → Metas).</p>`}
    ${r.somaExercicio && r.exercicioNaMeta > 0 && html`<p class="fraco nota-p">A meta já conta com ${num(r.passos.meta)} passos (${num(r.exercicioNaMeta)} kcal): só soma o exercício que passar disso.</p>`}
  </section>`;
}

function cartaoMacros(r) {
  return html`<section class="cartao">
    <header><h2>Macros</h2><span class="suave">gramas</span></header>
    <div class="macros">
      ${MACROS.map((m) => {
        const comeu = r.consumido[m.id];
        const meta = r.metas[m.id];
        const falta = meta != null ? meta - comeu : null;
        return html`<div class="macro">
          <div class="macro-topo">
            <span class="macro-nome"><i class="ponto-cor" style="--cor:${m.cor}"></i>${m.nome}</span>
            <span class="numero"><b>${gramas(comeu)}</b>${meta != null ? html`<span class="suave"> / ${gramas(meta)} g</span>` : ' g'}</span>
          </div>
          ${meta != null && barra({ fracao: comeu / meta, cor: m.cor, rotulo: `${m.nome}: ${gramas(comeu)} de ${gramas(meta)} gramas` })}
          ${falta != null && html`<small class="fraco">${falta >= 0 ? `faltam ${gramas(falta)} g` : `${gramas(-falta)} g acima`}</small>`}
        </div>`;
      })}
    </div>
  </section>`;
}

function cartaoAgua(r, perfil) {
  const copo = copoDe(perfil);
  const { ml, meta } = r.agua;
  const falta = meta != null ? meta - ml : null;
  return html`<section class="cartao agua">
    <header><h2>Água</h2><span class="numero"><b>${litros(ml)}</b>${meta != null && html`<span class="suave"> de ${litros(meta)}</span>`}</span></header>
    <div class="agua-acoes">
      <button class="botao agua-mais" data-acao="agua-mais">${icone('agua', 22)}<span>+ ${num(copo)} ml</span></button>
      <button class="redondo agua-menos" data-acao="agua-menos" aria-label="Tirar ${num(copo)} ml" ${ml > 0 ? '' : 'disabled'}>${icone('desfazer', 22)}</button>
    </div>
    ${meta != null && barra({ fracao: ml / meta, cor: 'var(--agua)', rotulo: `Água: ${litros(ml)} de ${litros(meta)}` })}
    ${falta != null &&
    (falta > 0
      ? html`<small class="fraco">faltam ${litros(falta)} · ${num(Math.ceil(falta / copo))}× ${num(copo)} ml</small>`
      : html`<p class="estado bom">${icone('certo', 17)}Meta de água batida</p>`)}
  </section>`;
}

const PARCELAS = [
  ['basal', 'Repouso', 'o que o corpo gasta parado, em 24 h'],
  ['diaADia', 'Dia a dia', 'ficar em pé, se mexer, tarefas'],
  ['digestao', 'Digestão', 'o custo de digerir o que comeu'],
  ['passos', 'Passos', ''],
  ['andares', 'Andares', ''],
  ['treino', 'Treino', ''],
];

export function parcelasDoGasto(g) {
  const maior = Math.max(...PARCELAS.map(([k]) => g[k] || 0), 1);
  return html`<div class="parcelas">
    ${PARCELAS.map(
      ([k, nome]) => html`<div class="parcela">
        <span>${nome}</span>
        <div class="medidor" style="--cor:var(--gasto)" aria-hidden="true"><i style="width:${(((g[k] || 0) / maior) * 100).toFixed(1)}%"></i></div>
        <b class="numero">${num(g[k] || 0)}</b>
      </div>`,
    )}
  </div>`;
}

function cartaoGasto(e, ehHoje) {
  const r = e.resumo;
  if (!r.gasto) {
    return html`<section class="cartao vazio"><b>Quanto você gasta por dia?</b>Registre peso, altura e data de nascimento pra o app calcular o gasto do dia.
      <div class="folha-acoes"><a class="botao" href="#/corpo">Registrar</a></div></section>`;
  }
  const fechado = !!e.doc.fechado;
  return html`<section class="cartao gasto">
    <header><h2>Gasto ${ehHoje ? 'de hoje' : 'do dia'}</h2>${fechado ? html`<span class="selo-p">${icone('certo', 14)}dia fechado</span>` : ehHoje ? html`<span class="selo-p">previsão do dia inteiro</span>` : ''}</header>
    <p class="heroi"><b class="numero">${num(r.gasto.total)}</b><span class="suave">kcal</span></p>
    ${parcelasDoGasto(r.gasto)}
    <p class="saldo suave numero">comeu ${num(r.consumido.kcal)} − gastou ${num(r.gasto.total)} = <b>${r.saldo > 0 ? '+' : '−'}${num(Math.abs(r.saldo))} kcal</b></p>
    <button class="botao suave largo" data-acao="fechar-dia">${fechado ? 'Ver o fechamento' : 'Fechar o dia'}</button>
  </section>`;
}

function cartaoMovimento(r) {
  const g = r.gasto;
  return html`<section class="cartao">
    <header><h2>Movimento</h2><button class="botao texto pequeno" data-acao="movimento">Editar</button></header>
    <div class="duplas">
      <button class="tile" data-acao="movimento">
        <span class="tile-rotulo">${icone('passos', 18)}Passos</span>
        <b class="numero">${num(r.passos.n)}</b>
        ${r.passos.meta ? barra({ fracao: r.passos.n / r.passos.meta, cor: 'var(--gasto)', rotulo: `Passos: ${num(r.passos.n)} de ${num(r.passos.meta)}` }) : ''}
        <small class="fraco">${r.passos.meta ? `meta ${num(r.passos.meta)}` : ''}${g ? ` · ${num(g.passos)} kcal` : ''}</small>
        ${g?.passosDescontados > 0 ? html`<small class="fraco">${num(g.passosDescontados)} já contam no treino</small>` : ''}
      </button>
      <button class="tile" data-acao="movimento">
        <span class="tile-rotulo">${icone('escada', 18)}Andares</span>
        <b class="numero">${num(r.andares)}</b>
        <small class="fraco">${g ? `${num(g.andares)} kcal` : 'subidos'}</small>
      </button>
    </div>
  </section>`;
}

const ORIGEM_DO_TREINO = { hevy: 'Hevy', modelo: 'modelo', manual: 'manual' };

export function linhaDoTreino(t) {
  const detalhe = [t.duracaoMin ? `${t.duracaoMin} min${t.duracaoEstimada ? ' (estimado)' : ''}` : null, t.series ? `${t.series} séries` : null, ORIGEM_DO_TREINO[t.origem]].filter(Boolean).join(' · ');
  return html`<button class="linha" data-acao="treino" data-id="${t.id}">
    <span class="bolha">${icone('halter', 20)}</span>
    <span class="miolo"><b>${t.nome}</b><small>${detalhe}</small></span>
    <span class="valor">${num(t.kcal)} <small>kcal</small></span>
  </button>`;
}

function cartaoTreino(e) {
  const treinos = e.doc.treinos ?? [];
  const volume = {};
  for (const t of treinos) for (const [g, s] of Object.entries(t.volume ?? {})) volume[g] = (volume[g] ?? 0) + s;
  const grupos = Object.entries(volume).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return html`<section class="cartao">
    <header><h2>Treino</h2>${treinos.length ? html`<button class="botao texto pequeno" data-acao="marcar-treino">Adicionar</button>` : ''}</header>
    ${treinos.length
      ? html`<div class="lista">${treinos.map(linhaDoTreino)}</div>
          ${grupos.length ? html`<div class="chips">${grupos.map(([g]) => html`<span class="selo-p">${nomeDoGrupo(g)}</span>`)}</div>` : ''}`
      : html`<p class="suave">Qual treino você fez? O app calcula o gasto pelas séries, pelo descanso e pelo seu peso.</p>
          <button class="botao suave largo" data-acao="marcar-treino">${icone('halter', 20)}Marcar treino</button>`}
  </section>`;
}

function cartaoRefeicoes(e, perfil) {
  const grupos = porRefeicao(e.doc.lancamentos, refeicoesDe(perfil));
  return html`<section class="cartao">
    <header><h2>Refeições</h2><a class="botao texto pequeno" href="#/diario">Ver diário</a></header>
    <div class="lista">
      ${grupos.map(
        (g) => html`<div class="linha">
          <a class="miolo" href="#/diario"><b>${g.nome}</b><small>${g.itens.length ? `${g.itens.length} ${g.itens.length === 1 ? 'item' : 'itens'} · ${g.itens.map((i) => nomeCurto(i.nome)).join(', ')}` : 'nada ainda'}</small></a>
          <span class="valor">${g.itens.length ? html`${num(g.totais.kcal)} <small>kcal</small>` : ''}</span>
          <button class="redondo mais-p" data-acao="adicionar-em" data-refeicao="${g.id}" aria-label="Adicionar em ${g.nome}">${icone('mais', 22)}</button>
        </div>`,
      )}
    </div>
  </section>`;
}

function esqueleto() {
  return html`<div class="cartao"><div class="esqueleto" style="height:150px"></div></div>
    <div class="cartao"><div class="esqueleto" style="height:110px"></div></div>
    <div class="cartao"><div class="esqueleto" style="height:96px"></div></div>`;
}

function modelo({ estado: e, perfil, dia, hoje, falha }) {
  if (!e) {
    return falha
      ? html`<section class="cartao vazio"><b>Não carregou</b>${falha.message}<div class="folha-acoes"><button class="botao" data-acao="tentar">Tentar de novo</button></div></section>`
      : esqueleto();
  }
  return html`${cartaoCalorias(e.resumo)}${cartaoMacros(e.resumo)}${cartaoAgua(e.resumo, perfil)}${cartaoGasto(e, dia === hoje)}${cartaoMovimento(e.resumo)}${cartaoTreino(e)}${cartaoRefeicoes(e, perfil)}`;
}

// ---------- ações ----------

export async function somarAgua(ml) {
  navigator.vibrate?.(12);
  try {
    await mudarDia('POST', '/agua', { ml }, {
      otimista: (e) => {
        e.doc.aguaMl = Math.max(0, (e.doc.aguaMl || 0) + ml);
        e.resumo.agua.ml = e.doc.aguaMl;
      },
    });
    if (ml > 0) avisar(`Água: +${num(ml)} ml`, { acao: { rotulo: 'Desfazer', fn: () => somarAgua(-ml) } });
  } catch (erro) {
    avisarErro(erro);
  }
}

export function abrirMovimento() {
  const d = loja.estado?.doc ?? {};
  const folha = abrirFolha({
    titulo: 'Movimento do dia',
    conteudo: html`<p class="suave">Os totais do dia, como aparecem no relógio ou na pulseira.</p>
      <form class="campos-2" id="form-mov">
        <label class="campo"><span>Passos</span><input name="passos" inputmode="numeric" autocomplete="off" value="${d.passos || ''}" placeholder="0"></label>
        <label class="campo"><span>Andares</span><input name="andares" inputmode="numeric" autocomplete="off" value="${d.andares || ''}" placeholder="0"></label>
      </form>
      <div class="folha-acoes"><button class="botao largo" data-acao="salvar-mov">Salvar</button></div>`,
    acoes: {
      'salvar-mov': (botao) =>
        comBotao(botao, async () => {
          const f = folha.corpo.querySelector('#form-mov');
          const passos = lerNumero(f.passos.value) ?? 0;
          const andares = lerNumero(f.andares.value) ?? 0;
          await mudarDia('PUT', '/atividade', { passos, andares });
          folha.fechar();
        }),
    },
  });
  folha.corpo.querySelector('#form-mov').addEventListener('submit', (e) => {
    e.preventDefault();
    folha.corpo.querySelector('[data-acao="salvar-mov"]').click();
  });
}

export function abrirOpcoesDoTreino(id) {
  const t = loja.estado?.doc.treinos.find((x) => x.id === id);
  if (!t) return;
  const p = t.partes;
  const folha = abrirFolha({
    titulo: t.nome,
    conteudo: html`<p class="heroi"><b class="numero">${num(t.kcal)}</b><span class="suave">kcal além do repouso</span></p>
      ${p
        ? html`<div class="lista">
            ${p.series ? html`<div class="linha"><span class="miolo"><b>Séries</b><small>${t.series} séries, tempo sob carga</small></span><span class="valor">${num(p.series)}</span></div>` : ''}
            ${p.descanso ? html`<div class="linha"><span class="miolo"><b>Entre as séries</b><small>o corpo segue acelerado no descanso</small></span><span class="valor">${num(p.descanso)}</span></div>` : ''}
            ${p.cardio ? html`<div class="linha"><span class="miolo"><b>Cardio</b><small>por distância ou tempo</small></span><span class="valor">${num(p.cardio)}</span></div>` : ''}
            ${p.posTreino ? html`<div class="linha"><span class="miolo"><b>Pós-treino</b><small>consumo elevado depois do treino</small></span><span class="valor">${num(p.posTreino)}</span></div>` : ''}
          </div>`
        : ''}
      ${t.passos > 0 ? html`<p class="fraco nota-p">Cerca de ${num(t.passos)} passos do seu dia foram dados aqui: eles saem da parcela de passos pra não contar duas vezes.</p>` : ''}
      ${t.ajustado ? html`<p class="fraco nota-p">Você corrigiu este valor (o cálculo deu ${num(t.kcalCalculada)} kcal).</p>` : ''}
      <label class="campo"><span>Corrigir o gasto (se o relógio mediu outro valor)</span>
        <span class="com-unidade"><input id="kcal-treino" inputmode="numeric" autocomplete="off" value="${t.kcal}"><i>kcal</i></span></label>
      <div class="folha-acoes">
        <button class="botao largo" data-acao="salvar-kcal">Salvar</button>
        <button class="botao perigo largo" data-acao="tirar-treino">Tirar este treino do dia</button>
      </div>`,
    acoes: {
      'salvar-kcal': (botao) =>
        comBotao(botao, async () => {
          const kcal = lerNumero(folha.corpo.querySelector('#kcal-treino').value);
          if (kcal == null || kcal < 0) throw new Error('Digite as calorias.');
          await mudarDia('PATCH', `/treinos/${id}`, { kcal });
          folha.fechar();
        }),
      'tirar-treino': (botao) =>
        comBotao(botao, async () => {
          await mudarDia('DELETE', `/treinos/${id}`);
          folha.fechar();
          avisar('Treino removido');
        }),
    },
  });
}

const carregarE = (importar, nome) => async (el) => {
  try {
    (await importar())[nome](el?.dataset ?? {});
  } catch (erro) {
    avisarErro(erro);
  }
};

export function montar(raiz) {
  const soltar = delegar(raiz, {
    'agua-mais': () => somarAgua(copoDe(loja.perfil)),
    'agua-menos': () => somarAgua(-copoDe(loja.perfil)),
    movimento: () => abrirMovimento(),
    treino: (el) => abrirOpcoesDoTreino(el.dataset.id),
    'marcar-treino': carregarE(() => import('./treino.js'), 'abrirTreino'),
    'fechar-dia': carregarE(() => import('./fechamento.js'), 'abrirFechamento'),
    'adicionar-em': carregarE(() => import('./adicionar.js'), 'abrirAdicionar'),
    tentar: () => recarregar(),
  });
  return {
    atualizar: (l) => pintar(raiz, modelo(l)),
    desmontar: soltar,
  };
}

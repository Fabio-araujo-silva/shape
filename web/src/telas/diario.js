// Diário: o dia por refeição, do jeito dos contadores de calorias. Cada
// refeição com seus itens e o botão de adicionar; depois exercício, água e a
// tabela de totais contra a meta.
import { somarDias } from '../../../nucleo/datas.js';
import { porRefeicao } from '../../../nucleo/diario.js';
import { refeicoesDe } from '../../../nucleo/metas.js';
import { api } from '../api.js';
import { avisar, avisarErro, comBotao } from '../avisos.js';
import { delegar, gramas, html, litros, num, pintar } from '../dom.js';
import { loja, mudarDia, recarregar } from '../estado.js';
import { abrirFolha } from '../folha.js';
import { icone } from '../icones.js';
import { abrirAlimento, modeloDeLancamento, textoDaPorcao } from './alimento.js';
import { abrirMovimento, abrirOpcoesDoTreino, copoDe, linhaDoTreino, somarAgua } from './hoje.js';

const SELO_DA_ORIGEM = { foto: 'foto', voz: 'voz', texto: 'IA', bandeco: 'bandejão', off: 'mercado' };

function equacao(r) {
  if (r.metas.kcal == null) return '';
  const passou = r.restante < 0;
  return html`<section class="cartao equacao" aria-label="Meta menos alimentos${r.somaExercicio ? ' mais exercício' : ''}">
    <div><b class="numero">${num(r.metas.kcal)}</b><small>meta</small></div>
    <i>−</i>
    <div><b class="numero">${num(r.consumido.kcal)}</b><small>alimentos</small></div>
    ${r.somaExercicio ? html`<i>+</i><div><b class="numero">${num(r.exercicioSomado)}</b><small>exercício</small></div>` : ''}
    <i>=</i>
    <div class="final"><b class="numero">${num(Math.abs(r.restante))}</b><small>${passou ? 'acima' : 'restam'}</small></div>
  </section>`;
}

function refeicao(g) {
  return html`<section class="cartao refeicao">
    <header>
      <h2>${g.nome}</h2>
      <span class="numero">${g.itens.length ? html`<b>${num(g.totais.kcal)}</b> <span class="suave">kcal</span>` : ''}</span>
    </header>
    ${g.itens.length
      ? html`<div class="lista">
          ${g.itens.map(
            (l) => html`<button class="linha" data-acao="item" data-id="${l.id}">
              <span class="miolo"><b>${l.nome}</b><small>${textoDaPorcao(l)}${l.marca ? ` · ${l.marca}` : ''}${SELO_DA_ORIGEM[l.origem] ? ` · ${SELO_DA_ORIGEM[l.origem]}` : ''}</small></span>
              <span class="valor">${num(l.kcal)}</span>
            </button>`,
          )}
        </div>
        <p class="macros-da-refeicao fraco numero">P ${gramas(g.totais.p)} g · G ${gramas(g.totais.g)} g · C ${gramas(g.totais.c)} g</p>`
      : ''}
    <footer>
      <button class="botao texto" data-acao="adicionar-em" data-refeicao="${g.id}">${icone('mais', 20)}Adicionar alimento</button>
      <button class="redondo" data-acao="menu-refeicao" data-refeicao="${g.id}" aria-label="Mais opções de ${g.nome}">${icone('menu', 22)}</button>
    </footer>
  </section>`;
}

function exercicio(e) {
  const r = e.resumo;
  const treinos = e.doc.treinos ?? [];
  return html`<section class="cartao refeicao">
    <header><h2>Exercício</h2><span class="numero"><b>${num(r.exercicio)}</b> <span class="suave">kcal</span></span></header>
    <div class="lista">
      ${treinos.map(linhaDoTreino)}
      <button class="linha" data-acao="movimento">
        <span class="bolha">${icone('passos', 20)}</span>
        <span class="miolo"><b>${num(r.passos.n)} passos</b><small>${[r.andares ? `${num(r.andares)} andares` : null, r.gasto?.passosDescontados > 0 ? `${num(r.gasto.passosDescontados)} passos já contam no treino` : null].filter(Boolean).join(' · ') || 'toque pra informar passos e andares'}</small></span>
        <span class="valor">${r.gasto ? num(r.gasto.passos + r.gasto.andares) : '–'} <small>kcal</small></span>
      </button>
    </div>
    <footer><button class="botao texto" data-acao="marcar-treino">${icone('mais', 20)}Marcar treino</button></footer>
  </section>`;
}

function agua(e, perfil) {
  const copo = copoDe(perfil);
  const { ml, meta } = e.resumo.agua;
  return html`<section class="cartao refeicao">
    <header><h2>Água</h2><span class="numero"><b>${litros(ml)}</b>${meta != null ? html` <span class="suave">de ${litros(meta)}</span>` : ''}</span></header>
    <footer>
      <button class="botao texto" data-acao="agua-mais">${icone('agua', 20)}+ ${num(copo)} ml</button>
      <button class="redondo" data-acao="agua-menos" aria-label="Tirar ${num(copo)} ml" ${ml > 0 ? '' : 'disabled'}>${icone('desfazer', 20)}</button>
    </footer>
  </section>`;
}

function totais(r) {
  const linhas = [
    ['Calorias', 'kcal', r.consumido.kcal, r.metas.kcal != null ? r.disponivel : null, 0],
    ['Proteína', 'g', r.consumido.p, r.metas.p, 1],
    ['Gordura', 'g', r.consumido.g, r.metas.g, 1],
    ['Carboidrato', 'g', r.consumido.c, r.metas.c, 1],
    ['Fibra', 'g', r.consumido.f, null, 1],
  ];
  const f = (v, casas) => (v == null ? '–' : casas ? gramas(v) : num(v));
  return html`<section class="cartao">
    <header><h2>Totais do dia</h2></header>
    <table class="totais numero">
      <thead><tr><th></th><th>Total</th><th>Meta</th><th>Resta</th></tr></thead>
      <tbody>
        ${linhas.map(([nome, un, total, meta, casas]) => html`<tr><th>${nome} <span class="fraco">${un}</span></th><td><b>${f(total, casas)}</b></td><td>${f(meta, casas)}</td><td>${meta == null ? '–' : f(meta - total, casas)}</td></tr>`)}
      </tbody>
    </table>
  </section>`;
}

function modelo({ estado: e, perfil, falha }) {
  if (!e) {
    return falha
      ? html`<section class="cartao vazio"><b>Não carregou</b>${falha.message}<div class="folha-acoes"><button class="botao" data-acao="tentar">Tentar de novo</button></div></section>`
      : html`<div class="cartao"><div class="esqueleto" style="height:70px"></div></div><div class="cartao"><div class="esqueleto" style="height:160px"></div></div>`;
  }
  const grupos = porRefeicao(e.doc.lancamentos, refeicoesDe(perfil));
  return html`${equacao(e.resumo)}${grupos.map(refeicao)}${exercicio(e)}${agua(e, perfil)}${totais(e.resumo)}
    <button class="botao suave largo" data-acao="fechar-dia">${e.doc.fechado ? 'Ver o fechamento do dia' : 'Fechar o dia'}</button>`;
}

// ---------- ações ----------

function abrirItem(id) {
  const l = loja.estado?.doc.lancamentos.find((x) => x.id === id);
  if (!l) return;
  abrirAlimento({
    modelo: modeloDeLancamento(l),
    refeicao: l.refeicao,
    rotulo: 'Salvar',
    aoConfirmar: async ({ qtd, medida, refeicao: r }) => {
      const mudanca = medida ? { qtd, gramas: Math.round(qtd * medida.g * 10) / 10, unidade: medida.nome, gramasPorUnidade: medida.g !== 1 ? medida.g : null } : { qtd };
      await mudarDia('PATCH', `/lancamentos/${id}`, { ...mudanca, refeicao: r });
    },
    aoApagar: async () => {
      await mudarDia('DELETE', `/lancamentos/${id}`);
      avisar(`${l.nome} apagado`, {
        acao: {
          rotulo: 'Desfazer',
          fn: () => {
            const { id: _, em: __, ...resto } = l;
            mudarDia('POST', '/lancamentos', resto).catch(avisarErro);
          },
        },
      });
    },
  });
}

function abrirMenuDaRefeicao(idDaRefeicao) {
  const perfil = loja.perfil;
  const r = refeicoesDe(perfil).find((x) => x.id === idDaRefeicao);
  const itens = loja.estado?.doc.lancamentos.filter((l) => l.refeicao === idDaRefeicao) ?? [];
  const ontem = somarDias(loja.dia, -1);
  const folha = abrirFolha({
    titulo: r?.nome ?? 'Refeição',
    conteudo: html`<div class="lista">
      <button class="linha" data-acao="copiar-ontem"><span class="bolha">${icone('copiar', 20)}</span><span class="miolo"><b>Copiar de ontem</b><small>traz o que você lançou nesta refeição no dia anterior</small></span></button>
      ${itens.length
        ? html`<button class="linha" data-acao="salvar-refeicao"><span class="bolha">${icone('estrela', 20)}</span><span class="miolo"><b>Salvar refeição</b><small>pra lançar estes ${itens.length} itens de novo com um toque</small></span></button>
            <button class="linha" data-acao="limpar"><span class="bolha">${icone('lixo', 20)}</span><span class="miolo"><b>Apagar tudo desta refeição</b><small>${itens.length} ${itens.length === 1 ? 'item' : 'itens'}</small></span></button>`
        : ''}
    </div>`,
    acoes: {
      'copiar-ontem': (botao) =>
        comBotao(botao, async () => {
          await mudarDia('POST', '/copiar', { de: ontem, refeicao: idDaRefeicao });
          folha.fechar();
          avisar('Copiado de ontem');
        }),
      'salvar-refeicao': (botao) =>
        comBotao(botao, async () => {
          await api('POST', '/refeicoes', { nome: `${r.nome} de ${loja.dia.slice(8, 10)}/${loja.dia.slice(5, 7)}`, itens });
          (await import('./adicionar.js')).esquecerBiblioteca();
          folha.fechar();
          avisar('Refeição salva. Ela aparece em Adicionar → Refeições.');
        }),
      limpar: (botao) =>
        comBotao(botao, async () => {
          for (const l of itens) await mudarDia('DELETE', `/lancamentos/${l.id}`);
          folha.fechar();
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
    item: (el) => abrirItem(el.dataset.id),
    'menu-refeicao': (el) => abrirMenuDaRefeicao(el.dataset.refeicao),
    'adicionar-em': carregarE(() => import('./adicionar.js'), 'abrirAdicionar'),
    'marcar-treino': carregarE(() => import('./treino.js'), 'abrirTreino'),
    'fechar-dia': carregarE(() => import('./fechamento.js'), 'abrirFechamento'),
    treino: (el) => abrirOpcoesDoTreino(el.dataset.id),
    movimento: () => abrirMovimento(),
    'agua-mais': () => somarAgua(copoDe(loja.perfil)),
    'agua-menos': () => somarAgua(-copoDe(loja.perfil)),
    tentar: () => recarregar(),
  });
  return {
    atualizar: (l) => pintar(raiz, modelo(l)),
    desmontar: soltar,
  };
}

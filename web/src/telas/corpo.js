// Corpo: o boneco 3D com os músculos trabalhados acesos, o percentual de
// gordura (com a origem do número), o peso e as medidas ao longo do tempo.
import { composicao } from '../../../nucleo/composicao.js';
import { idadeEm } from '../../../nucleo/datas.js';
import { GRUPOS, nomeDoGrupo } from '../../../nucleo/treino.js';
import { api } from '../api.js';
import { avisar, avisarErro, comBotao } from '../avisos.js';
import { $, delegar, diaCurto, diaPorExtenso, html, lerNumero, num, pintar } from '../dom.js';
import { esquecerDias, loja } from '../estado.js';
import { abrirFolha } from '../folha.js';
import { barra, graficoDeLinha } from '../graficos.js';
import { icone } from '../icones.js';

const METODO = {
  medido: ['medido', 'número que você registrou (bioimpedância, adipômetro ou exame)'],
  fita: ['pela fita', 'calculado da cintura e do pescoço, pela fórmula da Marinha dos EUA'],
  estimado: ['estimado', 'estimativa pelo peso, altura e idade; registre a cintura e o pescoço pra um número melhor'],
};

const assinatura = (l) => `${l.dia}|${(l.estado?.doc.treinos ?? []).map((t) => `${t.id}:${t.kcal}`).join(',')}|${l.estado?.corpo?.pesoKg ?? ''}|${l.estado?.corpo?.bf ?? ''}`;

export function montar(raiz) {
  pintar(
    raiz,
    html`<section class="cartao corpo3d">
        <header>
          <h2>Músculos trabalhados</h2>
          <div class="pilulas" role="group" aria-label="Período">
            <button class="pilula" data-acao="periodo" data-v="dia1" aria-pressed="true">No dia</button>
            <button class="pilula" data-acao="periodo" data-v="semana" aria-pressed="false">7 dias</button>
          </div>
        </header>
        <div class="palco" id="palco"><div class="esqueleto palco-espera"></div></div>
        <div class="palco-pe">
          <div class="pilulas" role="group" aria-label="Vista">
            <button class="pilula" data-acao="vista" data-v="frente" aria-pressed="true">Frente</button>
            <button class="pilula" data-acao="vista" data-v="costas" aria-pressed="false">Costas</button>
          </div>
          <div class="legenda" aria-hidden="true"><span>pouco</span><i id="rampa"></i><span>muito</span></div>
        </div>
        <p class="toque suave" id="toque" aria-live="polite"></p>
        <div id="grupos"></div>
      </section>
      <section class="cartao" id="cartao-bf"></section>
      <section class="cartao"><header><h2>Peso</h2><span class="suave" id="peso-resumo"></span></header><div id="g-peso"></div></section>
      <section class="cartao"><header><h2>Gordura corporal</h2><span class="suave" id="bf-resumo"></span></header><div id="g-bf"></div></section>
      <section class="cartao" id="cartao-medidas"></section>`,
  );

  const s = { periodo: 'dia1', vista: 'frente', dados: null, grupo: null, assinatura: null, vivo: true };
  let boneco = null; // instância do 3D
  let semBoneco = false;
  let modulo3d = null;
  let vez = 0;

  const ativacoesDe = () => s.dados?.[s.periodo]?.ativacoes ?? {};

  function pintarGrupos() {
    const volume = s.dados?.[s.periodo]?.volume ?? {};
    const lista = GRUPOS.map((g) => ({ ...g, series: volume[g.id] ?? 0 })).filter((g) => g.series > 0).sort((a, b) => b.series - a.series);
    const maior = lista[0]?.series || 1;
    const treinos = (s.dados?.treinos ?? []).filter((t) => s.periodo === 'semana' || t.dia === s.dados.dia);
    pintar(
      $('#grupos', raiz),
      lista.length
        ? html`<div class="grupos">
              ${lista.map(
                (g) => html`<button class="grupo ${s.grupo === g.id ? 'ativo' : ''}" data-acao="grupo" data-id="${g.id}">
                  <span>${g.nome}</span>
                  ${barra({ fracao: g.series / maior, cor: 'var(--ativacao)', rotulo: `${g.nome}: ${num(g.series, 1)} séries` })}
                  <b class="numero">${num(g.series, g.series % 1 ? 1 : 0)}</b>
                </button>`,
              )}
            </div>
            <p class="fraco nota-p">Séries por músculo: o alvo principal do exercício conta 1 série, os que ajudam contam meia.${treinos.length ? ` De ${treinos.map((t) => t.nome).join(', ')}.` : ''}</p>`
        : html`<p class="vazio"><b>${s.periodo === 'dia1' ? 'Nenhum treino neste dia' : 'Nenhum treino nos últimos 7 dias'}</b>Marque o treino na aba Hoje pra ver os músculos acenderem.</p>`,
    );
  }

  function pintarToque() {
    const el = $('#toque', raiz);
    if (!s.grupo) {
      el.textContent = boneco ? 'Arraste pra girar. Toque num músculo pra ver o quanto ele trabalhou.' : '';
      return;
    }
    const series = s.dados?.[s.periodo]?.volume?.[s.grupo] ?? 0;
    el.textContent = `${nomeDoGrupo(s.grupo)}: ${series > 0 ? `${num(series, series % 1 ? 1 : 0)} séries ${s.periodo === 'dia1' ? 'neste dia' : 'em 7 dias'}` : 'não trabalhou neste período'}`;
  }

  function escolherGrupo(id) {
    s.grupo = s.grupo === id ? null : id;
    boneco?.destacar(s.grupo);
    pintarToque();
    for (const b of raiz.querySelectorAll('.grupo')) b.classList.toggle('ativo', b.dataset.id === s.grupo);
  }

  async function garantirBoneco() {
    const c = s.dados?.corpo;
    const palco = $('#palco', raiz);
    if (!c) {
      boneco?.destruir();
      boneco = null;
      pintar(palco, html`<p class="vazio"><b>Falta o seu peso</b>Registre peso e altura pra desenhar o corpo.</p>`);
      return;
    }
    const pessoa = { sexo: c.sexo, alturaCm: c.alturaCm, pesoKg: c.pesoKg, bf: c.bf ?? 0.2 };
    if (boneco) {
      boneco.atualizarCorpo(pessoa);
      boneco.definirAtivacoes(ativacoesDe());
      return;
    }
    if (semBoneco) return;
    try {
      modulo3d ??= await import('../../corpo3d/index.js');
      if (!s.vivo) return;
      if (!modulo3d.suportaWebGL()) throw new Error('sem webgl');
      $('#rampa', raiz).style.background = `linear-gradient(90deg, ${[0.05, 0.25, 0.5, 0.75, 1].map((v) => modulo3d.corDaAtivacao(v)).join(', ')})`;
      const criado = await modulo3d.criarCorpo3D(palco, { ...pessoa, ativacoes: ativacoesDe(), interativo: true, girarSozinho: false });
      if (!s.vivo) return criado.destruir();
      palco.querySelector('.palco-espera')?.remove();
      boneco = criado;
      boneco.aoTocar(({ grupo }) => {
        if (grupo) escolherGrupo(grupo);
        else if (s.grupo) escolherGrupo(s.grupo);
      });
      if (s.vista === 'costas') boneco.mostrar('costas');
      pintarToque();
    } catch {
      semBoneco = true;
      pintar(palco, html`<p class="vazio"><b>Sem 3D neste aparelho</b>O navegador não conseguiu desenhar o corpo. A lista abaixo mostra os mesmos números.</p>`);
      raiz.querySelector('.palco-pe').hidden = true;
    }
  }

  function pintarBf() {
    const c = s.dados?.corpo;
    const alvo = $('#cartao-bf', raiz);
    if (!c) {
      return pintar(alvo, html`<div class="vazio"><b>Seu percentual de gordura</b>Registre o peso de hoje pra o app calcular.<div class="folha-acoes"><button class="botao" data-acao="medir">Registrar peso</button></div></div>`);
    }
    const [selo, explica] = METODO[c.metodo] ?? ['sem número', 'falta a data de nascimento no perfil'];
    return pintar(
      alvo,
      html`<header><h2>Gordura corporal</h2><span class="selo-p">${selo}</span></header>
        <p class="heroi"><b class="numero">${c.bf != null ? num(c.bf * 100, 1) : '–'}</b><span class="suave">%${c.faixa ? ` · faixa “${c.faixa}”` : ''}</span></p>
        <p class="fraco nota-p" style="margin-top:0">${explica}${c.projetado ? `; ajustado pro peso de hoje a partir da medida de ${diaCurto(c.medidoEm)}` : ''}.</p>
        <dl class="quadro numero">
          <div><dt>Peso</dt><dd>${num(c.pesoKg, 1)} <small>kg</small></dd></div>
          <div><dt>Massa magra</dt><dd>${c.massaMagra != null ? num(c.massaMagra, 1) : '–'} <small>kg</small></dd></div>
          <div><dt>Gordura</dt><dd>${c.massaGorda != null ? num(c.massaGorda, 1) : '–'} <small>kg</small></dd></div>
          <div><dt>IMC</dt><dd>${num(c.imc, 1)}</dd></div>
        </dl>
        <button class="botao largo" data-acao="medir">${icone('balanca', 20)}Registrar peso e medidas</button>`,
    );
  }

  function pintarHistorico() {
    const medidas = s.dados?.medidas ?? [];
    const perfil = loja.perfil;
    const pesos = medidas.filter((m) => m.pesoKg > 0).map((m) => ({ rotulo: diaCurto(m.dia), valor: m.pesoKg }));
    graficoDeLinha($('#g-peso', raiz), { pontos: pesos, formato: (v) => `${num(v, 1)} kg`, cor: 'var(--agua)', titulo: 'Peso' });
    const primeiro = pesos[0]?.valor;
    const ultimo = pesos.at(-1)?.valor;
    $('#peso-resumo', raiz).textContent = pesos.length >= 2 ? `${ultimo - primeiro > 0 ? '+' : '−'}${num(Math.abs(ultimo - primeiro), 1)} kg desde ${pesos[0].rotulo}` : '';

    const bfs = medidas
      .map((m) => {
        const c = composicao({ perfil, medidas, dia: m.dia, idade: perfil?.nascimento ? idadeEm(perfil.nascimento, m.dia) : null });
        return c?.bf != null ? { rotulo: diaCurto(m.dia), valor: Math.round(c.bf * 1000) / 10 } : null;
      })
      .filter(Boolean);
    graficoDeLinha($('#g-bf', raiz), { pontos: bfs, formato: (v) => `${num(v, 1)}%`, cor: 'var(--gasto)', titulo: 'Gordura corporal' });
    const d = bfs.length >= 2 ? bfs.at(-1).valor - bfs[0].valor : null;
    $('#bf-resumo', raiz).textContent = d != null ? `${d > 0 ? '+' : '−'}${num(Math.abs(d), 1)} p.p. desde ${bfs[0].rotulo}` : '';

    const recentes = medidas.slice().reverse().slice(0, 12);
    pintar(
      $('#cartao-medidas', raiz),
      html`<header><h2>Medidas registradas</h2></header>
        ${recentes.length
          ? html`<div class="lista">
              ${recentes.map(
                (m) => html`<button class="linha" data-acao="editar-medida" data-dia="${m.dia}">
                  <span class="miolo"><b>${diaPorExtenso(m.dia)}</b><small>${[m.bf ? `BF ${num(m.bf * 100, 1)}%` : null, m.cinturaCm ? `cintura ${num(m.cinturaCm, 1)} cm` : null, m.pescocoCm ? `pescoço ${num(m.pescocoCm, 1)} cm` : null, m.quadrilCm ? `quadril ${num(m.quadrilCm, 1)} cm` : null, m.origem === 'hevy' ? 'do Hevy' : null].filter(Boolean).join(' · ') || 'só o peso'}</small></span>
                  <span class="valor">${m.pesoKg ? html`${num(m.pesoKg, 1)} <small>kg</small>` : ''}</span>
                </button>`,
              )}
            </div>`
          : html`<p class="suave">Nenhuma medida ainda.</p>`}`,
    );
  }

  async function carregar() {
    const minhaVez = ++vez;
    try {
      const dados = await api('GET', `/corpo?dia=${loja.dia}`);
      if (minhaVez !== vez || !s.vivo) return;
      s.dados = dados;
    } catch (erro) {
      if (minhaVez === vez && s.vivo && !s.dados) pintar($('#cartao-bf', raiz), html`<div class="vazio"><b>Não carregou</b>${erro.message}<div class="folha-acoes"><button class="botao" data-acao="tentar">Tentar de novo</button></div></div>`);
      return;
    }
    pintarGrupos();
    pintarBf();
    pintarHistorico();
    pintarToque();
    await garantirBoneco();
  }

  function abrirMedida(dia = loja.dia) {
    const m = s.dados?.medidas.find((x) => x.dia === dia) ?? {};
    const v = (n, f = 1) => (n == null ? '' : String(Math.round(n * f * 10) / 10).replace('.', ','));
    const mulher = loja.perfil?.sexo === 'f';
    const folha = abrirFolha({
      titulo: dia === loja.hoje ? 'Medidas de hoje' : `Medidas de ${diaCurto(dia)}`,
      conteudo: html`<form id="f-medida">
          <label class="campo"><span>Peso</span><span class="com-unidade"><input name="pesoKg" inputmode="decimal" autocomplete="off" value="${v(m.pesoKg)}"><i>kg</i></span></label>
          <label class="campo" style="margin-top:12px"><span>Percentual de gordura medido (bioimpedância, adipômetro, exame)</span><span class="com-unidade"><input name="bf" inputmode="decimal" autocomplete="off" value="${v(m.bf, 100)}" placeholder="opcional"><i>%</i></span></label>
          <p class="rotulo" style="margin-top:18px">Fita métrica (o app calcula o BF por ela)</p>
          <div class="${mulher ? 'campos-3' : 'campos-2'}" style="margin-top:8px">
            <label class="campo"><span>Cintura, no umbigo</span><span class="com-unidade"><input name="cinturaCm" inputmode="decimal" autocomplete="off" value="${v(m.cinturaCm)}"><i>cm</i></span></label>
            <label class="campo"><span>Pescoço</span><span class="com-unidade"><input name="pescocoCm" inputmode="decimal" autocomplete="off" value="${v(m.pescocoCm)}"><i>cm</i></span></label>
            ${mulher ? html`<label class="campo"><span>Quadril</span><span class="com-unidade"><input name="quadrilCm" inputmode="decimal" autocomplete="off" value="${v(m.quadrilCm)}"><i>cm</i></span></label>` : ''}
          </div>
          <div class="folha-acoes">
            <button class="botao largo" data-acao="salvar">Salvar</button>
            ${Object.keys(m).length ? html`<button class="botao perigo largo" data-acao="apagar">Apagar as medidas deste dia</button>` : ''}
          </div>
        </form>`,
      acoes: {
        salvar: (botao, evento) => {
          evento.preventDefault();
          return comBotao(botao, async () => {
            const f = $('#f-medida', folha.corpo);
            const corpo = {};
            for (const campo of ['pesoKg', 'bf', 'cinturaCm', 'pescocoCm', 'quadrilCm']) {
              if (!f[campo]) continue;
              const n = lerNumero(f[campo].value);
              // campo apagado some da medida; campo que nunca teve valor nem vai
              if (n != null) corpo[campo] = n;
              else if (m[campo] != null) corpo[campo] = null;
            }
            if (!Object.keys(corpo).length) throw new Error('Preencha pelo menos o peso.');
            await api('PUT', `/medidas/${dia}`, corpo);
            folha.fechar();
            avisar('Medidas salvas');
            await esquecerDias();
            carregar();
          });
        },
        apagar: (botao, evento) => {
          evento.preventDefault();
          return comBotao(botao, async () => {
            await api('DELETE', `/medidas/${dia}`);
            folha.fechar();
            await esquecerDias();
            carregar();
          });
        },
      },
    });
  }

  const soltar = delegar(raiz, {
    periodo: (el) => {
      s.periodo = el.dataset.v;
      for (const b of raiz.querySelectorAll('[data-acao="periodo"]')) b.setAttribute('aria-pressed', String(b === el));
      boneco?.definirAtivacoes(ativacoesDe());
      pintarGrupos();
      pintarToque();
    },
    vista: (el) => {
      s.vista = el.dataset.v;
      for (const b of raiz.querySelectorAll('[data-acao="vista"]')) b.setAttribute('aria-pressed', String(b === el));
      boneco?.mostrar(s.vista);
    },
    grupo: (el) => escolherGrupo(el.dataset.id),
    medir: () => abrirMedida(),
    'editar-medida': (el) => abrirMedida(el.dataset.dia),
    tentar: () => carregar().catch(avisarErro),
  });

  return {
    atualizar(l) {
      // enquanto o dia carrega não há o que buscar (evita duas idas ao servidor)
      if (!l.estado && !l.falha) return;
      const a = assinatura(l);
      if (a === s.assinatura) return;
      s.assinatura = a;
      carregar();
    },
    desmontar() {
      s.vivo = false;
      soltar();
      boneco?.destruir();
      boneco = null;
    },
  };
}

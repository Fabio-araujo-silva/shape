// Adicionar comida: busca na tabela (TACO), nos seus alimentos e nos produtos
// de mercado; recentes e frequentes; refeições salvas; e os atalhos de foto,
// voz, código de barras e calorias rápidas.
import taco from '../../../dados/taco.json';
import { buscar, montarBase, semAcento } from '../../../nucleo/alimentos.js';
import { horaNoFuso } from '../../../nucleo/datas.js';
import { refeicaoDaHora, refeicoesDe } from '../../../nucleo/metas.js';
import { api } from '../api.js';
import { avisar, avisarErro, comBotao } from '../avisos.js';
import { $, gramas, html, lerNumero, num, pintar } from '../dom.js';
import { fuso, loja, mudarDia } from '../estado.js';
import { temDitado } from '../fala.js';
import { abrirFolha, confirmar } from '../folha.js';
import { icone } from '../icones.js';
import { abrirAlimento, lancamentoDe, modeloDeAlimento, modeloDeLancamento, porcaoPadrao, textoDaPorcao } from './alimento.js';

let base = null;
const aBase = () => (base ??= montarBase(taco));

let biblioteca = null; // { recentes, frequentes, meus, refeicoes }
let versao = 0; // sobe a cada lançamento ou cadastro
let lida = -1; // a versão que a lista guardada reflete
let lendo = null;
const abertas = new Set(); // folhas de adicionar na tela, pra recarregar quando algo mudar

/** Algo foi lançado ou cadastrado: a lista guardada ficou velha. Quem está aberto recarrega (sem piscar). */
export const esquecerBiblioteca = () => {
  versao++;
  for (const recarregar of abertas) recarregar();
};

/** Lê a biblioteca até ela refletir a última mudança (uma leitura por vez). */
function lerBiblioteca() {
  lendo ??= (async () => {
    while (lida !== versao) {
      const alvo = versao;
      biblioteca = await api('GET', '/biblioteca');
      lida = alvo;
    }
  })().finally(() => {
    lendo = null;
  });
  return lendo;
}

/** A refeição da hora (pra quem toca no "+" sem escolher). */
export function refeicaoDeAgora() {
  const lista = refeicoesDe(loja.perfil);
  const pela = refeicaoDaHora(horaNoFuso(new Date(), fuso()));
  return lista.some((r) => r.id === pela) ? pela : lista[0].id;
}

const nomeDaRefeicao = (id) => refeicoesDe(loja.perfil).find((r) => r.id === id)?.nome ?? 'refeição';

/** Lança no dia aberto e avisa. `itens` = lançamentos prontos. */
export async function lancar(itens, refeicao) {
  const lista = Array.isArray(itens) ? itens : [itens];
  await mudarDia('POST', '/lancamentos', { itens: lista.map((l) => ({ ...l, refeicao })) });
  esquecerBiblioteca();
  navigator.vibrate?.(10);
  avisar(lista.length === 1 ? `${lista[0].nome} → ${nomeDaRefeicao(refeicao)}` : `${lista.length} itens → ${nomeDaRefeicao(refeicao)}`);
}

function resumoDoModelo(m) {
  const p = porcaoPadrao(m);
  const l = lancamentoDe(m, { ...p, refeicao: 'x' });
  const kcal = l.kcal ?? Math.round((m.por100.k * l.gramas) / 100);
  return `${textoDaPorcao(l)} · ${num(kcal)} kcal${m.marca ? ` · ${m.marca}` : ''}`;
}

function linhaDeItem(m, i) {
  return html`<div class="linha">
    <button class="miolo" data-acao="abrir" data-i="${i}"><b>${m.n}</b><small>${resumoDoModelo(m)}</small></button>
    <button class="redondo mais-p" data-acao="rapido" data-i="${i}" aria-label="Adicionar ${m.n}">${icone('mais', 22)}</button>
  </div>`;
}

const ABAS = [
  ['recentes', 'Recentes'],
  ['frequentes', 'Frequentes'],
  ['meus', 'Meus'],
  ['refeicoes', 'Refeições'],
];

export function abrirAdicionar({ refeicao = null } = {}) {
  const s = { refeicao: refeicao || refeicaoDeAgora(), termo: '', aba: 'recentes', produtos: null, buscando: false };
  let visiveis = []; // os modelos da lista na tela, na ordem
  const recursos = loja.eu?.recursos ?? {};

  const folha = abrirFolha({
    titulo: 'Adicionar',
    cheia: true,
    classe: 'adicionar',
    aoFechar: () => abertas.delete(carregarBiblioteca),
    conteudo: html`<div class="pilulas rolagem" id="add-refeicoes"></div>
      <label class="busca">${icone('busca', 20)}<input id="add-busca" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Buscar alimento" aria-label="Buscar alimento"></label>
      <div class="atalhos">
        ${recursos.foto ? html`<button class="atalho" data-acao="foto">${icone('camera', 24)}<span>Foto</span></button>` : ''}
        ${recursos.voz || (recursos.texto && temDitado()) ? html`<button class="atalho" data-acao="voz">${icone('microfone', 24)}<span>Voz</span></button>` : ''}
        ${recursos.texto ? html`<button class="atalho" data-acao="texto">${icone('editar', 24)}<span>Descrever</span></button>` : ''}
        <button class="atalho" data-acao="codigo">${icone('codigo', 24)}<span>Código</span></button>
        <button class="atalho" data-acao="calorias">${icone('raio', 24)}<span>Rápido</span></button>
      </div>
      <div id="add-lista"></div>`,
    acoes: {
      refeicao: (el) => {
        s.refeicao = el.dataset.id;
        pintarRefeicoes();
      },
      aba: (el) => {
        s.aba = el.dataset.id;
        pintarLista();
      },
      abrir: (el) => {
        const modelo = visiveis[Number(el.dataset.i)];
        if (modelo) abrirAlimento({ modelo, refeicao: s.refeicao, aoConfirmar: ({ lancamento, refeicao: r }) => lancar(lancamento, r) });
      },
      rapido: (el) =>
        comBotao(el, async () => {
          const modelo = visiveis[Number(el.dataset.i)];
          if (modelo) await lancar(lancamentoDe(modelo, { ...porcaoPadrao(modelo), refeicao: s.refeicao }), s.refeicao);
        }),
      mercado: (el) => comBotao(el, buscarNoMercado),
      'lancar-refeicao': (el) =>
        comBotao(el, async () => {
          const r = biblioteca?.refeicoes.find((x) => x.id === el.dataset.id);
          if (r) await lancar(r.itens, s.refeicao);
        }),
      'apagar-refeicao': async (el) => {
        if (!(await confirmar({ titulo: 'Apagar a refeição salva?', texto: 'Ela some da lista; o que já foi lançado nos dias continua.', sim: 'Apagar', perigo: true }))) return;
        await api('DELETE', `/refeicoes/${el.dataset.id}`).catch(avisarErro);
        esquecerBiblioteca();
      },
      'novo-alimento': () => abrirNovoAlimento({ nome: s.termo, aoSalvar: aoCriarAlimento }),
      'editar-meu': (el) => {
        const a = biblioteca?.meus.find((x) => x.ref === el.dataset.ref);
        if (a) abrirNovoAlimento({ alimento: a, aoSalvar: aoCriarAlimento });
      },
      calorias: () => abrirCaloriasRapidas({ refeicao: s.refeicao }),
      codigo: async () => (await import('./codigo.js')).abrirCodigo({ refeicao: s.refeicao, aoCadastrar: (dados) => abrirNovoAlimento({ ...dados, aoSalvar: aoCriarAlimento }) }),
      foto: async () => (await import('./ia.js')).abrirFoto({ refeicao: s.refeicao }),
      voz: async () => (await import('./ia.js')).abrirVoz({ refeicao: s.refeicao }),
      texto: async () => (await import('./ia.js')).abrirTexto({ refeicao: s.refeicao }),
    },
  });

  const lista = $('#add-lista', folha.corpo);
  const campo = $('#add-busca', folha.corpo);

  function pintarRefeicoes() {
    const fila = $('#add-refeicoes', folha.corpo);
    pintar(fila, html`${refeicoesDe(loja.perfil).map((r) => html`<button class="pilula" data-acao="refeicao" data-id="${r.id}" aria-pressed="${r.id === s.refeicao}">${r.nome}</button>`)}`);
    folha.titulo(`Adicionar em ${nomeDaRefeicao(s.refeicao)}`);
    // a fileira rola de lado: a refeição escolhida (jantar, ceia) não pode ficar cortada na borda
    const ativa = $('[aria-pressed="true"]', fila);
    if (ativa) fila.scrollLeft += ativa.getBoundingClientRect().left - fila.getBoundingClientRect().left - (fila.clientWidth - ativa.offsetWidth) / 2;
  }

  function pintarLista() {
    const termo = s.termo.trim();
    if (termo.length >= 2) return pintarBusca(termo);
    visiveis = [];
    const abas = html`<div class="abas-add" role="tablist">${ABAS.map(([id, nome]) => html`<button role="tab" aria-selected="${s.aba === id}" data-acao="aba" data-id="${id}">${nome}</button>`)}</div>`;
    if (!biblioteca) return pintar(lista, html`${abas}<div class="esqueleto" style="height:180px;margin-top:14px"></div>`);
    let miolo;
    if (s.aba === 'refeicoes') {
      miolo = biblioteca.refeicoes.length
        ? html`<div class="lista">${biblioteca.refeicoes.map(
            (r) => html`<div class="linha">
              <button class="miolo" data-acao="lancar-refeicao" data-id="${r.id}"><b>${r.nome}</b><small>${r.itens.length} itens · ${num(r.itens.reduce((t, i) => t + i.kcal, 0))} kcal · toque pra lançar</small></button>
              <button class="redondo" data-acao="apagar-refeicao" data-id="${r.id}" aria-label="Apagar ${r.nome}">${icone('lixo', 20)}</button>
            </div>`,
          )}</div>`
        : html`<p class="vazio"><b>Nenhuma refeição salva</b>No diário, abra o menu de uma refeição e toque em “Salvar refeição” pra lançar tudo de novo com um toque.</p>`;
    } else if (s.aba === 'meus') {
      visiveis = biblioteca.meus.map(modeloDeAlimento);
      miolo = html`<button class="botao suave largo" data-acao="novo-alimento">${icone('mais', 20)}Cadastrar alimento</button>
        ${visiveis.length
          ? html`<div class="lista">${visiveis.map(
              (m, i) => html`<div class="linha">
                <button class="miolo" data-acao="abrir" data-i="${i}"><b>${m.n}</b><small>${resumoDoModelo(m)}</small></button>
                <button class="redondo" data-acao="editar-meu" data-ref="${m.ref}" aria-label="Editar ${m.n}">${icone('editar', 20)}</button>
                <button class="redondo mais-p" data-acao="rapido" data-i="${i}" aria-label="Adicionar ${m.n}">${icone('mais', 22)}</button>
              </div>`,
            )}</div>`
          : html`<p class="vazio"><b>Seus alimentos</b>Cadastre o que você come sempre e não está na tabela, com os números do rótulo.</p>`}`;
    } else {
      visiveis = biblioteca[s.aba].map(modeloDeLancamento);
      miolo = visiveis.length
        ? html`<div class="lista">${visiveis.map(linhaDeItem)}</div>`
        : html`<p class="vazio"><b>${s.aba === 'recentes' ? 'Nada por aqui ainda' : 'Ainda sem frequentes'}</b>${s.aba === 'recentes' ? 'O que você lançar aparece aqui pra repetir com um toque.' : 'O que você lança mais de uma vez aparece aqui.'}</p>`;
    }
    return pintar(lista, html`${abas}${miolo}`);
  }

  function pintarBusca(termo) {
    const t = semAcento(termo);
    const meus = (biblioteca?.meus ?? []).filter((a) => semAcento(`${a.n} ${a.marca ?? ''}`).includes(t)).map(modeloDeAlimento);
    const daTabela = buscar(aBase(), termo, 30).map(modeloDeAlimento);
    const doMercado = (s.produtos?.termo === termo ? s.produtos.lista : []).map(modeloDeAlimento);
    visiveis = [...meus, ...daTabela, ...doMercado];
    const secao = (titulo, itens, inicio) => (itens.length ? html`<p class="rotulo secao">${titulo}</p><div class="lista">${itens.map((m, i) => linhaDeItem(m, inicio + i))}</div>` : '');
    pintar(
      lista,
      html`${secao('Seus alimentos', meus, 0)}${secao('Tabela TACO', daTabela, meus.length)}${secao('Produtos de mercado', doMercado, meus.length + daTabela.length)}
        ${!meus.length && !daTabela.length && !doMercado.length ? html`<p class="vazio"><b>Nada na tabela pra “${termo}”</b>Procure nos produtos de mercado ou cadastre com os números do rótulo.</p>` : ''}
        <div class="folha-acoes">
          ${s.produtos?.termo === termo
            ? doMercado.length
              ? ''
              : html`<p class="suave" style="text-align:center">Nenhum produto de mercado com esse nome.</p>`
            : html`<button class="botao suave largo" data-acao="mercado">${icone('busca', 20)}Buscar “${termo}” em produtos de mercado</button>`}
          <button class="botao contorno largo" data-acao="novo-alimento">${icone('mais', 20)}Cadastrar “${termo}”</button>
        </div>`,
    );
  }

  async function buscarNoMercado() {
    const termo = s.termo.trim();
    const { produtos } = await api('GET', `/produtos?q=${encodeURIComponent(termo)}`);
    s.produtos = { termo, lista: produtos };
    if (s.termo.trim() === termo) pintarLista();
  }

  async function carregarBiblioteca() {
    if (lida !== versao) {
      // enquanto a leitura não volta, a lista antiga continua na tela
      try {
        await lerBiblioteca();
      } catch (erro) {
        biblioteca ??= { recentes: [], frequentes: [], meus: [], refeicoes: [] };
        avisarErro(erro);
      }
    }
    pintarLista();
  }
  abertas.add(carregarBiblioteca);

  function aoCriarAlimento() {
    s.aba = 'meus';
    esquecerBiblioteca();
  }

  let espera = null;
  campo.addEventListener('input', () => {
    s.termo = campo.value;
    clearTimeout(espera);
    espera = setTimeout(pintarLista, 90);
  });
  campo.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') campo.blur();
  });
  if (matchMedia('(pointer: fine)').matches) campo.focus();

  pintarRefeicoes();
  pintarLista();
  carregarBiblioteca();
  return folha;
}

// ---------- calorias rápidas ----------

export function abrirCaloriasRapidas({ refeicao }) {
  const folha = abrirFolha({
    titulo: 'Calorias rápidas',
    conteudo: html`<p class="suave">Quando você só sabe os números (um salgado da cantina, o rótulo de um lanche).</p>
      <form id="f-rapido">
        <label class="campo"><span>O que foi (opcional)</span><input name="nome" autocomplete="off" maxlength="80" placeholder="Lanche"></label>
        <label class="campo" style="margin-top:12px"><span>Calorias</span><span class="com-unidade"><input name="kcal" inputmode="decimal" autocomplete="off" required><i>kcal</i></span></label>
        <div class="campos-3" style="margin-top:12px">
          <label class="campo"><span>Proteína</span><span class="com-unidade"><input name="p" inputmode="decimal" autocomplete="off"><i>g</i></span></label>
          <label class="campo"><span>Gordura</span><span class="com-unidade"><input name="g" inputmode="decimal" autocomplete="off"><i>g</i></span></label>
          <label class="campo"><span>Carbo</span><span class="com-unidade"><input name="c" inputmode="decimal" autocomplete="off"><i>g</i></span></label>
        </div>
        <div class="folha-acoes"><button class="botao largo" data-acao="salvar">Adicionar em ${nomeDaRefeicao(refeicao)}</button></div>
      </form>`,
    acoes: {
      salvar: (botao, evento) => {
        evento.preventDefault();
        return comBotao(botao, async () => {
          const f = $('#f-rapido', folha.corpo);
          const kcal = lerNumero(f.kcal.value);
          if (kcal == null || kcal < 0) throw new Error('Digite as calorias.');
          await lancar({ nome: f.nome.value.trim() || 'Calorias rápidas', origem: 'rapido', qtd: 1, unidade: 'porção', kcal, p: lerNumero(f.p.value) ?? 0, c: lerNumero(f.c.value) ?? 0, g: lerNumero(f.g.value) ?? 0 }, refeicao);
          folha.fechar();
        });
      },
    },
  });
  $('#f-rapido', folha.corpo).kcal.focus();
}

// ---------- cadastrar alimento ----------

export function abrirNovoAlimento({ alimento = null, nome = '', codigo = '', aoSalvar }) {
  const a = alimento;
  const id = a?.ref?.slice(4);
  const porcao = a?.medidas?.[0];
  const v = (n) => (n == null ? '' : String(n).replace('.', ','));
  const folha = abrirFolha({
    titulo: a ? 'Editar alimento' : 'Cadastrar alimento',
    conteudo: html`<p class="suave">Copie do rótulo a tabela por 100 g (ou 100 ml).</p>
      <form id="f-alimento">
        <label class="campo"><span>Nome</span><input name="nome" autocomplete="off" maxlength="120" required value="${a?.n ?? nome}"></label>
        <label class="campo" style="margin-top:12px"><span>Marca (opcional)</span><input name="marca" autocomplete="off" maxlength="80" value="${a?.marca ?? ''}"></label>
        <div class="campos-2" style="margin-top:12px">
          <label class="campo"><span>Calorias em 100 g</span><span class="com-unidade"><input name="k" inputmode="decimal" autocomplete="off" required value="${v(a?.k)}"><i>kcal</i></span></label>
          <label class="campo"><span>Proteína</span><span class="com-unidade"><input name="p" inputmode="decimal" autocomplete="off" value="${v(a?.p)}"><i>g</i></span></label>
          <label class="campo"><span>Gordura</span><span class="com-unidade"><input name="g" inputmode="decimal" autocomplete="off" value="${v(a?.g)}"><i>g</i></span></label>
          <label class="campo"><span>Carboidrato</span><span class="com-unidade"><input name="c" inputmode="decimal" autocomplete="off" value="${v(a?.c)}"><i>g</i></span></label>
        </div>
        <div class="campos-2" style="margin-top:12px">
          <label class="campo"><span>Nome da porção (opcional)</span><input name="porcaoNome" autocomplete="off" maxlength="40" placeholder="unidade, pote, fatia" value="${porcao?.nome ?? ''}"></label>
          <label class="campo"><span>Peso da porção</span><span class="com-unidade"><input name="porcaoG" inputmode="decimal" autocomplete="off" value="${v(porcao?.g)}"><i>g</i></span></label>
        </div>
        <input type="hidden" name="codigo" value="${a?.codigo ?? codigo}">
        <div class="folha-acoes">
          <button class="botao largo" data-acao="salvar">Salvar</button>
          ${a ? html`<button class="botao perigo largo" data-acao="apagar">Apagar alimento</button>` : ''}
        </div>
      </form>`,
    acoes: {
      salvar: (botao, evento) => {
        evento.preventDefault();
        return comBotao(botao, async () => {
          const f = $('#f-alimento', folha.corpo);
          const k = lerNumero(f.k.value);
          if (!f.nome.value.trim() || k == null) throw new Error('Preencha o nome e as calorias.');
          const g = lerNumero(f.porcaoG.value);
          const corpo = {
            nome: f.nome.value,
            marca: f.marca.value,
            k,
            p: lerNumero(f.p.value) ?? 0,
            c: lerNumero(f.c.value) ?? 0,
            g: lerNumero(f.g.value) ?? 0,
            codigo: f.codigo.value,
            medidas: g > 0 ? [{ nome: f.porcaoNome.value.trim() || 'porção', g }] : [],
          };
          const r = await api(a ? 'PUT' : 'POST', a ? `/alimentos/${id}` : '/alimentos', corpo);
          folha.fechar();
          avisar('Alimento salvo');
          aoSalvar?.(r.alimento);
        });
      },
      apagar: (botao, evento) => {
        evento.preventDefault();
        return comBotao(botao, async () => {
          await api('DELETE', `/alimentos/${id}`);
          folha.fechar();
          aoSalvar?.(null);
        });
      },
    },
  });
}


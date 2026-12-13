// IA no diário: a foto do prato, uma frase falada ou um texto viram uma lista
// de alimentos com quantidade. Nada entra no diário sozinho: a lista aparece
// pra conferir, corrigir e só então lançar.
import { nutrientes } from '../../../nucleo/diario.js';
import { refeicoesDe } from '../../../nucleo/metas.js';
import { api } from '../api.js';
import { comBotao } from '../avisos.js';
import { $, gramas, html, num } from '../dom.js';
import { loja } from '../estado.js';
import { ouvir, temDitado } from '../fala.js';
import { abrirFolha } from '../folha.js';
import { icone } from '../icones.js';
import { lancar } from './adicionar.js';
import { abrirAlimento, modeloDeAlimento, textoDaPorcao } from './alimento.js';

const LADO_DA_FOTO = 1568; // maior que isso o modelo reduz de qualquer jeito
const MAX_DE_FALA_S = 60;
const LIMITE_DO_ENVIO = 3_900_000; // letras de base64; a função da nuvem aceita uns 4,5 MB de corpo

// ---------- a lista pra conferir ----------

const lancamentoDoItem = (i) => ({
  nome: i.nome,
  origem: i.origem,
  por100: i.por100,
  gramas: i.gramas,
  qtd: i.qtd,
  unidade: i.unidade,
  ...(i.gramasPorUnidade ? { gramasPorUnidade: i.gramasPorUnidade } : {}),
  ...(i.ref ? { ref: i.ref } : {}),
});

/** O item no formato da folha de alimento, pra trocar quantidade e medida. */
function modeloDoItem(i) {
  // as medidas caseiras saem do nome da tabela ("Arroz, tipo 1, cozido"), não do apelido que a IA deu
  const m = modeloDeAlimento({ n: i.daTabela ?? i.nome, ref: i.ref, ...i.por100, liquido: i.unidade === 'ml' ? true : undefined });
  if (i.gramasPorUnidade && !m.medidas.some((x) => x.nome === i.unidade)) m.medidas.unshift({ nome: i.unidade, g: i.gramasPorUnidade });
  return { ...m, n: i.nome, origem: i.origem, base: lancamentoDoItem(i) };
}

const porcaoDoItem = (i) => (i.conferido ? textoDaPorcao(i) : `${i.medida ? `${i.medida} · ` : ''}${num(i.gramas)} ${i.unidade}`);

/**
 * Mostra o que a IA achou, na mesma folha.
 *   dados = { itens, observacao, transcricao?, uso? }
 *   refazer(correcao) → Promise<dados>   roda de novo com uma frase de correção
 */
function mostrarRevisao(folha, { dados, refeicao, foto = null, refazer, aoTentarDeNovo }) {
  const refeicoes = refeicoesDe(loja.perfil);
  const s = {
    itens: dados.itens.map((i) => ({ ...i, marcado: true })),
    refeicao: refeicoes.some((r) => r.id === refeicao) ? refeicao : refeicoes[0].id,
  };
  folha.titulo('Confira antes de lançar');

  const marcados = () => s.itens.filter((i) => i.marcado);
  const soma = () => marcados().reduce((t, i) => {
    const n = nutrientes(i.por100, i.gramas);
    return { kcal: t.kcal + n.kcal, p: t.p + n.p, c: t.c + n.c, g: t.g + n.g };
  }, { kcal: 0, p: 0, c: 0, g: 0 });

  function pintarTudo() {
    const total = soma();
    const n = marcados().length;
    folha.repintar(html`${foto ? html`<img class="ia-foto pequena" src="${foto}" alt="A foto enviada">` : ''}
      ${dados.transcricao ? html`<p class="ia-fala"><span class="rotulo">Você disse</span>${dados.transcricao}</p>` : ''}
      ${s.itens.length
        ? html`<div class="lista">${s.itens.map(
            (i, k) => html`<div class="linha item-ia${i.marcado ? '' : ' fora'}">
              <button class="caixa" role="checkbox" aria-checked="${i.marcado}" data-acao="marcar" data-i="${k}" aria-label="Incluir ${i.nome}">${icone('certo', 18)}</button>
              <button class="miolo" data-acao="editar" data-i="${k}">
                <b>${i.nome}</b>
                <small>${porcaoDoItem(i)}</small>
                ${!i.conferido && i.confianca === 'baixa' ? html`<span class="estado atencao">${icone('alerta', 15)}Estimativa incerta: confira</span>` : ''}
              </button>
              <span class="valor">${num(nutrientes(i.por100, i.gramas).kcal)} <small>kcal</small></span>
            </div>`,
          )}</div>
          <p class="suave ia-dica">Toque num item pra mudar a quantidade.</p>`
        : html`<p class="vazio"><b>Não achei comida aí</b>${dados.observacao || 'Tente de novo com outra foto, ou descreva o que comeu.'}</p>`}
      ${s.itens.length && dados.observacao ? html`<p class="ia-nota">${icone('alerta', 18)}<span>${dados.observacao}</span></p>` : ''}
      ${s.itens.length
        ? html`<div class="ia-total">
              <p class="heroi"><b class="numero">${num(total.kcal)}</b><span class="suave">kcal em ${n} ${n === 1 ? 'item' : 'itens'}</span></p>
              <div class="trio">
                <span><i class="ponto-cor" style="--cor:var(--proteina)"></i>Proteína <b class="numero">${gramas(total.p)} g</b></span>
                <span><i class="ponto-cor" style="--cor:var(--gordura)"></i>Gordura <b class="numero">${gramas(total.g)} g</b></span>
                <span><i class="ponto-cor" style="--cor:var(--carbo)"></i>Carbo <b class="numero">${gramas(total.c)} g</b></span>
              </div>
            </div>
            <div>
              <p class="rotulo" style="margin-bottom:8px">Refeição</p>
              <div class="pilulas">${refeicoes.map((r) => html`<button class="pilula" data-acao="refeicao" data-id="${r.id}" aria-pressed="${r.id === s.refeicao}">${r.nome}</button>`)}</div>
            </div>`
        : ''}
      <form class="ia-correcao" data-form="corrigir">
        <label class="campo"><span>${s.itens.length ? 'Algo errado? Diga o que mudar' : 'Diga o que é'}</span><input name="correcao" autocomplete="off" maxlength="300" enterkeyhint="send" placeholder="${foto ? 'era frango empanado, e só 2 colheres de arroz' : 'faltou um copo de suco de laranja'}"></label>
        <button class="botao suave" data-acao="corrigir">Refazer</button>
      </form>
      <div class="ia-rodape">
        ${aoTentarDeNovo ? html`<button class="botao texto" data-acao="de-novo">${foto ? 'Tirar outra foto' : 'Começar de novo'}</button>` : ''}
        ${dados.uso ? html`<p class="fraco ia-uso">Análises de hoje: ${dados.uso.hoje} de ${dados.uso.teto}</p>` : ''}
      </div>
      ${s.itens.length
        ? html`<div class="folha-acoes presa"><button class="botao largo" data-acao="lancar" ${n ? '' : 'disabled'}>${n ? `Adicionar ${n} ${n === 1 ? 'item' : 'itens'} · ${num(total.kcal)} kcal` : 'Marque pelo menos um item'}</button></div>`
        : ''}`);
  }

  folha.acoesDaRevisao = {
    marcar: (el) => {
      const i = s.itens[Number(el.dataset.i)];
      if (!i) return;
      i.marcado = !i.marcado;
      pintarTudo();
    },
    editar: (el) => {
      const k = Number(el.dataset.i);
      const i = s.itens[k];
      if (!i) return;
      abrirAlimento({
        modelo: modeloDoItem(i),
        refeicao: s.refeicao,
        rotulo: 'Pronto',
        aoConfirmar: async ({ lancamento, refeicao: r }) => {
          s.itens[k] = { ...i, gramasPorUnidade: undefined, ...lancamento, marcado: true, conferido: true };
          s.refeicao = r;
          pintarTudo();
        },
      });
    },
    refeicao: (el) => {
      s.refeicao = el.dataset.id;
      pintarTudo();
    },
    lancar: (el) =>
      comBotao(el, async () => {
        const itens = marcados().map(lancamentoDoItem);
        if (!itens.length) return;
        await lancar(itens, s.refeicao);
        folha.fechar();
      }),
    corrigir: (el, evento) => {
      evento.preventDefault();
      const campo = $('input[name="correcao"]', folha.corpo);
      const correcao = campo.value.trim();
      if (correcao.length < 2) return campo.focus();
      return comBotao(el, async () => {
        el.textContent = 'Refazendo…';
        try {
          const novos = await refazer(correcao);
          mostrarRevisao(folha, { dados: novos, refeicao: s.refeicao, foto, refazer, aoTentarDeNovo });
        } finally {
          if (el.isConnected) el.textContent = 'Refazer';
        }
      });
    },
    'de-novo': () => aoTentarDeNovo(),
  };
  pintarTudo();
}

/** Uma folha de IA: as ações da etapa atual (captura ou revisão) trocam sem reabrir a folha. */
function abrirFolhaDeIa({ titulo, aoFechar }) {
  const nomes = ['marcar', 'editar', 'refeicao', 'lancar', 'corrigir', 'de-novo', 'enviar', 'parar', 'gravar', 'texto', 'tentar'];
  const folha = abrirFolha({
    titulo,
    classe: 'ia',
    aoFechar,
    acoes: Object.fromEntries(nomes.map((nome) => [nome, (el, evento) => (folha.acoesDaRevisao?.[nome] ?? folha.acoesDaEtapa?.[nome])?.(el, evento)])),
  });
  // os formulários daqui nunca recarregam a página (o Enter já vira clique no botão deles)
  folha.corpo.addEventListener('submit', (evento) => evento.preventDefault());
  return folha;
}

function pintarEspera(folha, { texto, foto = null }) {
  folha.acoesDaRevisao = null;
  folha.acoesDaEtapa = {};
  folha.repintar(html`${foto ? html`<img class="ia-foto" src="${foto}" alt="A foto enviada">` : ''}
    <div class="ia-espera" role="status"><i class="giro"></i><p>${texto}</p><p class="suave">Leva alguns segundos.</p></div>`);
}

function pintarFalha(folha, { erro, tentar, outra, rotuloDaOutra }) {
  folha.acoesDaRevisao = null;
  folha.acoesDaEtapa = { tentar, 'de-novo': outra, texto: () => trocarPorTexto(folha) };
  const teto = erro?.erro === 'ia-teto';
  folha.repintar(html`<p class="vazio"><b>${teto ? 'Chega de IA por hoje' : 'Não deu certo'}</b>${erro?.message || 'Tente de novo.'}</p>
    <div class="folha-acoes">
      ${tentar && !teto ? html`<button class="botao largo" data-acao="tentar">Tentar de novo</button>` : ''}
      ${outra && !teto ? html`<button class="botao suave largo" data-acao="de-novo">${rotuloDaOutra}</button>` : ''}
      ${!teto && loja.eu?.recursos?.texto && rotuloDaOutra !== 'Escrever de novo' ? html`<button class="botao contorno largo" data-acao="texto">Descrever por texto</button>` : ''}
    </div>`);
}

function trocarPorTexto(folha) {
  const refeicao = folha.refeicao;
  folha.fechar();
  abrirTexto({ refeicao });
}

// ---------- foto ----------

/** Reduz a foto no aparelho: envia rápido no 4G e o modelo não ganha nada com mais pixels. */
async function reduzir(arquivo) {
  let fonte;
  try {
    fonte = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  } catch {
    fonte = await new Promise((ok, falha) => {
      const img = new Image();
      const url = URL.createObjectURL(arquivo);
      img.onload = () => {
        URL.revokeObjectURL(url);
        ok(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        falha(new Error('Não consegui abrir essa imagem. Tente tirar outra.'));
      };
      img.src = url;
    });
  }
  const largura = fonte.width || fonte.naturalWidth;
  const altura = fonte.height || fonte.naturalHeight;
  const escala = Math.min(1, LADO_DA_FOTO / Math.max(largura, altura));
  const tela = document.createElement('canvas');
  tela.width = Math.max(1, Math.round(largura * escala));
  tela.height = Math.max(1, Math.round(altura * escala));
  tela.getContext('2d').drawImage(fonte, 0, 0, tela.width, tela.height);
  fonte.close?.();
  const url = tela.toDataURL('image/jpeg', 0.82);
  return { url, base64: url.slice(url.indexOf(',') + 1) };
}

export function abrirFoto({ refeicao }) {
  const folha = abrirFolhaDeIa({ titulo: 'Foto do prato' });
  folha.refeicao = refeicao;
  let foto = null; // { url, base64 }

  function pedirFoto() {
    folha.acoesDaRevisao = null;
    folha.acoesDaEtapa = {};
    folha.titulo('Foto do prato');
    folha.repintar(html`<p class="suave">Enquadre o prato inteiro, de cima, com boa luz. Um garfo ou o copo ao lado ajudam a estimar o tamanho.</p>
      <label class="botao largo ia-arquivo">${icone('camera', 22)}Tirar foto<input type="file" accept="image/*" capture="environment" class="so-leitor"></label>
      <label class="botao suave largo ia-arquivo">${icone('imagem', 22)}Escolher da galeria<input type="file" accept="image/*" class="so-leitor"></label>
      <label class="campo"><span>Quer adiantar algo? (opcional)</span><input id="ia-dica" autocomplete="off" maxlength="300" placeholder="frango grelhado sem óleo, arroz integral"></label>`);
  }

  async function analisar(dica = '') {
    pintarEspera(folha, { texto: 'Olhando o prato…', foto: foto.url });
    try {
      const dados = await api('POST', '/ia/foto', { imagem: foto.base64, tipo: 'image/jpeg', dica });
      mostrarRevisao(folha, { dados, refeicao, foto: foto.url, refazer: (correcao) => api('POST', '/ia/foto', { imagem: foto.base64, tipo: 'image/jpeg', dica: [dica, correcao].filter(Boolean).join('. ') }), aoTentarDeNovo: pedirFoto });
    } catch (erro) {
      pintarFalha(folha, { erro, tentar: () => analisar(dica), outra: pedirFoto, rotuloDaOutra: 'Tirar outra foto' });
    }
  }

  folha.corpo.addEventListener('change', async (evento) => {
    const arquivo = evento.target.matches?.('input[type="file"]') ? evento.target.files?.[0] : null;
    if (!arquivo) return;
    const dica = $('#ia-dica', folha.corpo)?.value.trim() ?? '';
    try {
      foto = await reduzir(arquivo);
    } catch (erro) {
      return pintarFalha(folha, { erro, outra: pedirFoto, rotuloDaOutra: 'Escolher outra' });
    }
    return analisar(dica);
  });

  pedirFoto();
  return folha;
}

// ---------- texto ----------

export function abrirTexto({ refeicao, inicial = '' }) {
  const folha = abrirFolhaDeIa({ titulo: 'Descrever o que comeu' });
  folha.refeicao = refeicao;

  function pedirTexto(valor = '') {
    folha.acoesDaRevisao = null;
    folha.titulo('Descrever o que comeu');
    folha.acoesDaEtapa = {
      enviar: (el, evento) => {
        evento.preventDefault();
        const texto = $('#ia-texto', folha.corpo).value.trim();
        if (texto.length < 2) return $('#ia-texto', folha.corpo).focus();
        return analisar(texto);
      },
    };
    folha.repintar(html`<form>
      <label class="campo"><span>Escreva como falaria pra alguém</span><textarea id="ia-texto" class="entrada" rows="4" maxlength="1500" placeholder="2 ovos mexidos, 1 pão francês com manteiga e um café com leite">${valor}</textarea></label>
      <div class="folha-acoes"><button class="botao largo" data-acao="enviar">Analisar</button></div>
    </form>`);
    const campo = $('#ia-texto', folha.corpo);
    campo.focus();
    campo.setSelectionRange(campo.value.length, campo.value.length);
  }

  async function analisar(texto) {
    pintarEspera(folha, { texto: 'Lendo o que você escreveu…' });
    try {
      const dados = await api('POST', '/ia/texto', { texto });
      mostrarRevisao(folha, { dados, refeicao, refazer: (correcao) => api('POST', '/ia/texto', { texto: `${texto}. Correção: ${correcao}` }), aoTentarDeNovo: () => pedirTexto(texto) });
    } catch (erro) {
      pintarFalha(folha, { erro, tentar: () => analisar(texto), outra: () => pedirTexto(texto), rotuloDaOutra: 'Escrever de novo' });
    }
  }

  pedirTexto(inicial);
  return folha;
}

// ---------- voz ----------

const TIPOS_DE_AUDIO = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

const emBase64 = (blob) =>
  new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result).slice(String(leitor.result).indexOf(',') + 1));
    leitor.onerror = () => falha(new Error('Não consegui ler o áudio.'));
    leitor.readAsDataURL(blob);
  });

const relogio = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const SEM_FALA = {
  bloqueado: ['Sem microfone', 'O navegador bloqueou o microfone. Libere nas permissões do site e tente de novo.'],
  'sem-microfone': ['Sem microfone', 'Não achei um microfone neste aparelho.'],
  rede: ['Sem internet', 'O navegador precisa de internet pra transcrever a fala. Confira a conexão e tente de novo.'],
  nada: ['Não ouvi nada', 'Toque e fale o que comeu, perto do microfone.'],
  falhou: ['Não deu certo', 'O navegador não conseguiu transcrever agora. Tente de novo ou descreva por texto.'],
};

/**
 * A voz tem dois caminhos, e a pessoa não precisa saber qual está usando:
 *   - o servidor transcreve o áudio gravado (ElevenLabs), quando tem a chave;
 *   - senão o próprio navegador transcreve enquanto ela fala (ditado).
 * Nos dois o texto segue pro mesmo modelo e cai na mesma lista de conferir.
 */
export function abrirVoz({ refeicao }) {
  let fluxo = null;
  let gravador = null;
  let audio = null; // AudioContext do medidor de volume
  let ditado = null; // o reconhecedor do navegador, enquanto ouve
  let quadro = 0;
  let tique = 0;
  let cancelado = false;
  let peloServidor = !!loja.eu?.recursos?.voz;

  function soltar() {
    cancelAnimationFrame(quadro);
    clearInterval(tique);
    ditado?.cancelar();
    ditado = null;
    if (gravador && gravador.state !== 'inactive') {
      gravador.onstop = null;
      gravador.stop();
    }
    gravador = null;
    for (const faixa of fluxo?.getTracks() ?? []) faixa.stop();
    fluxo = null;
    audio?.close().catch(() => {});
    audio = null;
  }

  const folha = abrirFolhaDeIa({
    titulo: 'Falar o que comeu',
    aoFechar: () => {
      cancelado = true;
      soltar();
    },
  });
  folha.refeicao = refeicao;

  const comecar = () => (peloServidor ? gravar() : ditar());

  function semMicrofone(mensagem, titulo = 'Sem microfone') {
    folha.acoesDaRevisao = null;
    folha.acoesDaEtapa = { gravar: comecar, texto: () => trocarPorTexto(folha) };
    folha.repintar(html`<p class="vazio"><b>${titulo}</b>${mensagem}</p>
      <div class="folha-acoes">
        <button class="botao largo" data-acao="gravar">${icone('microfone', 20)}Tentar de novo</button>
        ${loja.eu?.recursos?.texto ? html`<button class="botao suave largo" data-acao="texto">Descrever por texto</button>` : ''}
      </div>`);
  }

  /** O navegador transcreve enquanto a pessoa fala; o texto aparece na hora. */
  function ditar(nota = '') {
    soltar();
    if (!temDitado()) return semMicrofone('Este navegador não transcreve fala. Descreva por texto (o microfone do teclado também serve).');
    folha.acoesDaRevisao = null;
    folha.titulo('Falar o que comeu');
    const inicio = performance.now();
    try {
      ditado = ouvir({
        aoTexto: (texto) => {
          const linha = $('.ia-ditado', folha.corpo);
          if (!linha) return;
          linha.textContent = texto;
          linha.classList.remove('exemplo');
        },
        aoFim: (texto) => {
          soltar();
          if (!cancelado) analisarFala(texto);
        },
        aoErro: (tipo) => {
          soltar();
          const [titulo, mensagem] = SEM_FALA[tipo] ?? SEM_FALA.falhou;
          if (!cancelado) semMicrofone(mensagem, titulo);
        },
      });
    } catch {
      return semMicrofone('Não consegui ligar o microfone. Toque pra tentar de novo.');
    }

    folha.acoesDaEtapa = { parar: () => ditado?.parar() };
    folha.repintar(html`<div class="ia-gravando">
        <button class="ia-mic pulsa" data-acao="parar" aria-label="Terminar de falar">${icone('parar', 30)}</button>
        <p class="numero ia-tempo" aria-live="off">0:00</p>
        <p><b>Fale o que comeu</b></p>
        <p class="ia-ditado exemplo" aria-live="polite">“Dois ovos mexidos, um pão francês com manteiga e um café com leite.”</p>
        <p class="fraco ia-ditado-nota">${nota || 'Quem transcreve é o seu navegador, enquanto você fala.'}</p>
      </div>
      <div class="folha-acoes"><button class="botao largo" data-acao="parar">${icone('certo', 20)}Pronto</button></div>`);

    const tempo = $('.ia-tempo', folha.corpo);
    tique = setInterval(() => {
      const s = (performance.now() - inicio) / 1000;
      if (tempo?.isConnected) tempo.textContent = `${relogio(s)}${s > MAX_DE_FALA_S - 10 ? ` de ${relogio(MAX_DE_FALA_S)}` : ''}`;
      if (s >= MAX_DE_FALA_S) ditado?.parar();
    }, 250);
    return undefined;
  }

  async function analisarFala(transcricao) {
    pintarEspera(folha, { texto: 'Entendendo o que você disse…' });
    const pedir = (texto) => api('POST', '/ia/texto', { texto, falado: true }).then((r) => ({ ...r, transcricao }));
    try {
      const dados = await pedir(transcricao);
      if (cancelado) return;
      mostrarRevisao(folha, { dados, refeicao, refazer: (correcao) => pedir(`${transcricao}. Correção: ${correcao}`), aoTentarDeNovo: comecar });
    } catch (erro) {
      if (cancelado) return;
      pintarFalha(folha, { erro, tentar: () => analisarFala(transcricao), outra: comecar, rotuloDaOutra: 'Falar de novo' });
    }
  }

  async function gravar() {
    soltar();
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return temDitado() ? ditar() : semMicrofone('Este navegador não grava áudio. Descreva por texto.');
    folha.acoesDaRevisao = null;
    folha.titulo('Falar o que comeu');
    folha.acoesDaEtapa = {};
    folha.repintar(html`<div class="ia-espera" role="status"><i class="giro"></i><p>Ligando o microfone…</p></div>`);
    try {
      fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    } catch (erro) {
      return semMicrofone(erro?.name === 'NotAllowedError' ? 'O navegador bloqueou o microfone. Libere nas permissões do site e tente de novo.' : 'Não achei um microfone neste aparelho.');
    }
    if (cancelado) return soltar();

    const tipo = TIPOS_DE_AUDIO.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? '';
    const partes = [];
    try {
      gravador = new MediaRecorder(fluxo, { ...(tipo ? { mimeType: tipo } : {}), audioBitsPerSecond: 32_000 });
    } catch {
      gravador = new MediaRecorder(fluxo);
    }
    gravador.ondataavailable = (e) => {
      if (e.data.size) partes.push(e.data);
    };
    const inicio = performance.now();
    gravador.onstop = () => {
      const segundos = (performance.now() - inicio) / 1000;
      const blob = new Blob(partes, { type: gravador?.mimeType || tipo || 'audio/webm' });
      soltar();
      if (segundos < 0.7 || !blob.size) return semMicrofone('A gravação ficou curta demais. Toque e fale o que comeu.');
      return enviar(blob);
    };
    gravador.start();

    folha.acoesDaEtapa = { parar: () => gravador?.state === 'recording' && gravador.stop() };
    folha.repintar(html`<div class="ia-gravando">
        <button class="ia-mic" data-acao="parar" aria-label="Terminar a gravação">${icone('parar', 30)}</button>
        <p class="numero ia-tempo" aria-live="off">0:00</p>
        <p><b>Fale o que comeu</b></p>
        <p class="suave">“Dois ovos mexidos, um pão francês com manteiga e um café com leite.”</p>
      </div>
      <div class="folha-acoes"><button class="botao largo" data-acao="parar">${icone('certo', 20)}Pronto</button></div>`);

    const tempo = $('.ia-tempo', folha.corpo);
    tique = setInterval(() => {
      const s = (performance.now() - inicio) / 1000;
      if (tempo?.isConnected) tempo.textContent = `${relogio(s)}${s > MAX_DE_FALA_S - 10 ? ` de ${relogio(MAX_DE_FALA_S)}` : ''}`;
      if (s >= MAX_DE_FALA_S && gravador?.state === 'recording') gravador.stop();
    }, 250);

    // o anel em volta do microfone acompanha o volume: dá pra ver que está ouvindo
    try {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      const analisador = audio.createAnalyser();
      analisador.fftSize = 256;
      audio.createMediaStreamSource(fluxo).connect(analisador);
      const dados = new Uint8Array(analisador.fftSize);
      const mic = $('.ia-mic', folha.corpo);
      const medir = () => {
        analisador.getByteTimeDomainData(dados);
        let pico = 0;
        for (const v of dados) pico = Math.max(pico, Math.abs(v - 128));
        mic?.style.setProperty('--nivel', Math.min(1, pico / 60).toFixed(2));
        quadro = requestAnimationFrame(medir);
      };
      medir();
    } catch {
      // sem medidor: a gravação segue igual
    }
    return undefined;
  }

  async function enviar(blob) {
    pintarEspera(folha, { texto: 'Ouvindo o que você disse…' });
    try {
      const base64 = await emBase64(blob);
      if (base64.length > LIMITE_DO_ENVIO) throw new Error('O áudio ficou grande demais. Grave uma fala mais curta.');
      const dados = await api('POST', '/ia/voz', { audio: base64, tipo: blob.type || 'audio/webm' });
      if (cancelado) return;
      mostrarRevisao(folha, { dados, refeicao, refazer: (correcao) => api('POST', '/ia/texto', { texto: `${dados.transcricao}. Correção: ${correcao}`, falado: true }).then((r) => ({ ...r, transcricao: dados.transcricao })), aoTentarDeNovo: comecar });
    } catch (erro) {
      if (cancelado) return;
      // a transcrição do servidor caiu (chave vencida, serviço desligado): o navegador assume daqui pra frente
      if (['voz-chave', 'ia-desligada'].includes(erro?.erro) && temDitado()) {
        peloServidor = false;
        ditar('A transcrição do servidor está fora do ar. Fale de novo: desta vez quem transcreve é o seu navegador.');
        return;
      }
      pintarFalha(folha, { erro, tentar: () => enviar(blob), outra: comecar, rotuloDaOutra: 'Gravar de novo' });
    }
  }

  comecar();
  return folha;
}

/** Mostra quanto da IA já foi usado hoje (no menu Mais). */
export async function usoDeHoje() {
  try {
    return await api('GET', '/ia/uso');
  } catch {
    return null;
  }
}


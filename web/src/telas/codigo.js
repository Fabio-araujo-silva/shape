// Código de barras: a câmera lê o código (onde o navegador sabe ler) ou a
// pessoa digita os números. O produto vem dos seus alimentos ou do Open Food Facts.
import { api } from '../api.js';
import { avisarErro, comBotao } from '../avisos.js';
import { $, html } from '../dom.js';
import { abrirFolha } from '../folha.js';
import { icone } from '../icones.js';
import { lancar } from './adicionar.js';
import { abrirAlimento, modeloDeAlimento } from './alimento.js';

const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

async function criarLeitor() {
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) return null;
  try {
    const aceitos = await window.BarcodeDetector.getSupportedFormats();
    const formatos = FORMATOS.filter((f) => aceitos.includes(f));
    return formatos.length ? new window.BarcodeDetector({ formats: formatos }) : null;
  } catch {
    return null;
  }
}

export async function abrirCodigo({ refeicao, aoCadastrar }) {
  let fluxo = null;
  let relogio = null;
  let ocupado = false;
  const semProduto = new Set(); // códigos que a câmera já leu e não existem na base

  function pararCamera() {
    clearInterval(relogio);
    relogio = null;
    for (const faixa of fluxo?.getTracks() ?? []) faixa.stop();
    fluxo = null;
  }

  const folha = abrirFolha({
    titulo: 'Código de barras',
    aoFechar: pararCamera,
    conteudo: html`<div class="visor" id="visor" hidden><video id="video" playsinline muted></video><i class="mira"></i></div>
      <p class="suave" id="dica-codigo">Aponte a câmera pro código de barras da embalagem.</p>
      <form id="f-codigo">
        <label class="campo"><span>Ou digite os números do código</span><input name="codigo" inputmode="numeric" autocomplete="off" maxlength="14" placeholder="7891000100103"></label>
        <div class="folha-acoes"><button class="botao suave largo" data-acao="buscar">${icone('busca', 20)}Buscar</button></div>
      </form>
      <div id="retorno-codigo"></div>`,
    acoes: {
      buscar: (botao, evento) => {
        evento.preventDefault();
        return comBotao(botao, () => procurar($('#f-codigo', folha.corpo).codigo.value));
      },
      cadastrar: (el) => {
        folha.fechar();
        aoCadastrar({ codigo: el.dataset.codigo });
      },
    },
  });

  async function procurar(bruto) {
    const codigo = String(bruto ?? '').replace(/\D/g, '');
    if (!/^\d{8,14}$/.test(codigo)) throw new Error('O código tem de 8 a 14 números.');
    if (ocupado) return;
    ocupado = true;
    const retorno = $('#retorno-codigo', folha.corpo);
    retorno.innerHTML = '<div class="esqueleto" style="height:56px"></div>';
    try {
      // primeiro os alimentos que a própria pessoa cadastrou com esse código
      const { meus } = await api('GET', '/biblioteca');
      let alimento = meus.find((a) => a.codigo === codigo) ?? null;
      if (!alimento) alimento = (await api('GET', `/produtos/${codigo}`)).produto;
      pararCamera();
      folha.fechar();
      navigator.vibrate?.(20);
      abrirAlimento({ modelo: modeloDeAlimento(alimento), refeicao, aoConfirmar: ({ lancamento, refeicao: r }) => lancar(lancamento, r) });
    } catch (erro) {
      if (erro?.erro === 'sem-produto') {
        semProduto.add(codigo);
        retorno.innerHTML = html`<p class="vazio"><b>Produto não encontrado</b>O código ${codigo} não está na base aberta. Cadastre uma vez com os números do rótulo e ele fica nos seus alimentos.</p>
          <button class="botao largo" data-acao="cadastrar" data-codigo="${codigo}">Cadastrar este produto</button>`.toString();
      } else {
        retorno.innerHTML = '';
        throw erro;
      }
    } finally {
      ocupado = false;
    }
  }

  const leitor = await criarLeitor();
  const dica = $('#dica-codigo', folha.corpo);
  if (!leitor) {
    dica.textContent = 'Este navegador não lê código de barras pela câmera. Digite os números que ficam embaixo das barras.';
    $('#f-codigo', folha.corpo).codigo.focus();
    return folha;
  }
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
    if (!folha.el.isConnected) return pararCamera();
    const video = $('#video', folha.corpo);
    video.srcObject = fluxo;
    await video.play();
    $('#visor', folha.corpo).hidden = false;
    relogio = setInterval(async () => {
      if (ocupado || video.readyState < 2) return;
      try {
        const [achado] = await leitor.detect(video);
        if (achado?.rawValue && !semProduto.has(achado.rawValue.replace(/\D/g, ''))) procurar(achado.rawValue).catch(avisarErro);
      } catch {
        /* quadro ruim: tenta no próximo */
      }
    }, 280);
  } catch {
    dica.textContent = 'Sem acesso à câmera. Libere a câmera pro site ou digite os números do código.';
  }
  return folha;
}

// A casca do app: topo (dia + BF sempre à vista), a tela da aba e a barra de
// baixo com o botão de adicionar no meio.
import { somarDias } from '../../nucleo/datas.js';
import { conta, MODO } from './api.js';
import { avisarErro } from './avisos.js';
import { $, delegar, diaPorExtenso, html, num, pintar, trocarTela } from './dom.js';
import { assinar, conferirHoje, iniciarLoja, irPara, loja, recarregar } from './estado.js';
import { fecharFolhas } from './folha.js';
import { icone } from './icones.js';

const ABAS = [
  { id: 'hoje', nome: 'Hoje', icone: 'hoje', carregar: () => import('./telas/hoje.js') },
  { id: 'diario', nome: 'Diário', icone: 'diario', carregar: () => import('./telas/diario.js') },
  { id: 'corpo', nome: 'Corpo', icone: 'corpo', carregar: () => import('./telas/corpo.js') },
  { id: 'mais', nome: 'Mais', icone: 'menu', carregar: () => import('./telas/mais.js') },
];

const abaDoEndereco = () => ABAS.find((a) => a.id === location.hash.replace(/^#\/?/, '').split('/')[0]) ?? ABAS[0];

function nomeDoDia(dia, hoje) {
  if (dia === hoje) return 'Hoje';
  if (dia === somarDias(hoje, -1)) return 'Ontem';
  if (dia === somarDias(hoje, 1)) return 'Amanhã';
  return `${Number(dia.slice(8, 10))}/${dia.slice(5, 7)}`;
}

export async function abrirApp(eu) {
  iniciarLoja(eu);
  if (!loja.perfil?.pronto) {
    const { telaComeco } = await import('./telas/comeco.js');
    return telaComeco(montarCasca);
  }
  return montarCasca();
}

function montarCasca() {
  const raiz = trocarTela(
    html`<header class="topo">
        <div class="dia-nav">
          <button class="redondo" data-acao="dia-antes" aria-label="Dia anterior">${icone('voltar', 22)}</button>
          <button class="dia-atual" data-acao="escolher-dia" aria-label="Escolher o dia"><b></b><small></small></button>
          <button class="redondo" data-acao="dia-depois" aria-label="Próximo dia">${icone('avancar', 22)}</button>
          <input type="date" class="so-leitor" id="calendario" tabindex="-1" aria-hidden="true">
        </div>
        <button class="chip-corpo" data-acao="abrir-corpo" aria-label="Seu percentual de gordura. Abrir o corpo.">
          ${icone('corpo', 20)}<span><small>BF</small><b class="numero"></b></span>
        </button>
      </header>
      ${MODO === 'demo' ? html`<p class="faixa-demo"><span><b>Demonstração</b> · nada é gravado</span><button data-acao="sair-demo">Sair</button></p>` : ''}
      <main class="tela" id="tela"></main>
      <nav class="barra" aria-label="Abas">
        ${ABAS.slice(0, 2).map((a) => html`<a class="aba" href="#/${a.id}" data-aba="${a.id}">${icone(a.icone, 24)}<span>${a.nome}</span></a>`)}
        <button class="aba-mais" data-acao="adicionar" aria-label="Adicionar comida">${icone('mais', 28)}</button>
        ${ABAS.slice(2).map((a) => html`<a class="aba" href="#/${a.id}" data-aba="${a.id}">${icone(a.icone, 24)}<span>${a.nome}</span></a>`)}
      </nav>`,
    'app',
  );

  const tela = $('#tela', raiz);
  const calendario = $('#calendario', raiz);
  let atual = null; // { aba, controle }
  let vez = 0;

  function pintarTopo() {
    const { dia, hoje, estado } = loja;
    $('.dia-atual b', raiz).textContent = nomeDoDia(dia, hoje);
    $('.dia-atual small', raiz).textContent = diaPorExtenso(dia);
    $('[data-acao="dia-depois"]', raiz).disabled = dia >= hoje;
    const bf = estado?.corpo?.bf;
    $('.chip-corpo b', raiz).textContent = bf != null ? `${num(bf * 100, 1)}%` : '—';
  }

  async function abrirAba() {
    const aba = abaDoEndereco();
    const minhaVez = ++vez;
    for (const a of raiz.querySelectorAll('.aba')) {
      if (a.dataset.aba === aba.id) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    if (atual?.aba === aba) return;
    let modulo;
    try {
      modulo = await aba.carregar();
    } catch (erro) {
      if (minhaVez === vez) pintar(tela, html`<div class="cartao vazio"><b>Não carregou</b>Confira a internet e toque na aba de novo.</div>`);
      return;
    }
    if (minhaVez !== vez) return;
    atual?.controle?.desmontar?.();
    tela.replaceChildren();
    scrollTo(0, 0);
    atual = { aba, controle: modulo.montar(tela) };
    atual.controle.atualizar?.(loja);
  }

  assinar(() => {
    pintarTopo();
    atual?.controle?.atualizar?.(loja);
  });

  delegar(raiz, {
    'dia-antes': () => irPara(somarDias(loja.dia, -1)),
    'dia-depois': () => loja.dia < loja.hoje && irPara(somarDias(loja.dia, 1)),
    'escolher-dia': () => {
      calendario.max = loja.hoje;
      calendario.value = loja.dia;
      try {
        calendario.showPicker();
      } catch {
        if (loja.dia !== loja.hoje) irPara(loja.hoje);
      }
    },
    'abrir-corpo': () => {
      location.hash = '#/corpo';
    },
    'sair-demo': () => conta.sair(),
    adicionar: async () => {
      try {
        const { abrirAdicionar } = await import('./telas/adicionar.js');
        abrirAdicionar();
      } catch (erro) {
        avisarErro(erro);
      }
    },
  });
  calendario.addEventListener('change', () => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(calendario.value) && calendario.value <= loja.hoje) irPara(calendario.value);
  });

  addEventListener('hashchange', () => {
    fecharFolhas();
    abrirAba();
  });
  // voltou pro app (celular desbloqueado, aba reaberta): confere o dia e busca o que mudou
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !conferirHoje()) recarregar();
  });

  pintarTopo();
  abrirAba();
  irPara(loja.dia).then(cumprirAtalho);
}

/**
 * Os atalhos do ícone do app (segurar o dedo nele): "?atalho=agua" soma um
 * copo e "?atalho=comida" abre a busca. O pedido sai do endereço antes de ser
 * cumprido, pra recarregar a página não repetir a água.
 */
async function cumprirAtalho() {
  const consulta = new URLSearchParams(location.search);
  const atalho = consulta.get('atalho');
  if (!atalho) return;
  consulta.delete('atalho');
  const resto = consulta.toString().replace(/=(?=&|$)/g, ''); // "?demo=" volta a ser "?demo"
  history.replaceState(history.state, '', `${location.pathname}${resto ? `?${resto}` : ''}${location.hash}`);
  try {
    if (atalho === 'agua') {
      const { copoDe, somarAgua } = await import('./telas/hoje.js');
      await somarAgua(copoDe(loja.perfil));
    } else if (atalho === 'comida') {
      (await import('./telas/adicionar.js')).abrirAdicionar();
    }
  } catch (erro) {
    avisarErro(erro);
  }
}

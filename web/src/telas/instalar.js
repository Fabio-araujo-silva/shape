// Como instalar no iPhone e no iPad, onde o navegador não oferece um botão.
import { html } from '../dom.js';
import { abrirFolha } from '../folha.js';
import { icone } from '../icones.js';

export function abrirInstalarNoIos() {
  return abrirFolha({
    titulo: 'Instalar no iPhone',
    conteudo: html`<p class="suave">O Shape vira um app na sua tela inicial: abre em tela cheia, sem a barra do navegador.</p>
      <ol class="passos">
        <li><span class="bolha">${icone('compartilhar', 20)}</span><span>Toque em <b>Compartilhar</b>, o quadrado com a seta pra cima, na barra do navegador.</span></li>
        <li><span class="bolha">${icone('mais', 20)}</span><span>Role a lista e toque em <b>Adicionar à Tela de Início</b>.</span></li>
        <li><span class="bolha">${icone('certo', 20)}</span><span>Confirme em <b>Adicionar</b>. Depois é só abrir pelo ícone.</span></li>
      </ol>
      <div class="folha-acoes"><button class="botao suave largo" data-acao="fechar-folha">Entendi</button></div>`,
  });
}

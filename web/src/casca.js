// A casca do app depois de entrar. (Primeira versão: só confirma a conta; as
// telas de diário, corpo e ajustes entram nos próximos passos.)
import { conta } from './api.js';
import { delegar, html, trocarTela } from './dom.js';
import { icone, MARCA } from './icones.js';

export function abrirApp(eu) {
  const tela = trocarTela(
    html`<main class="porta">
      ${MARCA}
      <h1>Olá, <em>${(eu.conta.nome || eu.conta.email).split(' ')[0]}</em>.</h1>
      <p class="frase">Sua conta está liberada. O diário, a água e o corpo em 3D estão chegando aqui.</p>
      <div class="quem">
        ${eu.conta.foto ? html`<img src="${eu.conta.foto}" alt="" referrerpolicy="no-referrer">` : html`<span class="sem-foto">${icone('pessoa', 20)}</span>`}
        <div><b>${eu.conta.nome || eu.conta.email}</b><small>${eu.conta.email}${eu.conta.admin ? ' · dono' : ''}</small></div>
      </div>
      <div class="acoes"><button class="botao suave largo" data-acao="sair">Sair</button></div>
    </main>`,
  );
  delegar(tela, { sair: () => conta.sair() });
}

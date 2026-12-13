// Antes do app: entrar com o Google, aguardar a liberação do dono, ou avisar
// que algo deu errado na carga.
import { conta, MODO } from '../api.js';
import { delegar, html, trocarTela } from '../dom.js';
import { GOOGLE, icone, MARCA } from '../icones.js';

export function telaEntrar() {
  const erro = conta.erroDoLogin() === 'cancelado' ? 'Login cancelado. Quando quiser, é só tentar de novo.' : null;
  const tela = trocarTela(
    html`<main class="porta">
      ${MARCA}
      <h1>Seu corpo, <em>em números</em> e em 3D.</h1>
      <p class="frase">Diário de comida, água e gasto do dia, com os músculos que você treinou acesos no seu boneco.</p>
      <div class="acoes">
        ${conta.disponivel()
          ? html`<button class="botao branco largo" data-acao="entrar">${GOOGLE}<span>Entrar com Google</span></button>`
          : html`<p class="nota">Não consegui carregar o login (sem internet?). Recarregue a página.</p>`}
        <button class="botao suave largo" data-acao="demo">Ver uma demonstração</button>
      </div>
      ${erro && html`<p class="nota">${erro}</p>`}
      <p class="nota">O acesso é por convite: depois de entrar, o dono precisa liberar a sua conta. A demonstração roda só no seu navegador, com dados de exemplo.</p>
    </main>`,
  );
  delegar(tela, {
    entrar: () => conta.entrar(),
    demo: () => {
      location.href = `${location.pathname}?demo`;
    },
  });
}

function cartaoDaConta(c) {
  return html`<div class="quem">
    ${c.foto ? html`<img src="${c.foto}" alt="" referrerpolicy="no-referrer">` : html`<span class="sem-foto">${icone('pessoa', 20)}</span>`}
    <div><b>${c.nome || c.email}</b><small>${c.email}</small></div>
  </div>`;
}

/** Entrou com o Google, mas o dono ainda não liberou (ou negou). */
export function telaEspera(eu, aoConferir) {
  const negado = eu.acesso === 'negado';
  const tela = trocarTela(
    html`<main class="porta">
      <span class="selo ${negado ? 'negado' : ''}">${icone(negado ? 'cadeado' : 'relogio', 16)}${negado ? 'Acesso não liberado' : 'Aguardando liberação'}</span>
      <h1>${negado ? 'Esta conta não tem acesso.' : html`Pedido <em>enviado</em>.`}</h1>
      <p class="frase">
        ${negado
          ? 'O dono deste Shape não liberou o uso pra esta conta. Se foi engano, fale com ele.'
          : 'O dono deste Shape já vê o seu pedido. Assim que ele liberar, é só abrir o app de novo.'}
      </p>
      ${cartaoDaConta(eu.conta)}
      <div class="acoes">
        ${!negado && html`<button class="botao largo" data-acao="conferir">Já fui liberado? Conferir</button>`}
        <button class="botao suave largo" data-acao="trocar">Entrar com outra conta</button>
        <button class="botao texto largo" data-acao="sair">Sair</button>
      </div>
    </main>`,
  );
  delegar(tela, {
    conferir: (botao) => {
      botao.disabled = true;
      aoConferir();
    },
    trocar: () => conta.entrar({ trocar: true }),
    sair: () => conta.sair(),
  });
}

export function telaErro(erro, aoTentar) {
  const tela = trocarTela(
    html`<main class="porta">
      <span class="selo negado">${icone('alerta', 16)}Não carregou</span>
      <h1>Algo deu errado.</h1>
      <p class="frase">${erro?.message || 'Não consegui falar com o servidor.'}</p>
      <div class="acoes">
        <button class="botao largo" data-acao="tentar">Tentar de novo</button>
        ${MODO === 'nuvem' && html`<button class="botao texto largo" data-acao="sair">Sair</button>`}
      </div>
    </main>`,
  );
  delegar(tela, { tentar: () => aoTentar(), sair: () => conta.sair() });
}

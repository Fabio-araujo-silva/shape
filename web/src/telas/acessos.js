// Painel do dono: quem pediu pra usar, quem já usa e quem foi negado.
// Só o dono abre isto (o servidor confere em cada chamada).
import { api } from '../api.js';
import { avisar, comBotao } from '../avisos.js';
import { $, diaCurto, html, pintar } from '../dom.js';
import { abrirFolha } from '../folha.js';
import { icone } from '../icones.js';

const ROTULO = { autorizado: 'usando', pendente: 'aguardando', negado: 'negado' };

export async function contarPendentes() {
  const { pessoas } = await api('GET', '/admin/pessoas');
  return pessoas.filter((p) => p.acesso === 'pendente' && p.entrou).length;
}

export function abrirAcessos({ aoMudar = null } = {}) {
  let pessoas = null;

  const foto = (p) => (p.foto ? html`<img class="rosto" src="${p.foto}" alt="" referrerpolicy="no-referrer">` : html`<span class="bolha">${icone('pessoa', 20)}</span>`);

  const cartao = (p) => html`<div class="pessoa">
    <div class="linha">
      ${foto(p)}
      <span class="miolo"><b>${p.nome || p.email}</b><small>${p.email}${p.ultimoAcesso ? ` · visto em ${diaCurto(p.ultimoAcesso.slice(0, 10))}` : p.entrou ? '' : ' · ainda não entrou'}</small></span>
      <span class="selo-p">${p.dono ? 'dono' : ROTULO[p.acesso]}</span>
    </div>
    ${p.dono
      ? ''
      : html`<div class="pessoa-acoes">
          ${p.acesso !== 'autorizado' ? html`<button class="botao pequeno" data-acao="definir" data-email="${p.email}" data-acesso="autorizado">Autorizar</button>` : ''}
          ${p.acesso === 'pendente' ? html`<button class="botao pequeno perigo" data-acao="definir" data-email="${p.email}" data-acesso="negado">Negar</button>` : ''}
          ${p.acesso === 'autorizado' ? html`<button class="botao pequeno perigo" data-acao="definir" data-email="${p.email}" data-acesso="negado">Tirar o acesso</button>` : ''}
        </div>`}
  </div>`;

  function modelo() {
    if (!pessoas) return html`<div class="esqueleto" style="height:180px"></div>`;
    const grupo = (titulo, lista, vazio = '') =>
      lista.length ? html`<p class="rotulo secao">${titulo}</p>${lista.map(cartao)}` : vazio ? html`<p class="rotulo secao">${titulo}</p><p class="suave">${vazio}</p>` : '';
    const pendentes = pessoas.filter((p) => p.acesso === 'pendente' && !p.dono);
    const usando = pessoas.filter((p) => p.acesso === 'autorizado' || p.dono);
    const negados = pessoas.filter((p) => p.acesso === 'negado' && !p.dono);
    return html`<p class="suave">Qualquer pessoa consegue entrar com o Google, mas só usa o app quem você autorizar aqui.</p>
      ${grupo('Aguardando você', pendentes, 'Ninguém esperando.')}
      ${grupo('Com acesso', usando)}
      ${grupo('Negados', negados)}
      <form id="f-convite" class="bloco">
        <p class="rotulo">Liberar um e-mail antes de a pessoa entrar</p>
        <label class="campo" style="margin-top:8px"><span class="so-leitor">E-mail do Google da pessoa</span><input name="email" type="email" inputmode="email" autocomplete="off" autocapitalize="none" placeholder="pessoa@gmail.com"></label>
        <button class="botao suave largo" style="margin-top:10px" data-acao="convidar">Autorizar este e-mail</button>
      </form>`;
  }

  async function carregar() {
    pessoas = (await api('GET', '/admin/pessoas')).pessoas;
    pintar(folha.corpo, modelo());
    aoMudar?.(pessoas.filter((p) => p.acesso === 'pendente' && p.entrou).length);
  }

  async function definir(email, acesso) {
    await api('PUT', '/admin/acesso', { email, acesso });
    avisar(acesso === 'autorizado' ? `${email} pode usar o app` : `${email} ficou sem acesso`);
    await carregar();
  }

  const folha = abrirFolha({
    titulo: 'Quem pode usar',
    cheia: true,
    conteudo: modelo(),
    acoes: {
      definir: (botao) => comBotao(botao, () => definir(botao.dataset.email, botao.dataset.acesso)),
      convidar: (botao, evento) => {
        evento.preventDefault();
        return comBotao(botao, async () => {
          const email = $('#f-convite', folha.corpo).email.value.trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Digite o e-mail completo.');
          await definir(email, 'autorizado');
        });
      },
    },
  });
  carregar().catch((erro) => pintar(folha.corpo, html`<p class="vazio"><b>Não carregou</b>${erro.message}</p>`));
  return folha;
}

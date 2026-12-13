// Mais: a conta, o progresso, as metas e os ajustes, as integrações e, pro
// dono, quem pode usar o app.
import { conta, MODO } from '../api.js';
import { avisarErro } from '../avisos.js';
import { delegar, gramas, html, litros, num, pintar } from '../dom.js';
import { loja } from '../estado.js';
import { confirmar } from '../folha.js';
import { icone } from '../icones.js';
import { assinarInstalacao, instalar, jeitoDeInstalar } from '../instalar.js';

function linha({ acao, icone: nome, titulo, detalhe, selo = null }) {
  return html`<button class="linha" data-acao="${acao}">
    <span class="bolha">${icone(nome, 20)}</span>
    <span class="miolo"><b>${titulo}</b><small>${detalhe}</small></span>
    ${selo ? html`<span class="selo-p alerta">${selo}</span>` : ''}
    <span class="fraco">${icone('avancar', 20)}</span>
  </button>`;
}

export function montar(raiz) {
  let pendentes = null; // pedidos de acesso esperando (só o dono vê)
  let hevy = null;

  function modelo() {
    const c = loja.eu?.conta ?? {};
    const p = loja.perfil ?? {};
    const m = p.metas ?? {};
    const rec = loja.eu?.recursos ?? {};
    const metas = m.kcal != null ? `${num(m.kcal)} kcal · P ${gramas(m.p)} · G ${gramas(m.g)} · C ${gramas(m.c)} · água ${litros(m.aguaMl ?? 0)}` : 'defina suas metas';
    return html`<section class="cartao conta-eu">
        ${c.foto ? html`<img class="rosto grande" src="${c.foto}" alt="" referrerpolicy="no-referrer">` : html`<span class="bolha grande">${icone('pessoa', 26)}</span>`}
        <div class="miolo"><b>${c.nome || 'Você'}</b><small class="suave">${MODO === 'demo' ? 'modo demonstração: nada é gravado' : MODO === 'local' ? 'rodando neste computador' : c.email}</small></div>
      </section>

      <section class="cartao">
        <div class="lista">
          ${linha({ acao: 'progresso', icone: 'grafico', titulo: 'Progresso', detalhe: 'calorias, proteína, gasto, água e passos por dia' })}
          ${linha({ acao: 'metas', icone: 'meta', titulo: 'Metas do dia', detalhe: metas })}
          ${linha({ acao: 'perfil', icone: 'pessoa', titulo: 'Seu perfil', detalhe: p.alturaCm ? `${num(p.alturaCm)} cm · nascimento ${p.nascimento?.split('-').reverse().join('/') ?? '–'}` : 'sexo, nascimento e altura' })}
          ${linha({ acao: 'refeicoes', icone: 'prato', titulo: 'Refeições do diário', detalhe: (p.refeicoes ?? []).length ? p.refeicoes.map((r) => r.nome).join(', ') : 'café, almoço, lanche, jantar e ceia' })}
          ${linha({ acao: 'gasto', icone: 'fogo', titulo: 'Como o gasto é calculado', detalhe: 'calorias por passo, por andar e o dia a dia' })}
        </div>
      </section>

      <section class="cartao">
        <header><h2>Ligações</h2></header>
        <div class="lista">
          ${linha({ acao: 'hevy', icone: 'halter', titulo: 'Hevy', detalhe: hevy ? (hevy.conectado ? `conectado · ${hevy.rotinas.length} rotinas` : hevy.treinos.length ? `${hevy.treinos.length} treinos do arquivo CSV` : 'traga suas rotinas e treinos') : 'rotinas e treinos feitos' })}
          ${linha({ acao: 'bandeco', icone: 'prato', titulo: 'Bandejão', detalhe: 'o prato montado lá cai no seu diário' })}
          ${linha({ acao: 'ofensiva', icone: 'raio', titulo: 'Ofensiva', detalhe: rec.ofensiva ? (p.integracoes?.ofensiva ? 'ligada: seus hábitos são marcados sozinhos' : 'desligada') : 'não configurada neste servidor' })}
        </div>
      </section>

      ${MODO !== 'local' && jeitoDeInstalar()
        ? html`<section class="cartao">
            <div class="lista">
              ${linha({ acao: 'instalar', icone: 'celular', titulo: 'Instalar no celular', detalhe: 'abre pelo ícone, em tela cheia e mais rápido' })}
            </div>
          </section>`
        : ''}

      ${c.admin && MODO === 'nuvem'
        ? html`<section class="cartao">
            <div class="lista">
              ${linha({ acao: 'acessos', icone: 'cadeado', titulo: 'Quem pode usar', detalhe: 'autorize, negue ou tire o acesso de alguém', selo: pendentes ? `${pendentes} ${pendentes === 1 ? 'pedido' : 'pedidos'}` : null })}
            </div>
          </section>`
        : ''}

      ${MODO === 'local'
        ? ''
        : html`<section class="cartao">
            <div class="lista">
              <button class="linha" data-acao="sair"><span class="bolha">${icone('sair', 20)}</span><span class="miolo"><b>${MODO === 'nuvem' ? 'Sair da conta' : 'Sair da demonstração'}</b><small>${MODO === 'nuvem' ? 'seus dados continuam guardados' : 'volta pra tela de entrada'}</small></span></button>
            </div>
          </section>`}
      <p class="fraco rodape">Tabela de alimentos: TACO (NEPA/Unicamp). Produtos de mercado: Open Food Facts. Os números de gasto e de gordura são estimativas de fórmula, não medidas clínicas.</p>`;
  }

  const repintar = () => pintar(raiz, modelo());
  const abrir = (importar, nome, opcoes) => async () => {
    try {
      await (await importar())[nome](opcoes);
    } catch (erro) {
      avisarErro(erro);
    }
  };

  const soltar = delegar(raiz, {
    progresso: abrir(() => import('./progresso.js'), 'abrirProgresso'),
    metas: abrir(() => import('./ajustes.js'), 'abrirMetas'),
    perfil: abrir(() => import('./ajustes.js'), 'abrirPerfil'),
    refeicoes: abrir(() => import('./ajustes.js'), 'abrirRefeicoes'),
    gasto: abrir(() => import('./ajustes.js'), 'abrirGasto'),
    hevy: abrir(() => import('./hevy.js'), 'abrirHevy', {
      aoMudar: (novo) => {
        hevy = novo;
        repintar();
      },
    }),
    bandeco: abrir(() => import('./integracoes.js'), 'abrirBandeco'),
    ofensiva: abrir(() => import('./integracoes.js'), 'abrirOfensiva'),
    acessos: abrir(() => import('./acessos.js'), 'abrirAcessos', {
      aoMudar: (n) => {
        pendentes = n;
        repintar();
      },
    }),
    instalar: async () => {
      if (jeitoDeInstalar() === 'ios') return abrir(() => import('./instalar.js'), 'abrirInstalarNoIos')();
      try {
        await instalar(); // o navegador mostra a própria janela de confirmação
      } catch (erro) {
        avisarErro(erro);
      }
      return repintar();
    },
    sair: async () => {
      if (MODO === 'nuvem' && !(await confirmar({ titulo: 'Sair da conta?', texto: 'Você volta pra tela de entrada. Seus dados continuam guardados.', sim: 'Sair' }))) return;
      conta.sair();
    },
  });

  // o que aparece nos detalhes das linhas, buscado uma vez ao abrir a aba
  import('./hevy.js')
    .then((m) => m.lerHevy())
    .then((h) => {
      hevy = h;
      repintar();
    })
    .catch(() => {});
  if (loja.eu?.conta?.admin && MODO === 'nuvem') {
    import('./acessos.js')
      .then((m) => m.contarPendentes())
      .then((n) => {
        pendentes = n;
        repintar();
      })
      .catch(() => {});
  }

  // o convite do navegador pode chegar (ou ser usado) com a aba aberta
  const pararDeOuvir = assinarInstalacao(repintar);

  return {
    atualizar: repintar,
    desmontar: () => {
      pararDeOuvir();
      soltar();
    },
  };
}

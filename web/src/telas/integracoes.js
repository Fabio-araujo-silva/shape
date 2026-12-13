// Integrações com os outros apps: o bandejão manda o prato montado pra cá, e
// o Shape manda pra Ofensiva o que você bateu no dia (dieta, água, cardio, treino).
import { api } from '../api.js';
import { avisar, comBotao } from '../avisos.js';
import { diaCurto, html } from '../dom.js';
import { loja, salvarPerfil } from '../estado.js';
import { abrirFolha, confirmar } from '../folha.js';
import { icone } from '../icones.js';

const quando = (iso) => (iso ? diaCurto(iso.slice(0, 10)) : null);

// ---------- bandejão ----------

export async function abrirBandeco() {
  const endereco = loja.eu?.recursos?.bandecoUrl ?? null;
  let chaves = [];
  let nova = null; // a chave recém-criada (só aparece uma vez)

  const linkDe = (chave) => (endereco ? `${endereco.replace(/\/$/, '')}/#shape=${chave}` : null);

  const modelo = () => {
    const atual = chaves.find((c) => c.tipo === 'bandeco');
    return html`<p class="suave">Ligue o site do bandejão a este diário: o prato que você montar lá cai aqui no almoço ou no jantar do dia, com as gramas e os macros. Mudou a porção lá, corrige aqui.</p>
      ${nova
        ? html`<div class="bloco">
            <p class="estado bom">${icone('certo', 17)}Ligação criada</p>
            ${linkDe(nova)
              ? html`<p class="suave" style="margin-top:8px">Abra o bandejão por este botão no aparelho em que você monta o prato. Ele guarda a ligação e não pergunta de novo.</p>
                  <div class="folha-acoes">
                    <a class="botao largo" href="${linkDe(nova)}" target="_blank" rel="noopener">Abrir o bandejão já ligado</a>
                    <button class="botao suave largo" data-acao="copiar" data-texto="${linkDe(nova)}">${icone('copiar', 20)}Copiar o link (pra abrir em outro aparelho)</button>
                  </div>`
              : html`<p class="suave" style="margin-top:8px">Copie o código e cole no bandejão, em “Ligar ao Shape”.</p>
                  <div class="folha-acoes"><button class="botao largo" data-acao="copiar" data-texto="${nova}">${icone('copiar', 20)}Copiar o código</button></div>`}
            <p class="fraco nota-p">O código só aparece agora. Ele serve apenas pra mandar refeições: não lê o seu diário.</p>
          </div>`
        : atual
          ? html`<div class="bloco">
              <p class="estado bom">${icone('certo', 17)}Bandejão ligado desde ${quando(atual.criadoEm)}${atual.usadoEm ? ` · último envio em ${quando(atual.usadoEm)}` : ' · ainda não mandou nada'}</p>
              <div class="folha-acoes">
                <button class="botao suave largo" data-acao="gerar">Gerar outra ligação (a antiga para de valer)</button>
                <button class="botao perigo largo" data-acao="desligar" data-id="${atual.id}">Desligar o bandejão</button>
              </div>
            </div>`
          : html`<div class="folha-acoes"><button class="botao largo" data-acao="gerar">${icone('ligar', 20)}Ligar o bandejão</button></div>`}`;
  };

  const folha = abrirFolha({
    titulo: 'Bandejão',
    conteudo: html`<div class="esqueleto" style="height:140px"></div>`,
    acoes: {
      gerar: (botao) =>
        comBotao(botao, async () => {
          const r = await api('POST', '/chaves', { tipo: 'bandeco' });
          nova = r.chave;
          chaves = (await api('GET', '/chaves')).chaves;
          folha.repintar(modelo());
        }),
      desligar: async (el) => {
        if (!(await confirmar({ titulo: 'Desligar o bandejão?', texto: 'O site do bandejão para de mandar refeições pra cá. O que já chegou continua no diário.', sim: 'Desligar', perigo: true }))) return;
        await api('DELETE', `/chaves/${el.dataset.id}`);
        nova = null;
        chaves = (await api('GET', '/chaves')).chaves;
        folha.repintar(modelo());
      },
      copiar: async (el) => {
        try {
          await navigator.clipboard.writeText(el.dataset.texto);
          avisar('Copiado');
        } catch {
          avisar('Não consegui copiar. Segure o dedo no botão de abrir e copie o endereço.', { erro: true });
        }
      },
    },
  });
  try {
    chaves = (await api('GET', '/chaves')).chaves;
    folha.repintar(modelo());
  } catch (erro) {
    folha.repintar(html`<p class="vazio"><b>Não carregou</b>${erro.message}</p>`);
  }
}

// ---------- ofensiva ----------

export function abrirOfensiva() {
  const disponivel = !!loja.eu?.recursos?.ofensiva;
  let ligada = loja.perfil?.integracoes?.ofensiva === true;

  const modelo = () => html`<p class="suave">O que você registra aqui marca os seus hábitos na Ofensiva: as calorias da dieta, a água, os passos e andares do cardio e o treino do dia. Cada mudança no diário atualiza lá em seguida.</p>
    ${disponivel
      ? html`<div class="bloco">
            <button class="chave" role="switch" aria-checked="${ligada}" data-acao="alternar">
              <span><b>Mandar pro app da Ofensiva</b><small>${ligada ? 'Ligado: cada registro atualiza os seus hábitos.' : 'Desligado: nada sai daqui.'}</small></span><i></i>
            </button>
          </div>
          ${ligada ? html`<div class="folha-acoes"><button class="botao suave largo" data-acao="enviar">${icone('ligar', 20)}Mandar este dia agora</button></div><div id="retorno"></div>` : ''}`
      : html`<p class="estado atencao">${icone('alerta', 17)}A ligação com a Ofensiva não está configurada neste servidor.</p>`}`;

  /** Manda o dia aberto e mostra, na própria folha, o que ficou marcado em cada hábito. */
  async function mandar() {
    const alvo = () => folha.corpo.querySelector('#retorno');
    try {
      const r = await api('POST', '/ofensiva/sincronizar', { dia: loja.dia });
      const marcados = r.habitos ?? [];
      if (!alvo()) return;
      alvo().innerHTML = html`<p class="estado bom" style="margin-top:14px">${icone('certo', 17)}Dia ${diaCurto(loja.dia)} enviado</p>
        ${marcados.length
          ? html`<div class="lista" style="margin-top:8px">${marcados.map((h) => html`<div class="linha"><span class="miolo"><b>${h.nome}</b><small>${h.valor}</small></span></div>`)}</div>`
          : html`<p class="suave" style="margin-top:6px">${r.semHabitos ? 'A sua Ofensiva ainda não tem hábitos. Crie os de dieta, água, cardio e treino lá e mande de novo.' : 'Nada pra marcar ainda: este dia está sem registros, ou a sua Ofensiva não tem hábito de dieta, água, cardio ou treino.'}</p>`}`.toString();
    } catch (erro) {
      if (!alvo()) throw erro;
      alvo().innerHTML = html`<p class="estado atencao" style="margin-top:14px">${icone('alerta', 17)}${erro.message || 'Não deu pra mandar agora.'}</p>`.toString();
    }
  }

  const folha = abrirFolha({
    titulo: 'Ofensiva',
    conteudo: modelo(),
    acoes: {
      alternar: (el) =>
        comBotao(el, async () => {
          await salvarPerfil({ integracoes: { ofensiva: !ligada } });
          ligada = !ligada;
          folha.repintar(modelo());
          // ao ligar, o dia aberto já vai: a pessoa vê na hora que funcionou (ou o que falta)
          if (ligada) await mandar();
        }),
      enviar: (botao) => comBotao(botao, mandar),
    },
  });
}

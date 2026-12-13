// Marcar o treino do dia: um treino feito no Hevy, uma rotina do Hevy, um
// modelo pronto (Push, Pull, Legs…) ou outra atividade por tempo.
// O gasto é calculado no servidor pelas séries, pelo descanso e pelo peso.
import { INTENSIDADES, MODELOS, nomeDoGrupo } from '../../../nucleo/treino.js';
import { avisar, avisarErro, comBotao } from '../avisos.js';
import { $, diaCurto, html, lerNumero, num } from '../dom.js';
import { loja, mudarDia } from '../estado.js';
import { abrirFolha } from '../folha.js';
import { icone } from '../icones.js';
import { abrirHevy, lerHevy, sincronizarHevy } from './hevy.js';

const grupos = (lista) => lista.map(nomeDoGrupo).join(', ');

function linha({ acao, id, titulo, detalhe, marcado = false }) {
  return html`<button class="linha" data-acao="${acao}" data-id="${id}">
    <span class="bolha">${icone('halter', 20)}</span>
    <span class="miolo"><b>${titulo}</b><small>${detalhe}</small></span>
    ${marcado ? html`<span class="selo-p">${icone('certo', 14)}marcado</span>` : html`<span class="redondo mais-p" aria-hidden="true">${icone('mais', 22)}</span>`}
  </button>`;
}

export async function abrirTreino() {
  let h = null;
  let falhaDoHevy = false;

  const marcados = () => loja.estado?.doc.treinos ?? [];

  function modelo() {
    const dia = loja.dia;
    const feitos = (h?.treinos ?? []).slice().sort((a, b) => (a.dia === dia ? -1 : 0) - (b.dia === dia ? -1 : 0)).slice(0, 12);
    const doHevy = h
      ? html`${feitos.length
            ? html`<p class="rotulo secao">Feitos no Hevy</p>
                <div class="lista">
                  ${feitos.map((t) =>
                    linha({
                      acao: 'hevy-treino',
                      id: t.id,
                      titulo: t.titulo,
                      detalhe: `${t.dia === dia ? 'neste dia' : t.dia ? diaCurto(t.dia) : ''}${t.duracaoMin ? ` · ${t.duracaoMin} min` : ''} · ${t.series} séries · ${grupos(t.grupos)}`,
                      marcado: marcados().some((m) => m.hevyTreinoId === t.id),
                    }),
                  )}
                </div>`
            : ''}
          ${h.rotinas.length
            ? html`<p class="rotulo secao">Suas rotinas do Hevy</p>
                <div class="lista">${h.rotinas.map((t) => linha({ acao: 'hevy-rotina', id: t.id, titulo: t.titulo, detalhe: `${t.exercicios} exercícios · ${t.series} séries · ${grupos(t.grupos)}` }))}</div>`
            : ''}
          ${h.conectado
            ? html`<button class="botao suave largo" data-acao="sincronizar">${icone('ligar', 20)}Buscar o treino que acabei de fazer</button>`
            : !feitos.length && !h.rotinas.length
              ? html`<button class="linha" data-acao="conectar"><span class="bolha">${icone('ligar', 20)}</span><span class="miolo"><b>Trazer meus treinos do Hevy</b><small>com a chave da API ou com o arquivo CSV</small></span>${icone('avancar', 20)}</button>`
              : html`<button class="botao texto" data-acao="conectar">Atualizar a lista do Hevy</button>`}`
      : falhaDoHevy
        ? html`<p class="suave">Não consegui ler a lista do Hevy agora.</p>`
        : html`<div class="esqueleto" style="height:120px"></div>`;

    return html`${doHevy}
      <p class="rotulo secao">Modelos prontos</p>
      <div class="lista">${MODELOS.map((m) => linha({ acao: 'modelo', id: m.id, titulo: m.nome, detalhe: m.detalhe }))}</div>
      <p class="rotulo secao">Outra atividade</p>
      <form id="f-manual">
        <label class="campo"><span>O que foi</span><input name="nome" autocomplete="off" maxlength="80" placeholder="Corrida, futebol, natação…"></label>
        <div class="campos-2" style="margin-top:12px">
          <label class="campo"><span>Duração</span><span class="com-unidade"><input name="minutos" inputmode="numeric" autocomplete="off"><i>min</i></span></label>
          <label class="campo"><span>Intensidade</span><select name="intensidade">${INTENSIDADES.map((i) => html`<option value="${i.id}" ${i.id === 'moderada' ? 'selected' : ''}>${i.nome}</option>`)}</select></label>
        </div>
        <div class="folha-acoes"><button class="botao suave largo" data-acao="manual">Adicionar atividade</button></div>
      </form>`;
  }

  async function marcar(corpo) {
    const antes = new Set(marcados().map((t) => t.id));
    const estado = await mudarDia('POST', '/treinos', corpo);
    const novo = estado.doc.treinos.find((t) => !antes.has(t.id)) ?? estado.doc.treinos.at(-1);
    folha.fechar();
    navigator.vibrate?.(14);
    avisar(`${novo.nome}: ${num(novo.kcal)} kcal`);
  }

  const semCorpo = (erro) => {
    if (erro?.erro !== 'sem-corpo') throw erro;
    folha.fechar();
    avisar('Registre seu peso na aba Corpo pra calcular o gasto.', { erro: true });
    location.hash = '#/corpo';
  };

  const folha = abrirFolha({
    titulo: 'Qual treino você fez?',
    conteudo: modelo(),
    acoes: {
      'hevy-treino': (el) => comBotao(el, () => marcar({ hevy: { treinoId: el.dataset.id } }).catch(semCorpo)),
      'hevy-rotina': (el) => comBotao(el, () => marcar({ hevy: { rotinaId: el.dataset.id } }).catch(semCorpo)),
      modelo: (el) => comBotao(el, () => marcar({ modeloId: el.dataset.id }).catch(semCorpo)),
      manual: (botao, evento) => {
        evento.preventDefault();
        return comBotao(botao, async () => {
          const f = $('#f-manual', folha.corpo);
          const minutos = lerNumero(f.minutos.value);
          if (!f.nome.value.trim() || !(minutos >= 1)) throw new Error('Diga o que foi e quantos minutos.');
          await marcar({ manual: { nome: f.nome.value, minutos, intensidade: f.intensidade.value } }).catch(semCorpo);
        });
      },
      sincronizar: (botao) =>
        comBotao(botao, async () => {
          h = await sincronizarHevy();
          folha.repintar(modelo());
          avisar('Lista do Hevy atualizada');
        }),
      conectar: () =>
        abrirHevy({
          aoMudar: (novo) => {
            h = novo;
            folha.repintar(modelo());
          },
        }).catch(avisarErro),
    },
  });

  try {
    h = await lerHevy();
  } catch {
    falhaDoHevy = true;
  }
  folha.repintar(modelo());
  return folha;
}

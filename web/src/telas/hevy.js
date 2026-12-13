// Hevy: conectar com a chave da API (precisa do Hevy Pro), sincronizar, ou
// importar o CSV de "Exportar dados" (funciona em qualquer conta).
import { enxugarCsv } from '../../../nucleo/hevy.js';
import { api } from '../api.js';
import { avisar, comBotao } from '../avisos.js';
import { $, html, num } from '../dom.js';
import { esquecerDias } from '../estado.js';
import { abrirFolha, confirmar } from '../folha.js';
import { icone } from '../icones.js';

let guardado = null; // a última resposta de GET /hevy

/** O que o app sabe do Hevy da pessoa (com memória curta pra não buscar a cada toque). */
export async function lerHevy({ deNovo = false } = {}) {
  if (!guardado || deNovo) guardado = await api('GET', '/hevy');
  return guardado;
}

export const esquecerHevy = () => {
  guardado = null;
};

function quando(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} às ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Sincroniza agora (pra o treino que você acabou de terminar aparecer). */
export async function sincronizarHevy() {
  guardado = await api('POST', '/hevy/sincronizar', {});
  if (guardado.medidasNovas) await esquecerDias();
  return guardado;
}

export async function abrirHevy({ aoMudar = null } = {}) {
  let h = await lerHevy({ deNovo: true });

  const modelo = () => html`${h.conectado
      ? html`<p class="estado bom">${icone('certo', 17)}Conectado${h.usuario?.nome ? ` como ${h.usuario.nome}` : ''}</p>
          <p class="suave">${num(h.rotinas.length)} rotinas e ${num(h.treinos.length)} treinos por aqui${h.sincronizadoEm ? ` · atualizado em ${quando(h.sincronizadoEm)}` : ''}.</p>
          <div class="folha-acoes">
            <button class="botao largo" data-acao="sincronizar">${icone('ligar', 20)}Sincronizar agora</button>
            <button class="botao perigo largo" data-acao="desconectar">Desconectar o Hevy</button>
          </div>`
      : html`<p class="suave">Traga as suas rotinas e os treinos feitos pra marcar o treino do dia com um toque. O gasto sai das séries, das cargas e do descanso de cada exercício.</p>
          ${h.disponivel
            ? html`<form id="f-hevy">
                <label class="campo"><span>Chave da API do Hevy</span><input name="chave" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="cole aqui"></label>
                <p class="fraco nota-p">No site do Hevy: Settings → Developer → gere a chave (recurso do Hevy Pro). Ela fica guardada cifrada e só serve pra ler seus treinos.</p>
                <div class="folha-acoes"><button class="botao largo" data-acao="conectar">Conectar</button></div>
              </form>`
            : html`<p class="estado atencao">${icone('alerta', 17)}A ligação direta não está configurada neste servidor. Use o arquivo CSV abaixo.</p>`}`}
    <div class="bloco">
      <p class="rotulo">Sem o Hevy Pro</p>
      <p class="suave" style="margin-top:6px">No app do Hevy: Perfil → Configurações → Exportar e importar dados → Exportar treinos. Escolha aqui o arquivo CSV.${h.csvEm ? ` Último arquivo: ${quando(h.csvEm)}.` : ''}</p>
      <label class="botao suave largo" style="margin-top:12px">${icone('arquivo', 20)}Escolher o arquivo CSV<input type="file" id="csv" accept=".csv,text/csv" class="so-leitor"></label>
    </div>`;

  const folha = abrirFolha({
    titulo: 'Hevy',
    conteudo: modelo(),
    acoes: {
      conectar: (botao, evento) => {
        evento.preventDefault();
        return comBotao(botao, async () => {
          const chave = $('#f-hevy', folha.corpo).chave.value.trim();
          if (!chave) throw new Error('Cole a chave da API.');
          h = guardado = await api('PUT', '/hevy/chave', { chave });
          if (h.medidasNovas) await esquecerDias();
          avisar(`Hevy conectado: ${h.rotinas.length} rotinas e ${h.treinos.length} treinos`);
          repintar();
        });
      },
      sincronizar: (botao) =>
        comBotao(botao, async () => {
          h = await sincronizarHevy();
          avisar('Hevy atualizado');
          repintar();
        }),
      desconectar: async () => {
        if (!(await confirmar({ titulo: 'Desconectar o Hevy?', texto: 'A chave e as listas de rotinas e treinos são apagadas daqui. Os treinos que você já marcou nos dias continuam.', sim: 'Desconectar', perigo: true }))) return;
        h = guardado = await api('DELETE', '/hevy');
        repintar();
      },
    },
  });

  function repintar() {
    folha.repintar(modelo());
    ligarArquivo();
    aoMudar?.(h);
  }

  function ligarArquivo() {
    const campo = $('#csv', folha.corpo);
    campo?.addEventListener('change', async () => {
      const arquivo = campo.files?.[0];
      if (!arquivo) return;
      if (arquivo.size > 60_000_000) return avisar('Arquivo grande demais.', { erro: true });
      const rotulo = campo.closest('label');
      await comBotao(rotulo, async () => {
        // anos de treino não cabem num pedido: vão só os treinos mais recentes (o app guarda os últimos)
        const r = await api('POST', '/hevy/csv', { texto: enxugarCsv(await arquivo.text()) });
        h = guardado = { ...r, disponivel: h.disponivel };
        avisar(`Seus ${num(r.treinos.length)} treinos mais recentes estão aqui`);
        repintar();
      });
    });
  }
  ligarArquivo();
  return folha;
}

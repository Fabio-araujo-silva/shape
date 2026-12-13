// Avisos rápidos no pé da tela ("+950 ml", com Desfazer). Somem sozinhos.

let caixa = null;

function garantirCaixa() {
  if (caixa?.isConnected) return caixa;
  caixa = document.createElement('div');
  caixa.className = 'avisos';
  caixa.setAttribute('role', 'status');
  caixa.setAttribute('aria-live', 'polite');
  document.body.append(caixa);
  return caixa;
}

/**
 * avisar('Água: +950 ml', { acao: { rotulo: 'Desfazer', fn }, erro: false, tempo: 4000 })
 */
export function avisar(texto, { acao = null, erro = false, tempo = null } = {}) {
  const raiz = garantirCaixa();
  // um aviso por vez: o novo toma o lugar do antigo
  for (const velho of [...raiz.children]) velho.remove();
  const el = document.createElement('div');
  el.className = `aviso${erro ? ' erro' : ''}`;
  const span = document.createElement('span');
  span.textContent = texto;
  el.append(span);
  const sumir = () => {
    el.classList.add('saindo');
    setTimeout(() => el.remove(), 220);
  };
  if (acao) {
    const botao = document.createElement('button');
    botao.textContent = acao.rotulo;
    botao.addEventListener('click', () => {
      sumir();
      acao.fn();
    });
    el.append(botao);
  }
  raiz.append(el);
  setTimeout(sumir, tempo ?? (acao ? 5500 : erro ? 5000 : 2600));
}

/**
 * Mostra o erro de uma chamada sem derrubar a tela. Erro de programa
 * (TypeError e parentes) não é assunto de quem usa: vai pro console e a
 * pessoa lê uma frase normal.
 */
export function avisarErro(erro) {
  const interno = erro instanceof TypeError || erro instanceof ReferenceError || erro instanceof RangeError || erro instanceof SyntaxError;
  if (interno) console.error(erro);
  avisar((!interno && erro?.message) || 'Algo deu errado aqui. Tente de novo.', { erro: true });
}

/** Roda uma ação assíncrona de um botão: trava o botão, mostra o erro se houver. */
export async function comBotao(botao, fn) {
  if (botao?.disabled) return undefined;
  if (botao) botao.disabled = true;
  try {
    return await fn();
  } catch (erro) {
    avisarErro(erro);
    return undefined;
  } finally {
    if (botao?.isConnected) botao.disabled = false;
  }
}

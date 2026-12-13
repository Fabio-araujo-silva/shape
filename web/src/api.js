// Conversa com o servidor. Três modos, decididos na carga da página:
//   nuvem → /api com o token do login da vitrine (FaLogin);
//   local → /api do servidor do PC, sem login;
//   demo  → as mesmas rotas rodando dentro do navegador, com dados de mentira.

export class ErroApi extends Error {
  constructor(status, corpo) {
    super(corpo?.mensagem || corpo?.erro || `erro ${status}`);
    this.status = status;
    this.erro = corpo?.erro ?? null;
    this.corpo = corpo ?? {};
  }
}

const meta = document.querySelector('meta[name="shape-modo"]')?.content;
const pedeDemo = new URLSearchParams(location.search).has('demo');

/** 'nuvem' | 'local' | 'demo' */
export const MODO = pedeDemo ? 'demo' : meta === 'nuvem' || meta === 'local' ? meta : 'local';

const login = () => (MODO === 'nuvem' ? window.FaLogin ?? null : null);

export const conta = {
  /** Dá pra entrar? (o login.js da vitrine carregou) */
  disponivel: () => MODO !== 'nuvem' || !!login(),
  /** Tem alguém logado neste navegador? */
  logado: () => MODO !== 'nuvem' || !!login()?.usuario(),
  erroDoLogin: () => login()?.erro ?? null,
  entrar: (opcoes) => login()?.entrar(opcoes),
  sair: () => {
    if (MODO === 'nuvem') login()?.sair({ tudo: true });
    else location.href = location.pathname;
  },
};

let demo = null;
async function despacharDemo(metodo, rota, corpo, idem) {
  demo ??= import('./demo.js').then((m) => m.criarDemo());
  return (await demo)(metodo, rota, corpo, idem);
}

const novoIdem = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * api('POST', '/dia/2026-12-13/agua', { ml: 950 }) → corpo da resposta.
 * Lança ErroApi (com .status e .erro) quando o servidor recusa.
 * Toda escrita leva um `x-idem`: se a rede cair no meio e a chamada for
 * repetida, o servidor não aplica duas vezes.
 */
export async function api(metodo, rota, corpo, { idem = null } = {}) {
  const escrita = metodo !== 'GET';
  const chave = escrita ? idem ?? novoIdem() : null;
  if (MODO === 'demo') {
    const r = await despacharDemo(metodo, rota, corpo, chave);
    if (r.status >= 400) throw new ErroApi(r.status, r.corpo);
    return r.corpo;
  }
  const init = { method: metodo, headers: {} };
  if (chave) init.headers['x-idem'] = chave;
  if (corpo !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(corpo);
  }
  let resposta;
  try {
    resposta = await (login() ? login().fetch(`/api${rota}`, init) : fetch(`/api${rota}`, init));
  } catch {
    throw new ErroApi(0, { erro: 'rede', mensagem: 'Sem conexão. Confira a internet e tente de novo.' });
  }
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new ErroApi(resposta.status, dados);
  return dados;
}

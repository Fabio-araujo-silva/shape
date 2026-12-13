// Adaptador HTTP do Node: transforma (req, res) num pedido pro app.
// Serve a função da Vercel (vercel.js) e o servidor local (dev.mjs).
import { usuarioDoPedido } from './login.mjs';

const LIMITE_CORPO = 6 * 1024 * 1024; // foto do prato vem reduzida pelo navegador; 6 MB sobra

function responder(res, status, corpo, cabecalhos = {}) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  for (const [k, v] of Object.entries(cabecalhos)) res.setHeader(k, v);
  res.end(JSON.stringify(corpo));
}

function lerCorpo(req) {
  return new Promise((ok, falha) => {
    let tamanho = 0;
    const partes = [];
    req.on('data', (parte) => {
      tamanho += parte.length;
      if (tamanho > LIMITE_CORPO) {
        falha(Object.assign(new Error('grande-demais'), { status: 413 }));
        req.destroy();
      } else partes.push(parte);
    });
    req.on('end', () => {
      if (!partes.length) return ok({});
      try {
        ok(JSON.parse(Buffer.concat(partes).toString('utf8')));
      } catch {
        falha(Object.assign(new Error('json-invalido'), { status: 400 }));
      }
    });
    req.on('error', falha);
  });
}

/** O token do login tem que ter sido emitido pra ESTE endereço (aud = origem da página). */
function origemDoPedido(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return `${String(proto).split(',')[0]}://${String(host).split(',')[0]}`;
}

// As rotas /api/externo/* são chamadas por outro site (o bandejão), com uma
// chave de integração no lugar do login. Por isso aceitam qualquer origem.
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, x-idem',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-max-age': '86400',
};

/**
 * opcoes = { app, hashDaChave(texto) → Promise<string>, devEmail }
 * `devEmail` (só no servidor local) entra sem login, como essa pessoa.
 */
export function criarTratador({ app, hashDaChave, devEmail = null }) {
  return async function tratar(req, res) {
    const url = new URL(req.url, 'http://x');
    const rota = url.pathname.replace(/^\/api(?=\/|$)/, '') || '/';
    const externo = rota.startsWith('/externo/');
    const cabecalhos = externo ? CORS : {};
    try {
      if (rota === '/saude') {
        await app.repo.pronto();
        return responder(res, 200, { ok: true });
      }
      if (externo && req.method === 'OPTIONS') {
        res.statusCode = 204;
        for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
        return res.end();
      }

      let pessoa = null;
      if (externo) {
        const chave = /^Bearer\s+(shp_[\w-]{20,})$/.exec(req.headers.authorization ?? '')?.[1];
        const dona = chave ? await app.repo.pessoaDaChave(await hashDaChave(chave)) : null;
        if (!dona) return responder(res, 401, { erro: 'chave', mensagem: 'Chave do Shape ausente ou inválida. Conecte de novo pelo app.' }, cabecalhos);
        pessoa = dona.pessoa;
      } else if (devEmail) {
        pessoa = await app.repo.pessoaDoToken({ sub: `dev:${devEmail}`, email: devEmail, nome: 'Você (local)', foto: null });
      } else {
        let token;
        try {
          token = await usuarioDoPedido(req.headers.authorization, origemDoPedido(req));
        } catch {
          return responder(res, 401, { erro: 'entrar', mensagem: 'Entre com o Google pra usar o Shape.' });
        }
        pessoa = await app.repo.pessoaDoToken(token);
      }

      const corpo = req.method === 'GET' || req.method === 'DELETE' ? {} : await lerCorpo(req);
      const r = await app.despachar(
        {
          metodo: req.method,
          rota,
          consulta: Object.fromEntries(url.searchParams),
          corpo,
          idem: req.headers['x-idem'] ? String(req.headers['x-idem']).slice(0, 64) : null,
        },
        pessoa,
      );
      return responder(res, r.status, r.corpo, cabecalhos);
    } catch (erro) {
      if (erro?.status) return responder(res, erro.status, { erro: erro.message }, cabecalhos);
      console.error('[shape]', erro?.name, erro?.message);
      return responder(res, 500, { erro: 'servidor', mensagem: 'Erro no servidor.' }, cabecalhos);
    }
  };
}

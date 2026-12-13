// Conta e portão de acesso.
//
// Qualquer pessoa entra com o Google (login da vitrine), mas só usa o app quem
// o dono autorizar. Quem entra sem autorização fica "pendente" e aparece na
// lista do dono, que libera, nega ou tira o acesso.
import { Falha, ehAdmin } from '../roteador.js';

const ACESSOS = ['autorizado', 'pendente', 'negado'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function rotasDeConta(r, { admins }) {
  // Quem sou eu e posso usar? É a primeira chamada do app; pendente também chama.
  r.em(
    'GET /eu',
    async ({ pessoa, admin, acesso, repo, servicos }) => {
      const conta = { email: pessoa.email, nome: pessoa.nome, foto: pessoa.foto, admin };
      if (acesso !== 'autorizado') return { conta, acesso };
      const perfil = await repo.ler(pessoa.id, 'perfil', '');
      return {
        conta,
        acesso,
        perfil,
        recursos: {
          // a IA custa por uso: só o dono vê os botões (as rotas conferem de novo)
          foto: admin && !!servicos.ia?.foto,
          voz: admin && !!servicos.ia?.voz,
          texto: admin && !!servicos.ia?.texto,
          ofensiva: !!servicos.ofensiva,
          bandecoUrl: servicos.bandecoUrl || null,
        },
      };
    },
    { livre: true },
  );

  r.em(
    'GET /admin/pessoas',
    async ({ repo }) => {
      const pessoas = await repo.pessoas();
      return {
        pessoas: pessoas.map((p) => {
          const dono = ehAdmin(p, admins);
          return {
            email: p.email,
            nome: p.nome,
            foto: p.foto,
            dono,
            acesso: dono ? 'autorizado' : p.acesso,
            acessoEm: p.acessoEm,
            acessoPor: p.acessoPor,
            entrou: !!p.sub,
            primeiroLogin: p.primeiroLogin,
            ultimoAcesso: p.ultimoAcesso,
          };
        }),
      };
    },
    { admin: true },
  );

  // { email, acesso } — também serve pra liberar um e-mail antes de a pessoa entrar.
  r.em(
    'PUT /admin/acesso',
    async ({ corpo, pessoa, repo }) => {
      const email = String(corpo.email ?? '').trim().toLowerCase();
      if (!EMAIL.test(email) || email.length > 200) throw new Falha(400, 'E-mail inválido.');
      if (!ACESSOS.includes(corpo.acesso)) throw new Falha(400, 'Acesso inválido.');
      if (admins.has(email)) throw new Falha(400, 'O dono sempre tem acesso.');
      const p = await repo.definirAcesso(email, corpo.acesso, pessoa.email);
      return { email: p.email, acesso: p.acesso };
    },
    { admin: true },
  );
}

// Modo demonstração (?demo): as mesmas rotas do servidor rodando aqui dentro
// do navegador, em cima do repositório em memória. Nada sai da aba e nada é
// gravado; recarregar a página volta ao começo.
import { criarApp } from '../../servidor/app.js';
import { criarRepoMemoria } from '../../servidor/repo-memoria.js';
import { lerAdmins } from '../../servidor/roteador.js';

const VISITANTE = { sub: 'demo:visitante', email: 'voce@demonstracao', nome: 'Visitante', foto: null };

export async function criarDemo() {
  const repo = criarRepoMemoria();
  const app = criarApp({ repo, admins: lerAdmins(VISITANTE.email) });
  const pessoa = await repo.pessoaDoToken(VISITANTE);

  return (metodo, rotaComConsulta, corpo, idem) => {
    const [rota, consulta = ''] = rotaComConsulta.split('?');
    return app.despachar({ metodo, rota, consulta: Object.fromEntries(new URLSearchParams(consulta)), corpo: corpo ?? {}, idem }, pessoa);
  };
}

// Modo demonstração (?demo): as mesmas rotas do servidor rodando aqui dentro
// do navegador, em cima do repositório em memória e já com quatro semanas de
// diário de uma pessoa inventada. Nada sai da aba e nada é gravado; recarregar
// a página volta ao começo.
import { diaNoFuso } from '../../nucleo/datas.js';
import { criarApp } from '../../servidor/app.js';
import { criarRepoMemoria } from '../../servidor/repo-memoria.js';
import { lerAdmins } from '../../servidor/roteador.js';
import { semearDemo } from './demo-dados.js';

const VISITANTE = { sub: 'demo:visitante', email: 'voce@demonstracao', nome: 'Visitante', foto: null };

export async function criarDemo() {
  const repo = criarRepoMemoria();
  const app = criarApp({ repo, admins: lerAdmins(VISITANTE.email) });
  const pessoa = await repo.pessoaDoToken(VISITANTE);

  const despachar = (metodo, rotaComConsulta, corpo, idem) => {
    const [rota, consulta = ''] = rotaComConsulta.split('?');
    return app.despachar({ metodo, rota, consulta: Object.fromEntries(new URLSearchParams(consulta)), corpo: corpo ?? {}, idem }, pessoa);
  };

  const fuso = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
  await semearDemo(despachar, { hoje: diaNoFuso(new Date(), fuso), fuso });
  return despachar;
}

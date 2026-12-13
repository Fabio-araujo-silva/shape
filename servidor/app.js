// Monta o app: todas as rotas num roteador só. Não depende de Node nem de
// navegador (o modo demonstração importa este mesmo arquivo).
import { criarRoteador, lerAdmins } from './roteador.js';
import { rotasDaBiblioteca } from './rotas/biblioteca.js';
import { rotasDeConta } from './rotas/conta.js';
import { rotasDoDia } from './rotas/dia.js';
import { rotasDoHevy } from './rotas/hevy.js';
import { rotasDeIa } from './rotas/ia.js';
import { rotasDeIntegracao } from './rotas/integracao.js';
import { rotasDoOff } from './rotas/off.js';
import { rotasDoPerfil } from './rotas/perfil.js';

export const ADMINS_PADRAO = 'araujo.fabio@usp.br';

/**
 * opcoes = { repo, admins: Set<string>, servicos, agora }
 * → { despachar(pedido, pessoa) }
 */
export function criarApp({ repo, admins = lerAdmins(ADMINS_PADRAO), servicos = {}, agora = () => new Date() }) {
  const r = criarRoteador();
  rotasDeConta(r, { admins });
  rotasDoPerfil(r);
  rotasDoDia(r);
  rotasDaBiblioteca(r);
  rotasDeIntegracao(r);
  rotasDoHevy(r);
  rotasDoOff(r);
  rotasDeIa(r);

  return {
    repo,
    admins,
    despachar: (pedido, pessoa) => r.despachar(pedido, { repo, pessoa, admins, servicos, agora }),
  };
}

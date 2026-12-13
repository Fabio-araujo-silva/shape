// Partida do app: descobre quem é a pessoa, se ela pode usar e o que mostrar.
import { api, conta, ErroApi } from './api.js';
import { telaEntrar, telaErro, telaEspera } from './telas/entrada.js';

async function iniciar() {
  if (!conta.logado()) return telaEntrar();
  let eu;
  try {
    eu = await api('GET', '/eu');
  } catch (erro) {
    if (erro instanceof ErroApi && erro.status === 401) return telaEntrar();
    return telaErro(erro, iniciar);
  }
  if (eu.acesso !== 'autorizado') return telaEspera(eu, iniciar);
  const { abrirApp } = await import('./casca.js');
  abrirApp(eu);
}

iniciar();

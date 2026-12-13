// Partida do app: descobre quem é a pessoa, se ela pode usar e o que mostrar.
import { api, conta, ErroApi } from './api.js';
import { vigiarInstalacao } from './instalar.js';
import { telaEntrar, telaErro, telaEspera } from './telas/entrada.js';
import { ligarServiceWorker } from './versao.js';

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

vigiarInstalacao(); // o convite de instalar chega logo depois de a página carregar
ligarServiceWorker();
iniciar();

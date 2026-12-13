// Produtos de mercado (Open Food Facts): busca por nome e pelo código de barras.
import { Falha } from '../roteador.js';

export function rotasDoOff(r) {
  const cliente = (servicos) => {
    if (!servicos.off) throw new Falha(503, 'A busca de produtos não está disponível aqui.');
    return servicos.off;
  };
  const fora = () => {
    throw new Falha(502, 'A base de produtos não respondeu. Tente de novo em instantes.');
  };

  // ?q=
  r.em('GET /produtos', async ({ consulta, servicos }) => {
    const termo = String(consulta.q ?? '').trim().slice(0, 80);
    if (termo.length < 2) throw new Falha(400, 'Digite pelo menos 2 letras.');
    return { produtos: await cliente(servicos).buscar(termo).catch(fora) };
  });

  r.em('GET /produtos/:codigo', async ({ params, servicos }) => {
    if (!/^\d{8,14}$/.test(params.codigo)) throw new Falha(400, 'Código de barras inválido.');
    const produto = await cliente(servicos).porCodigo(params.codigo).catch(fora);
    if (!produto) throw new Falha(404, 'Não achei esse produto. Cadastre com os números do rótulo.', { erro: 'sem-produto' });
    return { produto };
  });
}

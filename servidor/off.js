// Cliente do Open Food Facts: produto pelo código de barras e busca por nome.
// É uma base pública e gratuita; o pedido não leva nada da pessoa, só o termo
// buscado ou o código lido.
import { produtoDoOff } from '../nucleo/off.js';

const CAMPOS = 'code,product_name,product_name_pt,brands,nutriments,serving_quantity,serving_size,quantity';

export function criarClienteOff(buscar = globalThis.fetch) {
  async function pedir(url) {
    const r = await buscar(url, { headers: { accept: 'application/json', 'user-agent': 'ShapeDiario/1.0' }, signal: AbortSignal.timeout(12_000) });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`open food facts ${r.status}`);
    return r.json();
  }
  return {
    async porCodigo(codigo) {
      const j = await pedir(`https://world.openfoodfacts.org/api/v2/product/${codigo}.json?fields=${CAMPOS}`);
      return j?.product ? produtoDoOff({ code: codigo, ...j.product }) : null;
    },
    async buscar(termo) {
      const j = await pedir(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(termo)}&langs=pt&page_size=24&fields=${CAMPOS}`);
      const vistos = new Set();
      return (j?.hits ?? []).map(produtoDoOff).filter((p) => p && !vistos.has(p.ref) && vistos.add(p.ref)).slice(0, 20);
    },
  };
}

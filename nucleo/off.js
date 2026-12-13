// Open Food Facts (base aberta de produtos de mercado): tradução de um produto
// pro formato dos alimentos do app. Os números vêm do rótulo, por 100 g ou 100 ml.

const numero = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
const arred = (v) => Math.round(v * 10) / 10;

/** "xx:Tirol" ou "Nestlé, Moça" → "Tirol" / "Nestlé" */
function marcaDe(brands) {
  const primeira = Array.isArray(brands) ? brands[0] : String(brands ?? '').split(',')[0];
  const limpa = String(primeira ?? '').replace(/^[a-z]{2}:/, '').replace(/-/g, ' ').trim();
  return limpa ? limpa.replace(/^./, (c) => c.toUpperCase()).slice(0, 80) : null;
}

/**
 * → { ref: 'off:789…', n, marca, k, p, c, g, f, codigo, medidas, liquido } ou null
 * quando o produto não tem nome ou não tem as calorias por 100 g (sem isso não serve pro diário).
 */
export function produtoDoOff(p) {
  if (!p || typeof p !== 'object') return null;
  const codigo = String(p.code ?? '').replace(/\D/g, '');
  const n = String(p.product_name_pt || p.product_name || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const nut = p.nutriments ?? {};
  let k = numero(nut['energy-kcal_100g']);
  // alguns produtos só têm a energia em kJ
  if (k == null && numero(nut.energy_100g) != null) k = numero(nut.energy_100g) / 4.184;
  if (!codigo || !n || k == null || k > 950) return null;
  const item = {
    ref: `off:${codigo}`,
    n,
    marca: marcaDe(p.brands),
    k: Math.round(k),
    p: arred(Math.min(100, numero(nut.proteins_100g) ?? 0)),
    c: arred(Math.min(100, numero(nut.carbohydrates_100g) ?? 0)),
    g: arred(Math.min(100, numero(nut.fat_100g) ?? 0)),
    f: arred(Math.min(100, numero(nut.fiber_100g) ?? 0)),
    codigo,
  };
  const texto = `${p.serving_size ?? ''} ${p.quantity ?? ''}`.toLowerCase();
  if (/\d\s*(ml|l)\b/.test(texto) && !/\d\s*g\b/.test(String(p.serving_size ?? '').toLowerCase())) item.liquido = true;
  const porcao = numero(p.serving_quantity);
  if (porcao && porcao > 0 && porcao <= 2000) item.medidas = [{ nome: `porção (${String(p.serving_size ?? `${porcao} g`).trim().slice(0, 24)})`, g: porcao }];
  return item;
}

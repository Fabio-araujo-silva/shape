// Composição corporal: IMC, percentual de gordura (BF) e massas.
// BF aqui é sempre fração: 0.27 = 27%.

const arred = (n, casas = 0) => Math.round(n * 10 ** casas) / 10 ** casas;
const limitar = (n, min, max) => Math.min(max, Math.max(min, n));

export function imc(pesoKg, alturaCm) {
  const m = alturaCm / 100;
  return pesoKg / (m * m);
}

/**
 * Deurenberg (1991): estima o BF só com IMC, idade e sexo. É a estimativa mais
 * fraca (erra pra cima em quem tem muito músculo), usada só quando não há medida.
 */
export function bfDeurenberg({ sexo, pesoKg, alturaCm, idade }) {
  const pct = 1.2 * imc(pesoKg, alturaCm) + 0.23 * idade - 10.8 * (sexo === 'f' ? 0 : 1) - 5.4;
  return limitar(pct / 100, 0.03, 0.6);
}

/**
 * Marinha dos EUA (Hodgdon & Beckett): fita métrica na cintura e no pescoço
 * (e no quadril, pra mulheres). Medidas em centímetros.
 */
export function bfMarinha({ sexo, alturaCm, cinturaCm, pescocoCm, quadrilCm }) {
  if (!(alturaCm > 0) || !(cinturaCm > 0) || !(pescocoCm > 0)) return null;
  let pct;
  if (sexo === 'f') {
    if (!(quadrilCm > 0) || cinturaCm + quadrilCm - pescocoCm <= 0) return null;
    pct = 495 / (1.29579 - 0.35004 * Math.log10(cinturaCm + quadrilCm - pescocoCm) + 0.221 * Math.log10(alturaCm)) - 450;
  } else {
    if (cinturaCm - pescocoCm <= 0) return null;
    pct = 495 / (1.0324 - 0.19077 * Math.log10(cinturaCm - pescocoCm) + 0.15456 * Math.log10(alturaCm)) - 450;
  }
  return Number.isFinite(pct) ? limitar(pct / 100, 0.03, 0.6) : null;
}

/**
 * Leva um BF medido num peso pra outro peso, supondo que `fracaoGordura` do
 * que mudou é gordura (0,75 é o típico de quem emagrece treinando força e
 * comendo proteína; o resto é água e um pouco de massa magra).
 */
export function projetarBf(bf, pesoDaMedida, pesoAtual, fracaoGordura = 0.75) {
  if (!(pesoAtual > 0) || !(pesoDaMedida > 0)) return bf;
  const gordura = bf * pesoDaMedida + (pesoAtual - pesoDaMedida) * fracaoGordura;
  return limitar(gordura / pesoAtual, 0.03, 0.6);
}

/** Faixas do American Council on Exercise. */
export function faixaDeBf(bf, sexo) {
  const pct = bf * 100;
  const cortes = sexo === 'f' ? [14, 21, 25, 32] : [6, 14, 18, 25];
  const nomes = ['essencial', 'atleta', 'em forma', 'na média', 'acima'];
  const i = cortes.findIndex((c) => pct < c);
  return nomes[i === -1 ? 4 : i];
}

/**
 * O BF que o app mostra, com a origem. `medidas` = [{ dia, pesoKg?, cinturaCm?,
 * pescocoCm?, quadrilCm?, bf? }] em qualquer ordem; `dia` limita até quando olhar.
 *
 * Ordem de confiança:
 *   1. BF medido (bioimpedância, adipômetro, DEXA) — e levado até o peso de
 *      hoje se a pessoa se pesou depois;
 *   2. fita métrica (Marinha), idem;
 *   3. estimativa pelo IMC.
 */
export function composicao({ perfil, medidas = [], dia = null, idade = null }) {
  const usadas = medidas.filter((m) => m && (!dia || m.dia <= dia)).sort((a, b) => (a.dia < b.dia ? -1 : 1));
  const ultimaCom = (campo) => usadas.findLast((m) => m[campo] > 0) ?? null;
  const peso = ultimaCom('pesoKg');
  if (!peso || !(perfil?.alturaCm > 0)) return null;
  const pesoKg = peso.pesoKg;
  const sexo = perfil.sexo === 'f' ? 'f' : 'm';

  let bf = null;
  let metodo = null;
  let medidoEm = null;
  let projetado = false;

  const pesoEm = (d) => usadas.findLast((m) => m.pesoKg > 0 && m.dia <= d)?.pesoKg ?? usadas.find((m) => m.pesoKg > 0)?.pesoKg ?? pesoKg;

  const manual = ultimaCom('bf');
  const fita = usadas.findLast((m) => m.cinturaCm > 0 && m.pescocoCm > 0 && (sexo !== 'f' || m.quadrilCm > 0)) ?? null;
  const daFita = fita ? bfMarinha({ sexo, alturaCm: perfil.alturaCm, ...fita }) : null;

  // entre uma medida direta e uma de fita, vale a mais recente
  if (manual && (!fita || daFita == null || manual.dia >= fita.dia)) {
    bf = manual.bf;
    metodo = 'medido';
    medidoEm = manual.dia;
  } else if (daFita != null) {
    bf = daFita;
    metodo = 'fita';
    medidoEm = fita.dia;
  }

  if (bf != null) {
    const pesoDaMedida = pesoEm(medidoEm);
    if (Math.abs(pesoDaMedida - pesoKg) >= 0.05) {
      bf = projetarBf(bf, pesoDaMedida, pesoKg);
      projetado = true;
    }
  } else if (idade != null) {
    bf = bfDeurenberg({ sexo, pesoKg, alturaCm: perfil.alturaCm, idade });
    metodo = 'estimado';
  }

  const massaGorda = bf != null ? pesoKg * bf : null;
  return {
    pesoKg,
    pesoEm: peso.dia,
    alturaCm: perfil.alturaCm,
    sexo,
    imc: arred(imc(pesoKg, perfil.alturaCm), 1),
    bf,
    metodo, // 'medido' | 'fita' | 'estimado' | null
    medidoEm,
    projetado,
    faixa: bf != null ? faixaDeBf(bf, sexo) : null,
    massaGorda: massaGorda != null ? arred(massaGorda, 1) : null,
    massaMagra: massaGorda != null ? arred(pesoKg - massaGorda, 1) : null,
  };
}

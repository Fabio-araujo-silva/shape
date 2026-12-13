// Dias do diário são textos "AAAA-MM-DD" no fuso da pessoa. Contas com dias
// passam por UTC ao meio-dia pra nunca tropeçar em horário de verão.

const FORMATO = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12-13" é um dia que existe? (2026-02-30 não é) */
export function ehDia(texto) {
  if (typeof texto !== 'string' || !FORMATO.test(texto)) return false;
  const [a, m, d] = texto.split('-').map(Number);
  const data = new Date(Date.UTC(a, m - 1, d));
  return data.getUTCFullYear() === a && data.getUTCMonth() === m - 1 && data.getUTCDate() === d;
}

const meioDia = (dia) => {
  const [a, m, d] = dia.split('-').map(Number);
  return Date.UTC(a, m - 1, d, 12);
};

const texto = (ms) => new Date(ms).toISOString().slice(0, 10);

/** O dia de hoje (ou de `data`) num fuso: diaNoFuso(new Date(), 'America/Sao_Paulo'). */
export function diaNoFuso(data = new Date(), fuso = 'America/Sao_Paulo') {
  try {
    // o formato sueco já sai como AAAA-MM-DD
    return new Intl.DateTimeFormat('sv-SE', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(data);
  } catch {
    return texto(data.getTime());
  }
}

/** A hora cheia (0–23) num fuso. */
export function horaNoFuso(data = new Date(), fuso = 'America/Sao_Paulo') {
  try {
    return Number(new Intl.DateTimeFormat('en-GB', { timeZone: fuso, hour: '2-digit', hourCycle: 'h23' }).format(data));
  } catch {
    return data.getUTCHours();
  }
}

export const somarDias = (dia, n) => texto(meioDia(dia) + n * 86_400_000);

/** Quantos dias de `de` até `ate` (negativo se `ate` vem antes). */
export const diasEntre = (de, ate) => Math.round((meioDia(ate) - meioDia(de)) / 86_400_000);

/** Todos os dias de `de` a `ate`, inclusive. */
export function intervalo(de, ate) {
  const dias = [];
  for (let d = de; d <= ate && dias.length < 800; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

/** 0 = domingo … 6 = sábado */
export const diaDaSemana = (dia) => new Date(meioDia(dia)).getUTCDay();

/** Idade em anos completos no dia dado. */
export function idadeEm(nascimento, dia) {
  if (!ehDia(nascimento) || !ehDia(dia)) return null;
  const [an, mn, dn] = nascimento.split('-').map(Number);
  const [a, m, d] = dia.split('-').map(Number);
  return a - an - (m < mn || (m === mn && d < dn) ? 1 : 0);
}

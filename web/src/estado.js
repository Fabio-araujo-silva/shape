// O estado do app num lugar só: quem é a pessoa, o perfil, o dia aberto e o
// que o servidor disse desse dia. As telas assinam e se repintam.
import { diaNoFuso } from '../../nucleo/datas.js';
import { api } from './api.js';

export const loja = {
  eu: null, // { conta, recursos }
  perfil: null,
  hoje: null, // 'AAAA-MM-DD' no fuso da pessoa
  dia: null, // o dia aberto
  estado: null, // { dia, doc, resumo, corpo } do dia aberto (null enquanto carrega)
  falha: null, // erro da última carga do dia
};

const ouvintes = new Set();
const porDia = new Map(); // o que já veio do servidor, pra trocar de dia sem piscar

export function assinar(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

function publicar() {
  for (const fn of [...ouvintes]) fn(loja);
}

export const fusoDoAparelho = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
export const fuso = () => loja.perfil?.fuso || fusoDoAparelho();

export function iniciarLoja(eu) {
  loja.eu = { conta: eu.conta, recursos: eu.recursos ?? {} };
  loja.perfil = eu.perfil ?? null;
  loja.hoje = diaNoFuso(new Date(), fuso());
  loja.dia = loja.hoje;
}

/** A meia-noite passa com o app aberto: "hoje" precisa andar. */
export function conferirHoje() {
  const agora = diaNoFuso(new Date(), fuso());
  if (agora === loja.hoje) return false;
  const estavaEmHoje = loja.dia === loja.hoje;
  loja.hoje = agora;
  if (estavaEmHoje) irPara(agora);
  else publicar();
  return true;
}

/** Abre um dia: mostra na hora o que já tinha em memória e confere com o servidor. */
export async function irPara(dia) {
  loja.dia = dia;
  loja.estado = porDia.get(dia) ?? null;
  loja.falha = null;
  publicar();
  try {
    const estado = await api('GET', `/dia/${dia}`);
    porDia.set(dia, estado);
    if (loja.dia === dia) {
      loja.estado = estado;
      publicar();
    }
  } catch (erro) {
    if (loja.dia === dia && !loja.estado) {
      loja.falha = erro;
      publicar();
    }
  }
}

export const recarregar = () => irPara(loja.dia);

/** Guarda o estado de um dia que voltou de uma escrita. */
export function receberDia(estado) {
  if (!estado?.dia || !estado.doc) return;
  porDia.set(estado.dia, estado);
  if (loja.dia === estado.dia) {
    loja.estado = estado;
    publicar();
  }
}

/**
 * Uma escrita no dia aberto. `otimista(estado)` (opcional) muda a tela antes
 * de o servidor responder; se der erro, volta ao que era e relança.
 */
export async function mudarDia(metodo, caminho, corpo, { otimista = null, dia = loja.dia } = {}) {
  const antes = porDia.get(dia) ?? null;
  if (otimista && antes && loja.dia === dia) {
    const copia = structuredClone(antes);
    otimista(copia);
    loja.estado = copia;
    publicar();
  }
  try {
    const estado = await api(metodo, `/dia/${dia}${caminho}`, corpo);
    receberDia(estado);
    return estado;
  } catch (erro) {
    if (otimista && loja.dia === dia) {
      loja.estado = antes;
      publicar();
    }
    throw erro;
  }
}

export async function salvarPerfil(mudancas) {
  const { perfil } = await api('PUT', '/perfil', mudancas);
  loja.perfil = perfil;
  // metas e ajustes mudam o resumo de todos os dias
  porDia.clear();
  await irPara(loja.dia);
  return perfil;
}

/** O peso ou o BF mudou: os resumos guardados ficaram velhos. */
export function esquecerDias() {
  porDia.clear();
  return irPara(loja.dia);
}

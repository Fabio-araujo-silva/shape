// Criptografia pelo Web Crypto (existe igual no Node 22 e no navegador).
const te = new TextEncoder();
const td = new TextDecoder();

const hex = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64 = (texto) => Uint8Array.from(atob(texto.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function sha256Hex(texto) {
  return hex(await crypto.subtle.digest('SHA-256', te.encode(texto)));
}

/** Chave de integração: "shp_" + 32 bytes aleatórios. No banco fica só o SHA-256 dela. */
export function gerarChave(prefixo = 'shp_') {
  return prefixo + b64(crypto.getRandomValues(new Uint8Array(32)));
}

export function gerarId() {
  return b64(crypto.getRandomValues(new Uint8Array(9)));
}

async function chaveAes(segredo) {
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', te.encode(segredo)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** Cifra um texto curto (a chave da API do Hevy da pessoa) com AES-GCM. → "iv.dados" */
export async function cifrar(texto, segredo) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const dados = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chaveAes(segredo), te.encode(texto));
  return `${b64(iv)}.${b64(dados)}`;
}

export async function decifrar(cifrado, segredo) {
  const [iv, dados] = String(cifrado).split('.');
  return td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(iv) }, await chaveAes(segredo), deB64(dados)));
}

// Ícones em SVG de traço, desenhados numa grade 24×24. Entram nos modelos como
// HTML de confiança: icone('agua').
import { cru } from './dom.js';

const TRACOS = {
  hoje: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/>',
  diario: '<rect x="4.5" y="3.5" width="15" height="17" rx="2.5"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  corpo: '<circle cx="12" cy="5" r="2.2"/><path d="M6.5 9.5c1.6-.9 3.4-1.3 5.5-1.3s3.9.4 5.5 1.3"/><path d="M9.2 9v5.2L8.5 21M14.8 9v5.2l.7 6.8M9.2 14.2h5.6"/>',
  menu: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  agua: '<path d="M12 3.5c3.2 3.8 5.5 6.9 5.5 10a5.5 5.5 0 0 1-11 0c0-3.1 2.3-6.2 5.5-10Z"/>',
  fogo: '<path d="M12 3c.6 3-1.8 4.6-3.1 6.6A6.3 6.3 0 0 0 12 20.5a6.3 6.3 0 0 0 4.6-10.6c-.5 1.2-1.1 1.9-2 2.3.3-3.3-.6-6.6-2.6-9.2Z"/>',
  camera: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.4-2.2h6.2L16.5 7h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z"/><circle cx="12" cy="12.8" r="3.3"/>',
  microfone: '<rect x="9" y="3.5" width="6" height="10.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
  codigo: '<path d="M4 6v12M7.5 6v12M11 6v12M14 6v12M17 6v12M20 6v12"/>',
  busca: '<circle cx="11" cy="11" r="6.2"/><path d="m15.8 15.8 4.2 4.2"/>',
  raio: '<path d="M13 3 5.5 13.5H11L10 21l8-11h-5.5Z"/>',
  voltar: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  avancar: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  fechar: '<path d="m6 6 12 12M18 6 6 18"/>',
  lixo: '<path d="M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7"/>',
  editar: '<path d="M4.5 19.5 5.6 15 16 4.6a1.9 1.9 0 0 1 2.7 0l.7.7a1.9 1.9 0 0 1 0 2.7L9 18.4Z"/>',
  certo: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  passos: '<path d="M8.5 4c1.7 0 2.7 1.6 2.7 4.2 0 1.7-.5 3-.5 4.3H6.8c-.6-1.7-1.3-3-1.3-4.7C5.5 5.6 6.8 4 8.5 4Z"/><path d="M6.9 15h3.8v1.3a1.9 1.9 0 0 1-3.8 0Z"/><path d="M15.5 8c1.7 0 3 1.6 3 3.8 0 1.7-.7 3-1.3 4.7h-3.9c0-1.3-.5-2.6-.5-4.3 0-2.6 1-4.2 2.7-4.2Z"/><path d="M13.3 19h3.8v.3a1.9 1.9 0 0 1-3.8 0Z"/>',
  escada: '<path d="M4 19.5h4v-4h4v-4h4v-4h4"/>',
  halter: '<path d="M6.5 8v8M3.5 10v4M17.5 8v8M20.5 10v4M6.5 12h11"/>',
  balanca: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8 9.5a5.5 5.5 0 0 1 8 0M12 9.5l1.5-2"/>',
  regua: '<rect x="3.5" y="8" width="17" height="8" rx="1.5"/><path d="M7.5 8v3M11 8v4M14.5 8v3M18 8v4"/>',
  meta: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".6"/>',
  pessoa: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.7-3.5 3.5-5.5 7-5.5s6.3 2 7 5.5"/>',
  cadeado: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  ligar: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  sair: '<path d="M14 4.5h3.5A1.5 1.5 0 0 1 19 6v12a1.5 1.5 0 0 1-1.5 1.5H14M10.5 8 6.5 12l4 4M6.5 12H15"/>',
  relogio: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  desfazer: '<path d="M8 5 4 9l4 4"/><path d="M4 9h9.5a5.5 5.5 0 0 1 0 11H9"/>',
  copiar: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 5.5v-.5a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 5v8A1.5 1.5 0 0 0 6 14.5h.5"/>',
  prato: '<path d="M6 3.5V8a2.5 2.5 0 0 0 5 0V3.5M8.5 3.5v17"/><path d="M17.5 20.5v-17C15.3 4.8 14 7.4 14 10.8V13h3.5"/>',
  estrela: '<path d="m12 4 2.4 5 5.4.7-4 3.8 1 5.4L12 16.3 7.2 18.9l1-5.4-4-3.8 5.4-.7Z"/>',
  alerta: '<path d="M12 4 3 19.5h18Z"/><path d="M12 10v4.5M12 17v.3"/>',
  seta: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  grafico: '<path d="M4 19.5h16M7 16v-5M11 16V7.5M15 16v-3.5M19 16V5"/>',
  arquivo: '<path d="M7 3.5h7l4.5 4.5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z"/><path d="M14 3.5V8h4.5M9 13h6M9 16.5h4"/>',
  imagem: '<rect x="4" y="5" width="16" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m5.5 17 4.2-4 3 2.6 2.8-2.8 3 3.2"/>',
  parar: '<rect x="7" y="7" width="10" height="10" rx="2.2" fill="currentColor"/>',
  compartilhar: '<path d="M12 14.5V3.5M8 7l4-3.5L16 7"/><path d="M8.5 10.5H7A1.5 1.5 0 0 0 5.5 12v7A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-1.5"/>',
  celular: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M12 6.5v6M9.5 10l2.5 2.5 2.5-2.5M10.5 17.5h3"/>',
};

/** icone('agua') ou icone('agua', 20) */
export function icone(nome, tamanho = 22) {
  const d = TRACOS[nome];
  if (!d) return cru('');
  return cru(
    `<svg class="icone" width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`,
  );
}

/** O "G" do Google, nas cores da marca (botão de entrar). */
export const GOOGLE = cru(
  '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"/></svg>',
);

/** A marca: um S feito de duas curvas, como um torso de perfil. */
export const MARCA = cru(
  '<svg class="marca" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true"><rect width="48" height="48" rx="13" fill="#c8f560"/><path d="M31.5 15.5c-2.2-2.3-5.2-3.3-8.3-3-4.2.4-7.2 3-7.2 6.5 0 8 16.5 3.5 16.5 11.5 0 3.6-3.3 6.3-7.8 6.5-3.5.2-6.9-1.2-9.2-3.7" fill="none" stroke="#11140a" stroke-width="4.2" stroke-linecap="round"/></svg>',
);

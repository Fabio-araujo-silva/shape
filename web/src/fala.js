// Ditado pelo próprio navegador (Web Speech API): a fala vira texto sem passar
// pelo nosso servidor. É a reserva da voz quando o servidor não tem (ou perdeu)
// a transcrição. Não existe em todo navegador: o Firefox, por exemplo, não tem.

export const classeDoDitado = () => (typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null);
export const temDitado = () => !!classeDoDitado();

/**
 * Junta os pedaços que o reconhecedor devolve num texto só.
 * O Chrome do Android, no modo contínuo, repete em cada pedaço tudo o que já
 * foi dito ("dois", "dois ovos", "dois ovos mexidos"): aí vale o mais completo.
 */
export function juntarFala(pedacos) {
  let texto = '';
  for (const bruto of pedacos) {
    const t = String(bruto ?? '').replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (!texto || t.toLowerCase().startsWith(texto.toLowerCase())) texto = t;
    else texto = `${texto} ${t}`;
  }
  return texto;
}

const ERROS = {
  'not-allowed': 'bloqueado',
  'service-not-allowed': 'bloqueado',
  'audio-capture': 'sem-microfone',
  network: 'rede',
  'no-speech': 'nada',
};

/**
 * Começa a ouvir. → { parar(), cancelar() }
 *   aoTexto(texto)  a cada pedaço entendido (o texto inteiro até ali)
 *   aoFim(texto)    acabou com alguma coisa dita (a pessoa parou, ou o navegador encerrou no silêncio)
 *   aoErro(tipo)    acabou sem nada: 'bloqueado' | 'sem-microfone' | 'rede' | 'nada' | 'falhou'
 * Lança se o navegador não deixar nem começar.
 */
export function ouvir({ Classe = classeDoDitado(), idioma = 'pt-BR', aoTexto, aoFim, aoErro }) {
  const rec = new Classe();
  rec.lang = idioma;
  rec.continuous = true; // uma pausa pra pensar não encerra
  rec.interimResults = true; // o texto aparece enquanto a pessoa fala
  rec.maxAlternatives = 1;

  let texto = '';
  let erro = null;
  let acabou = false;

  rec.onresult = (evento) => {
    const pedacos = [];
    for (let i = 0; i < evento.results.length; i++) pedacos.push(evento.results[i]?.[0]?.transcript);
    texto = juntarFala(pedacos);
    aoTexto?.(texto);
  };
  rec.onerror = (evento) => {
    if (evento.error !== 'aborted') erro = ERROS[evento.error] ?? 'falhou';
  };
  rec.onend = () => {
    if (acabou) return;
    acabou = true;
    // o que já foi entendido vale mesmo se o serviço caiu no fim
    if (texto.length >= 2) aoFim?.(texto);
    else aoErro?.(erro ?? 'nada');
  };
  rec.start();

  return {
    /** A pessoa terminou: fecha o que falta e chama aoFim/aoErro. */
    parar: () => {
      try {
        rec.stop();
      } catch {
        // já tinha parado
      }
    },
    /** Larga tudo sem chamar ninguém (a folha fechou). */
    cancelar: () => {
      acabou = true;
      try {
        rec.abort();
      } catch {
        // já tinha parado
      }
    },
  };
}

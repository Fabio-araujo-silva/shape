// Cliente da Ofensiva (o app de hábitos): manda pra lá os totais de um dia do
// diário. É de servidor pra servidor, com um segredo que os dois apps conhecem
// (SHAPE_OFENSIVA_SEGREDO aqui, OFENSIVA_SHAPE_SEGREDO lá).
//
// Daqui só saem os totais. É a Ofensiva que decide em que hábito cada número
// cai e o que fazer quando a pessoa também marcou alguma coisa direto nela.

const PRAZO_MS = 8000;

/** Os totais de um dia no formato que a Ofensiva recebe. `estado` = o que as rotas do dia devolvem. */
export function totaisDoDia(estado) {
  const doc = estado.doc ?? {};
  const treinos = Array.isArray(doc.treinos) ? doc.treinos : [];
  const r = estado.resumo ?? {};
  const consumido = r.consumido ?? {};
  return {
    kcal: Math.round(consumido.kcal ?? 0),
    // a aba Dieta da Ofensiva mostra o dia inteiro: macros, quanto o corpo gastou e a meta do dia
    macros: { p: Math.round(consumido.p ?? 0), c: Math.round(consumido.c ?? 0), g: Math.round(consumido.g ?? 0) },
    gasto: r.gasto?.total != null ? Math.round(r.gasto.total) : null,
    meta: r.disponivel != null ? Math.round(r.disponivel) : null,
    ml: Math.round(doc.aguaMl || 0),
    passos: Math.round(doc.passos || 0),
    andares: Math.round(doc.andares || 0),
    treino: { feito: treinos.length > 0, nomes: treinos.map((t) => String(t.nome ?? '')).filter(Boolean).slice(0, 8) },
  };
}

/** opcoes = { url, segredo, buscar? } → { enviar(pessoa, estado) } */
export function criarClienteOfensiva({ url, segredo, buscar = (...a) => fetch(...a) }) {
  const endereco = `${String(url).replace(/\/+$/, '')}/api/integracao/shape`;

  return {
    /**
     * Manda o dia da pessoa. → { ok, mudou, habitos: [{ nome, valor }] }
     * Lança um erro com `.status` (e `.erro`) se a Ofensiva recusar ou não responder.
     */
    async enviar(pessoa, estado) {
      const corpo = {
        email: pessoa.email,
        dia: estado.dia,
        // a hora da última mudança do dia: se dois envios chegarem fora de ordem, o mais velho é ignorado lá
        em: Date.parse(estado.doc?.mudouEm ?? '') || Date.now(),
        ...totaisDoDia(estado),
      };
      let resposta;
      try {
        resposta = await buscar(endereco, {
          method: 'POST',
          headers: { authorization: `Bearer ${segredo}`, 'content-type': 'application/json', 'user-agent': 'ShapeDiario/1.0' },
          body: JSON.stringify(corpo),
          signal: AbortSignal.timeout(PRAZO_MS),
        });
      } catch {
        throw Object.assign(new Error('A Ofensiva não respondeu.'), { status: 504, erro: 'sem-resposta' });
      }
      const json = await resposta.json().catch(() => ({}));
      if (!resposta.ok) throw Object.assign(new Error('A Ofensiva recusou o envio.'), { status: resposta.status, erro: json?.erro ?? null });
      return { ok: true, mudou: json.mudou === true, habitos: Array.isArray(json.habitos) ? json.habitos : [], motivo: json.motivo ?? null };
    },
  };
}

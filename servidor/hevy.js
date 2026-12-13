// Cliente da API pública do Hevy (v1). A chave é de cada pessoa (Hevy Pro →
// Configurações → Desenvolvedor) e vai no cabeçalho `api-key`.
// Limite deles: 1.000 pedidos a cada 5 minutos por IP; aqui uma sincronização usa ~10.

export class ErroHevy extends Error {
  constructor(tipo, mensagem) {
    super(mensagem);
    this.tipo = tipo; // 'chave' | 'limite' | 'fora' | 'falha'
  }
}

export function criarClienteHevy(buscar = globalThis.fetch, base = 'https://api.hevyapp.com') {
  async function pedir(chave, caminho) {
    let r;
    try {
      r = await buscar(base + caminho, { headers: { 'api-key': chave, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    } catch {
      throw new ErroHevy('fora', 'Não deu pra falar com o Hevy agora. Tente de novo daqui a pouco.');
    }
    if (r.status === 401 || r.status === 403) throw new ErroHevy('chave', 'O Hevy recusou essa chave. Confira se copiou inteira (a chave da API exige o Hevy Pro).');
    if (r.status === 429) throw new ErroHevy('limite', 'O Hevy pediu pra esperar um pouco (muitos pedidos). Tente de novo em 5 minutos.');
    if (!r.ok) throw new ErroHevy('falha', `O Hevy respondeu com erro (${r.status}).`);
    return r.json();
  }

  /** Lê a primeira página, descobre quantas são e busca o resto junto. */
  async function paginas(chave, caminho, campo, tamanho, maximo) {
    const primeira = await pedir(chave, `${caminho}?page=1&pageSize=${tamanho}`);
    const total = Math.min(maximo, Number(primeira.page_count) || 1);
    const resto = await Promise.all(Array.from({ length: Math.max(0, total - 1) }, (_, i) => pedir(chave, `${caminho}?page=${i + 2}&pageSize=${tamanho}`)));
    return [primeira, ...resto].flatMap((p) => p[campo] ?? []);
  }

  return {
    usuario: async (chave) => {
      const r = await pedir(chave, '/v1/user/info');
      return r.data ?? r;
    },
    rotinas: (chave) => paginas(chave, '/v1/routines', 'routines', 10, 8),
    treinos: (chave, maximoDePaginas = 4) => paginas(chave, '/v1/workouts', 'workouts', 10, maximoDePaginas),
    modelos: (chave) => paginas(chave, '/v1/exercise_templates', 'exercise_templates', 100, 15),
    medidas: (chave) => paginas(chave, '/v1/body_measurements', 'body_measurements', 10, 3),
  };
}

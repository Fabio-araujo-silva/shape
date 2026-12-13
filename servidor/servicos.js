// Serviços de fora (IA, Hevy, ofensiva), montados a partir das variáveis de
// ambiente. O que não estiver configurado fica `null` e o app esconde o botão.
//
// Aqui só se LÊ o nome das variáveis; valor de segredo nunca entra no código.

export function criarServicos(env = {}) {
  return {
    /** Segredo do próprio app: cifra a chave do Hevy de cada pessoa no banco. */
    segredo: env.SHAPE_SEGREDO || null,
    ia: null,
    ofensiva: null,
  };
}

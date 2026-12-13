# Shape

Diário de comida, água e gasto do dia, com o seu corpo em 3D.

No ar em **https://shape-fabio-araujo.vercel.app** (entra com o Google; o uso é por convite, o dono libera cada conta).

## O que é

- **Diário por refeição**, no jeito de quem já usou contador de calorias: meta − alimentos + exercício = o que resta.
- **Água** em um toque (o copo é do tamanho da sua garrafa).
- **Gasto do dia** com a conta aberta: basal, digestão, passos, escadas e treino.
- **Corpo em 3D** gerado por código a partir da sua altura, peso e percentual de gordura, com os músculos do treino acesos.
- **Treinos do Hevy**: importa as rotinas e os treinos, você marca o do dia e o app calcula o gasto.
- **IA pra registrar sem digitar**: foto do prato ou voz.
- **Conversa com outros apps**: recebe o prato montado no bandejão e manda calorias, água e cardio pra ofensiva.

## Rodar no computador

```bash
npm install
npm run dev        # http://localhost:4343, sem login, dados em dados-locais/
npm test
```

## Como é feito

| Pasta | O que tem |
| --- | --- |
| `nucleo/` | contas puras (energia, composição corporal, diário), usadas no servidor e no navegador |
| `servidor/` | rotas, portão de acesso e os dois repositórios de dados (memória e Postgres) |
| `web/` | o app (JavaScript sem framework, empacotado com esbuild) e o corpo em 3D (three.js) |
| `scripts/` | build do site e da versão da Vercel |
| `testes/` | `node --test` |

Publicação: push na `main` → a Vercel roda `npm run build:vercel`.

## Licença

MIT. Tabela de alimentos: TACO 4ª edição (NEPA/UNICAMP).

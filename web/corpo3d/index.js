// Corpo humano em 3D com ativação muscular — entrada do módulo.
//
//   const corpo = await criarCorpo3D(container, { sexo: 'm', alturaCm: 176, pesoKg: 82, bf: 0.2 });
//   corpo.definirAtivacoes({ chest: 0.9, triceps: 0.6, shoulders: 0.4 });
//   corpo.mostrar('costas');
//
// A forma do corpo vem de corpo.js/malha.js (JavaScript puro); aqui ficam o three, a luz,
// as cores, o giro com o dedo e o toque nos músculos. Só há desenho quando algo muda.

import { BufferAttribute, BufferGeometry, Mesh, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, ShaderMaterial, Sphere, Vector2, Vector3, WebGLRenderer } from 'three';
import { ALTURA_BASE, GRUPOS, corpoEmPassos, normalizarPessoa } from './corpo.js';
import { SEM_GRUPO } from './malha.js';
import { COR_BASE, corDaAtivacao, paraLinear, rampa } from './cores.js';

export { GRUPOS, corDaAtivacao };

const N_GRUPOS = GRUPOS.length;
const INDICE = Object.fromEntries(GRUPOS.map((g, i) => [g.id, i]));

const CAMPO_DE_VISAO = 21; // graus, vertical: lente longa, quase sem distorção
const RAIO_DE_REFERENCIA = 0.54; // alcance lateral (mãos) de um corpo grande, no espaço de 1,80 m
const DURACAO_COR = 480; // ms da transição de cores
const DURACAO_REALCE = 220;
const ATRITO = 320; // ms: tempo em que a inércia do giro cai a 1/e
const GIRO_SOZINHO = 0.00042; // rad/ms
const ORCAMENTO = 9; // ms de geração de malha por fatia, para não travar a tela

let temWebGL = null;
/** Diz se o navegador consegue criar um contexto WebGL 2 (o contexto de teste é solto na hora). */
export function suportaWebGL() {
  if (temWebGL !== null) return temWebGL;
  try {
    const tela = document.createElement('canvas');
    const gl = tela.getContext('webgl2');
    if (gl) {
      const perder = gl.getExtension('WEBGL_lose_context');
      if (perder) perder.loseContext();
    }
    temWebGL = !!gl;
  } catch {
    temWebGL = false;
  }
  return temWebGL;
}

const VERTICE = /* glsl */ `
attribute vec4 calor;   // cor da ativação, linear e já multiplicada pela cobertura (a)
attribute vec2 efeito;  // x = brilho próprio, y = realce do grupo destacado
attribute float oclusao;
varying vec3 vNormal;
varying vec3 vPonto;
varying vec4 vCalor;
varying vec3 vEfeito;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalMatrix * normal;
  vPonto = mv.xyz;
  vCalor = calor;
  vEfeito = vec3(efeito, oclusao);
  gl_Position = projectionMatrix * mv;
}`;

const FRAGMENTO = /* glsl */ `
uniform vec3 uBase;
varying vec3 vNormal;
varying vec3 vPonto;
varying vec4 vCalor;
varying vec3 vEfeito;

// luzes fixas em relação à câmera: o corpo gira debaixo delas, como numa mesa giratória
const vec3 LUZ = vec3(-0.47, 0.53, 0.705);       // principal, do alto à esquerda
const vec3 CONTRA = vec3(0.62, 0.22, -0.75);     // contorno frio, por trás à direita
const vec3 CONTRA2 = vec3(-0.70, 0.05, -0.71);   // contorno fraco, por trás à esquerda

void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(-vPonto);
  float oc = vEfeito.z;
  float nv = clamp(dot(n, v), 0.0, 1.0);

  // principal suave: a luz "dá a volta" um pouco na forma, sem sombra dura
  float nl = dot(n, LUZ);
  float dif = clamp(nl * 0.58 + 0.42, 0.0, 1.0);
  dif *= dif;

  // ambiente: céu frio em cima, chão escuro embaixo; a oclusão fecha as dobras
  vec3 amb = mix(vec3(0.135, 0.15, 0.195), vec3(0.34, 0.39, 0.50), n.y * 0.5 + 0.5);
  vec3 luz = amb * mix(0.30, 1.0, oc) + vec3(1.0, 0.965, 0.92) * (dif * 1.25 * mix(0.62, 1.0, oc));

  // contorno frio por trás
  float borda = 1.0 - nv;
  borda = borda * borda * borda;
  float tras = clamp(dot(n, CONTRA) * 0.7 + 0.45, 0.0, 1.0) + 0.35 * clamp(dot(n, CONTRA2) * 0.7 + 0.3, 0.0, 1.0);
  vec3 contorno = vec3(0.42, 0.66, 1.0) * (borda * tras * 0.9 * mix(0.5, 1.0, oc));

  // brilho largo e fraco: superfície fosca
  vec3 h = normalize(LUZ + v);
  float esp = pow(max(dot(n, h), 0.0), 18.0) * 0.11 * mix(0.4, 1.0, oc);

  vec3 albedo = uBase * (1.0 - vCalor.a) + vCalor.rgb;
  vec3 cor = albedo * luz + vec3(esp) + contorno * (1.0 - 0.6 * vCalor.a);

  // calor: parte da cor não depende da luz (continua legível na sombra); o topo da rampa brilha
  cor += vCalor.rgb * (0.22 + 0.5 * vEfeito.x) * mix(0.75, 1.0, oc);
  cor += vCalor.rgb * (borda * vEfeito.x * 0.9);

  // grupo destacado: clareia e ganha um contorno
  float r = vEfeito.y;
  cor = mix(cor, cor * 1.38 + vec3(0.075, 0.09, 0.115), r);
  cor += vec3(0.55, 0.75, 1.0) * (borda * r * 0.7);

  // curva de tom suave + gama
  cor = cor / (1.0 + 0.28 * cor);
  gl_FragColor = vec4(pow(cor, vec3(0.4545)), 1.0);
}`;

const SOMBRA_FRAG = /* glsl */ `
varying vec2 vUv;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.15, d);
  gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * 0.38);
}`;
const SOMBRA_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// pausa curta entre fatias da geração (tarefa imediata, sem o piso de 4 ms do setTimeout)
let canal = null;
const fila = [];
function pausa() {
  if (!canal) {
    canal = new MessageChannel();
    canal.port1.onmessage = () => {
      const f = fila.shift();
      if (f) f();
    };
  }
  return new Promise((ok) => {
    fila.push(ok);
    canal.port2.postMessage(0);
  });
}

const facil = (t) => t * t * (3 - 2 * t);
/** O ângulo equivalente a `a` (a menos de voltas inteiras) que fica mais perto de `b`. */
const voltaCurta = (a, b) => a + Math.round((b - a) / (2 * Math.PI)) * 2 * Math.PI;

/**
 * Cria o corpo 3D dentro de `container` (o canvas ocupa o container inteiro, fundo transparente).
 * @param {HTMLElement} container
 * @param {object} [opcoes]
 * @param {'m'|'f'} [opcoes.sexo='m']
 * @param {number} [opcoes.alturaCm=175]
 * @param {number} [opcoes.pesoKg=75]
 * @param {number} [opcoes.bf] fração de gordura corporal (0,27 = 27%; um valor acima de 1 é lido como
 *   porcentagem). Sem o dado: 0,20 no homem e 0,28 na mulher
 * @param {Object<string, number>} [opcoes.ativacoes] ativação 0..1 por id de grupo
 * @param {boolean} [opcoes.interativo=true] arrastar para girar e tocar nos músculos
 * @param {boolean} [opcoes.girarSozinho=false] gira devagar enquanto ninguém mexe
 * @param {number} [opcoes.angulo=0] giro inicial em graus (0 = de frente, 180 = de costas)
 * @returns {Promise<object>} instância com atualizarCorpo, definirAtivacoes, mostrar, aoTocar, destacar,
 *   girarSozinho, redimensionar, destruir e info (cada um documentado junto do código, mais abaixo)
 * @throws {Error} se não houver WebGL
 */
export async function criarCorpo3D(container, opcoes = {}) {
  if (!container || !container.appendChild) throw new Error('criarCorpo3D: container inválido');
  if (!suportaWebGL()) throw new Error('criarCorpo3D: WebGL indisponível neste navegador');

  const interativo = opcoes.interativo !== false;
  let girarSozinho = !!opcoes.girarSozinho;
  const passo = opcoes.passo ?? 0.0125;

  let renderizador;
  try {
    renderizador = new WebGLRenderer({ alpha: true, antialias: opcoes.suavizar !== false, powerPreference: 'default' });
  } catch (erro) {
    throw new Error('criarCorpo3D: não foi possível iniciar o WebGL', { cause: erro });
  }
  renderizador.setClearColor(0x000000, 0);
  const tela = renderizador.domElement;
  tela.style.cssText = `display:block;width:100%;height:100%;touch-action:pan-y;outline:none;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;${interativo ? 'cursor:grab;' : ''}`;
  tela.setAttribute('role', 'img');
  tela.setAttribute('aria-label', 'Corpo em 3D com os músculos trabalhados em destaque');
  container.appendChild(tela);

  const cena = new Scene();
  const camera = new PerspectiveCamera(CAMPO_DE_VISAO, 1, 0.5, 20);
  const material = new ShaderMaterial({
    vertexShader: VERTICE,
    fragmentShader: FRAGMENTO,
    uniforms: { uBase: { value: new Vector3(paraLinear(COR_BASE[0]), paraLinear(COR_BASE[1]), paraLinear(COR_BASE[2])).multiplyScalar(1.55) } },
  });
  let geometria = new BufferGeometry();
  const corpo = new Mesh(geometria, material);
  corpo.frustumCulled = false;
  corpo.visible = false;
  cena.add(corpo);

  // sombra de contato no chão
  const sombra = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ vertexShader: SOMBRA_VERT, fragmentShader: SOMBRA_FRAG, transparent: true, depthWrite: false }));
  sombra.rotation.x = -Math.PI / 2;
  sombra.position.y = 0.002;
  sombra.renderOrder = -1;
  cena.add(sombra);

  // ── estado ──
  let destruido = false;
  let pessoa = normalizarPessoa(opcoes);
  let malha = null; // última malha gerada (grupos e pesos por vértice ficam aqui)
  let msGeracao = 0;
  let geracoes = 0;
  let largura = 0;
  let altura = 0;
  let raioCorpo = 0.5;

  let angulo = ((+opcoes.angulo || 0) * Math.PI) / 180; // giro em torno do eixo vertical (0 = de frente)
  let velocidade = 0; // rad/ms (inércia)
  let anguloAlvo = null; // giro pedido por mostrar()
  let arrasto = null;

  const ativ = new Float32Array(N_GRUPOS); // ativações mostradas agora
  const ativDe = new Float32Array(N_GRUPOS);
  const ativPara = new Float32Array(N_GRUPOS);
  let tCor = 1; // 0..1 da transição de cores
  const realce = new Float32Array(N_GRUPOS);
  let grupoDestacado = -1;
  let realcando = false;

  let ouvinteDeToque = null;
  let quadros = 0;
  let rafId = 0;
  let sujo = true;
  let ultimoQuadro = 0;
  let naTela = true;

  // ── desenho sob demanda ──
  function pedirQuadro() {
    sujo = true;
    agendar();
  }
  function agendar() {
    if (rafId || destruido || !naTela || document.hidden || !largura || !altura) return;
    rafId = requestAnimationFrame(quadro);
  }
  function haAnimacao() {
    return (!arrasto && Math.abs(velocidade) > 0) || anguloAlvo !== null || tCor < 1 || realcando || (girarSozinho && !arrasto);
  }
  function quadro(agora) {
    rafId = 0;
    // pausado (aba oculta ou canvas fora da tela) entre o pedido e o quadro: não desenha nem
    // avança nada; quem retoma é o observador, quando a tela volta a aparecer
    if (!naTela || document.hidden) {
      ultimoQuadro = 0;
      return;
    }
    const dt = ultimoQuadro ? Math.min(64, agora - ultimoQuadro) : 16;
    const animando = avancar(dt);
    if (sujo || animando) desenhar();
    if (haAnimacao()) {
      ultimoQuadro = agora;
      agendar();
    } else {
      ultimoQuadro = 0;
    }
  }
  function desenhar() {
    if (!largura || !altura || destruido) return;
    corpo.rotation.y = angulo;
    renderizador.render(cena, camera);
    quadros++;
    sujo = false;
  }

  /** Avança as animações em dt ms; devolve true se algo mudou na imagem. */
  function avancar(dt) {
    let mudou = false;
    if (anguloAlvo !== null) {
      const falta = anguloAlvo - angulo;
      if (Math.abs(falta) < 0.0015) {
        angulo = anguloAlvo;
        anguloAlvo = null;
      } else {
        angulo += falta * (1 - Math.exp(-dt / 130));
      }
      mudou = true;
    } else if (!arrasto && velocidade !== 0) {
      angulo += velocidade * dt;
      velocidade *= Math.exp(-dt / ATRITO);
      if (Math.abs(velocidade) < 0.00004) velocidade = 0;
      mudou = true;
    } else if (girarSozinho && !arrasto) {
      angulo += GIRO_SOZINHO * dt;
      mudou = true;
    }
    let recolorir = false;
    if (tCor < 1) {
      tCor = Math.min(1, tCor + dt / DURACAO_COR);
      const f = facil(tCor);
      for (let g = 0; g < N_GRUPOS; g++) ativ[g] = ativDe[g] + (ativPara[g] - ativDe[g]) * f;
      recolorir = true;
    }
    if (realcando) {
      realcando = false;
      const passoR = dt / DURACAO_REALCE;
      for (let g = 0; g < N_GRUPOS; g++) {
        const alvo = g === grupoDestacado ? 1 : 0;
        if (realce[g] === alvo) continue;
        realce[g] = alvo > realce[g] ? Math.min(alvo, realce[g] + passoR) : Math.max(alvo, realce[g] - passoR);
        if (realce[g] !== alvo) realcando = true;
      }
      recolorir = true;
    }
    if (recolorir) {
      pintar();
      mudou = true;
    }
    return mudou;
  }

  // ── cores dos vértices ──
  const corDoGrupo = new Float32Array(N_GRUPOS * 5); // r, g, b (pré-multiplicados), cobertura, brilho
  function pintar() {
    if (!malha) return;
    for (let g = 0; g < N_GRUPOS; g++) {
      const { cor, mistura, brilho } = rampa(ativ[g]);
      corDoGrupo[5 * g] = cor[0] * mistura;
      corDoGrupo[5 * g + 1] = cor[1] * mistura;
      corDoGrupo[5 * g + 2] = cor[2] * mistura;
      corDoGrupo[5 * g + 3] = mistura;
      corDoGrupo[5 * g + 4] = brilho * mistura;
    }
    const { grupos, pesos, vertices } = malha;
    const calor = geometria.attributes.calor;
    const efeito = geometria.attributes.efeito;
    const c = calor.array;
    const e = efeito.array;
    for (let n = 0; n < vertices; n++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let br = 0;
      let re = 0;
      for (let q = 3 * n; q < 3 * n + 3; q++) {
        const grupo = grupos[q];
        if (grupo === SEM_GRUPO) break;
        const w = pesos[q] / 255;
        const o = 5 * grupo;
        r += w * corDoGrupo[o];
        g += w * corDoGrupo[o + 1];
        b += w * corDoGrupo[o + 2];
        a += w * corDoGrupo[o + 3];
        br += w * corDoGrupo[o + 4];
        re += w * realce[grupo];
      }
      c[4 * n] = r;
      c[4 * n + 1] = g;
      c[4 * n + 2] = b;
      c[4 * n + 3] = a;
      e[2 * n] = br;
      e[2 * n + 1] = re;
    }
    calor.needsUpdate = true;
    efeito.needsUpdate = true;
  }

  // ── malha ──
  function aplicarMalha(nova) {
    malha = nova;
    const antiga = geometria;
    geometria = new BufferGeometry();
    const n = nova.vertices;
    geometria.setAttribute('position', new BufferAttribute(nova.posicoes, 3));
    geometria.setAttribute('normal', new BufferAttribute(nova.normais, 3));
    geometria.setAttribute('oclusao', new BufferAttribute(nova.oclusao, 1, true));
    geometria.setAttribute('calor', new BufferAttribute(new Float32Array(4 * n), 4));
    geometria.setAttribute('efeito', new BufferAttribute(new Float32Array(2 * n), 2));
    geometria.setIndex(new BufferAttribute(n < 65536 ? new Uint16Array(nova.indices) : nova.indices, 1));
    const { min, max, raio } = nova.limites;
    geometria.boundingSphere = new Sphere(new Vector3(0, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2), Math.hypot(raio, (max[1] - min[1]) / 2) + 0.05);
    corpo.geometry = geometria;
    corpo.visible = true;
    antiga.dispose();
    raioCorpo = raio;
    sombra.scale.set(2.3 * raio, 1.5 * raio, 1);
    pintar();
    enquadrar();
    pedirQuadro();
  }

  /** Fila de um lugar só: pedidos seguidos viram uma geração com os dados mais recentes. */
  let pendente = null;
  let gerando = false;
  let esperando = [];
  function pedirMalha(dados) {
    pendente = dados;
    return new Promise((ok, falha) => {
      esperando.push([ok, falha]);
      if (!gerando) gerar();
    });
  }
  async function gerar() {
    gerando = true;
    try {
      while (pendente && !destruido) {
        const alvo = pendente;
        const quem = esperando;
        pendente = null;
        esperando = [];
        try {
          const t0 = performance.now();
          const it = corpoEmPassos(alvo, { passo });
          let fatia = performance.now();
          let r = it.next();
          while (!r.done) {
            if (performance.now() - fatia > ORCAMENTO) {
              await pausa();
              if (destruido) break;
              fatia = performance.now();
            }
            r = it.next();
          }
          if (!destruido && r.done) {
            msGeracao = performance.now() - t0;
            geracoes++;
            pessoa = alvo;
            aplicarMalha(r.value);
          }
          for (const [ok] of quem) ok();
        } catch (erro) {
          for (const [, falha] of quem) falha(erro);
        }
      }
    } finally {
      gerando = false;
      for (const [ok] of esperando) ok();
      esperando = [];
    }
  }

  // ── câmera e tamanho ──
  function enquadrar() {
    if (!largura || !altura) return;
    const aspecto = largura / altura;
    const tg = Math.tan((CAMPO_DE_VISAO * Math.PI) / 360);
    const meiaAltura = (ALTURA_BASE / 2) * 1.07;
    // a largura reservada não acompanha corpos mais estreitos que a referência: assim, num
    // container alto e estreito, quem emagrece não "cresce" na tela — a escala fica a mesma
    const meiaLargura = Math.max(raioCorpo, RAIO_DE_REFERENCIA) * 1.06;
    const dist = Math.max(meiaAltura / tg + 0.15, meiaLargura / (tg * aspecto) + 0.05);
    camera.aspect = aspecto;
    camera.near = Math.max(0.1, dist - 1.5);
    camera.far = dist + 1.5;
    camera.position.set(0, ALTURA_BASE * 0.5 + 0.02, dist);
    camera.lookAt(0, ALTURA_BASE * 0.5 - 0.005, 0);
    camera.updateProjectionMatrix();
  }
  function redimensionar() {
    if (destruido) return;
    const l = container.clientWidth;
    const a = container.clientHeight;
    const razao = Math.min(2, window.devicePixelRatio || 1);
    if (l === largura && a === altura && razao === renderizador.getPixelRatio()) return;
    largura = l;
    altura = a;
    if (!l || !a) return;
    renderizador.setPixelRatio(razao);
    renderizador.setSize(l, a, false);
    enquadrar();
    // mudar o tamanho apaga o canvas: redesenha já, antes da próxima pintura da página
    if (malha && naTela && !document.hidden) desenhar();
    else sujo = true;
  }

  // ── giro com o dedo e toque ──
  const raio = new Raycaster();
  const ponteiro = new Vector2();
  const local = new Vector3();

  function grupoNoPonto(clienteX, clienteY) {
    if (!malha) return null;
    const caixa = tela.getBoundingClientRect();
    if (!caixa.width || !caixa.height) return null;
    ponteiro.set(((clienteX - caixa.left) / caixa.width) * 2 - 1, -((clienteY - caixa.top) / caixa.height) * 2 + 1);
    corpo.rotation.y = angulo;
    corpo.updateMatrixWorld();
    raio.setFromCamera(ponteiro, camera);
    const toque = raio.intersectObject(corpo, false)[0];
    if (!toque || !toque.face) return null;
    // vértice do triângulo mais perto do ponto tocado → grupo dominante dele
    local.copy(toque.point);
    corpo.worldToLocal(local);
    const p = malha.posicoes;
    let melhor = -1;
    let menor = Infinity;
    for (const v of [toque.face.a, toque.face.b, toque.face.c]) {
      const d = (p[3 * v] - local.x) ** 2 + (p[3 * v + 1] - local.y) ** 2 + (p[3 * v + 2] - local.z) ** 2;
      if (d < menor) {
        menor = d;
        melhor = v;
      }
    }
    const g = malha.grupos[3 * melhor];
    if (g === SEM_GRUPO) return null;
    const w = malha.pesos;
    const neutro = 255 - w[3 * melhor] - w[3 * melhor + 1] - w[3 * melhor + 2];
    return w[3 * melhor] >= neutro ? GRUPOS[g].id : null;
  }

  function aoBaixar(ev) {
    if (arrasto || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    arrasto = { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, x: ev.clientX, t0: ev.timeStamp, moveu: false, amostras: [[ev.timeStamp, angulo]] };
    velocidade = 0;
    anguloAlvo = null;
    try {
      tela.setPointerCapture(ev.pointerId);
    } catch {
      /* ponteiro já solto */
    }
    tela.style.cursor = 'grabbing';
  }
  function aoMover(ev) {
    if (!arrasto || ev.pointerId !== arrasto.id) return;
    if (Math.abs(ev.clientX - arrasto.x0) > 6 || Math.abs(ev.clientY - arrasto.y0) > 6) arrasto.moveu = true;
    // uma largura inteira de arrasto = pouco mais de meia volta
    angulo += ((ev.clientX - arrasto.x) / Math.max(120, largura)) * 3.9;
    arrasto.x = ev.clientX;
    arrasto.amostras.push([ev.timeStamp, angulo]);
    if (arrasto.amostras.length > 6) arrasto.amostras.shift();
    pedirQuadro();
  }
  function soltar(ev, cancelado) {
    if (!arrasto || ev.pointerId !== arrasto.id) return;
    const a = arrasto;
    arrasto = null;
    tela.style.cursor = 'grab';
    if (cancelado) return;
    if (!a.moveu && ev.timeStamp - a.t0 < 500) {
      if (ouvinteDeToque) ouvinteDeToque({ grupo: grupoNoPonto(ev.clientX, ev.clientY) });
      return;
    }
    // inércia: velocidade média dos últimos ~100 ms de arrasto
    const ultima = a.amostras[a.amostras.length - 1];
    const antiga = a.amostras.find((s) => ultima[0] - s[0] <= 110) || ultima;
    const dt = ultima[0] - antiga[0];
    if (dt > 8 && ev.timeStamp - ultima[0] < 80) {
      velocidade = Math.max(-0.02, Math.min(0.02, (ultima[1] - antiga[1]) / dt));
      agendar();
    }
  }
  const aoSoltar = (ev) => soltar(ev, false);
  const aoCancelar = (ev) => soltar(ev, true);
  if (interativo) {
    tela.addEventListener('pointerdown', aoBaixar);
    tela.addEventListener('pointermove', aoMover);
    tela.addEventListener('pointerup', aoSoltar);
    tela.addEventListener('pointercancel', aoCancelar);
  }

  // ── observadores: tamanho, visibilidade na tela e na aba ──
  const obsTamanho = new ResizeObserver(redimensionar);
  obsTamanho.observe(container);
  const obsTela = new IntersectionObserver((entradas) => {
    naTela = entradas[entradas.length - 1].isIntersecting;
    if (naTela && (sujo || haAnimacao())) agendar();
  });
  obsTela.observe(tela);
  const aoMudarAba = () => {
    if (!document.hidden && (sujo || haAnimacao())) agendar();
  };
  document.addEventListener('visibilitychange', aoMudarAba);
  const aoPerderContexto = (ev) => ev.preventDefault();
  const aoRecuperarContexto = () => pedirQuadro();
  tela.addEventListener('webglcontextlost', aoPerderContexto);
  tela.addEventListener('webglcontextrestored', aoRecuperarContexto);

  // ── instância ──
  const instancia = {
    /**
     * Muda os dados do corpo e regera a malha. Chamadas seguidas são agrupadas.
     * @param {{sexo?: 'm'|'f', alturaCm?: number, pesoKg?: number, bf?: number}} dados
     * @returns {Promise<void>} resolve quando a malha com esses dados (ou mais novos) está na tela
     */
    atualizarCorpo(dados = {}) {
      if (destruido) return Promise.resolve();
      const base = pendente || pessoa;
      const novo = { ...base };
      // só entram os campos que vieram de fato (um campo undefined/null mantém o valor atual)
      for (const campo of ['sexo', 'alturaCm', 'pesoKg', 'bf']) if (dados[campo] != null) novo[campo] = dados[campo];
      const alvo = normalizarPessoa(novo);
      if (malha && !gerando && alvo.sexo === base.sexo && alvo.alturaCm === base.alturaCm && alvo.pesoKg === base.pesoKg && alvo.bf === base.bf) return Promise.resolve();
      return pedirMalha(alvo);
    },
    /**
     * Define a ativação (0..1) de cada grupo; grupos ausentes vão a 0.
     * @param {Object<string, number>} mapa ex.: { chest: 0.8, triceps: 0.5 }
     * @param {{animar?: boolean}} [o]
     */
    definirAtivacoes(mapa = {}, { animar = true } = {}) {
      for (let g = 0; g < N_GRUPOS; g++) {
        const v = +mapa[GRUPOS[g].id];
        ativDe[g] = ativ[g];
        ativPara[g] = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
      }
      if (animar && malha) {
        tCor = 0;
        agendar();
      } else {
        ativ.set(ativPara);
        tCor = 1;
        pintar();
        pedirQuadro();
      }
    },
    /** Gira suavemente para a vista de frente ou de costas. */
    mostrar(vista) {
      const alvo = vista === 'costas' ? Math.PI : 0;
      anguloAlvo = voltaCurta(alvo, angulo);
      velocidade = 0;
      agendar();
    },
    /** Registra quem é avisado quando a pessoa toca no corpo: fn({ grupo }) — grupo é o id ou null. */
    aoTocar(fn) {
      ouvinteDeToque = typeof fn === 'function' ? fn : null;
    },
    /** Realça um grupo (id) ou tira o realce (null). */
    destacar(grupo) {
      const g = grupo == null ? -1 : (INDICE[grupo] ?? -1);
      if (g === grupoDestacado) return;
      grupoDestacado = g;
      realcando = true;
      agendar();
    },
    /** Relê o tamanho do container (também acontece sozinho, por ResizeObserver). */
    redimensionar,
    /** Solta a GPU, os ouvintes e os observadores, e tira o canvas da página. */
    destruir() {
      if (destruido) return;
      destruido = true;
      if (rafId) cancelAnimationFrame(rafId);
      obsTamanho.disconnect();
      obsTela.disconnect();
      document.removeEventListener('visibilitychange', aoMudarAba);
      tela.removeEventListener('pointerdown', aoBaixar);
      tela.removeEventListener('pointermove', aoMover);
      tela.removeEventListener('pointerup', aoSoltar);
      tela.removeEventListener('pointercancel', aoCancelar);
      tela.removeEventListener('webglcontextlost', aoPerderContexto);
      tela.removeEventListener('webglcontextrestored', aoRecuperarContexto);
      ouvinteDeToque = null;
      geometria.dispose();
      material.dispose();
      sombra.geometry.dispose();
      sombra.material.dispose();
      renderizador.dispose();
      renderizador.forceContextLoss();
      tela.remove();
      malha = null;
    },
    /** Liga ou desliga o giro automático. */
    girarSozinho(ligado) {
      girarSozinho = !!ligado;
      agendar();
    },
    /** Números para diagnóstico (bancada de teste). */
    get info() {
      return {
        pessoa: { ...pessoa },
        vertices: malha ? malha.vertices : 0,
        triangulos: malha ? malha.triangulos : 0,
        msGeracao,
        geracoes,
        tempos: malha ? { ...malha.tempos } : null,
        medidas: malha ? { ...malha.medidas } : null,
        quadros,
        angulo,
        parado: !rafId && !haAnimacao(),
      };
    },
  };

  redimensionar();
  await pedirMalha(pessoa);
  if (opcoes.ativacoes) instancia.definirAtivacoes(opcoes.ativacoes, { animar: false });
  if (!destruido && largura && altura) desenhar();
  return instancia;
}

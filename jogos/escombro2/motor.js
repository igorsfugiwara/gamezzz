/**
 * Motor de render do ESCOMBRO 2.0: cena, câmera diagonal de cima, luzes,
 * pós-processamento (泛光 + cor) e qualidade automática.
 *
 * Unidade: 1 = 1 metro. X para a direita, Z para perto da câmera, Y para cima.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { ambiente, espelhar, espelho } from './acabamento.js';

export const M = {
  renderer: null, scene: null, cam: null, composer: null, bloom: null, grade: null,
  sol: null, hemi: null, w: 1, h: 1, retrato: false,
  /** Qualidade: 2 alta, 1 média, 0 baixa. */
  q: 2, prEscala: 1, tempo: 0,
  luzes: [], fontesLuz: [],
};

const PARAMS = new URLSearchParams(location.search);

export function iniciarMotor(canvas) {
  let r;
  try {
    r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  } catch (e) {
    return false;
  }
  if (!r.capabilities.isWebGL2) return false;
  M.renderer = r;
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;

  const fino = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || Math.min(innerWidth, innerHeight) < 560;
  M.q = PARAMS.has('q') ? Number(PARAMS.get('q')) : fino ? 1 : 2;

  const s = new THREE.Scene();
  M.scene = s;
  s.background = new THREE.Color('#120d1f');
  s.fog = new THREE.FogExp2('#1a1430', 0.028);

  M.cam = new THREE.PerspectiveCamera(36, 1, 0.3, 160);

  M.hemi = new THREE.HemisphereLight('#7c6cc4', '#2a1f2c', 1.15);
  s.add(M.hemi);
  const sol = new THREE.DirectionalLight('#b9c6ff', 1.6);
  sol.castShadow = true;
  sol.shadow.mapSize.set(M.q >= 2 ? 2048 : 1024, M.q >= 2 ? 2048 : 1024);
  const sc = sol.shadow.camera;
  sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 60;
  sol.shadow.bias = -0.0004;
  sol.shadow.normalBias = 0.03;
  s.add(sol, sol.target);
  M.sol = sol;

  // Pool de luzes pontuais: cada quadro vão para as fontes mais perto da câmera.
  const n = M.q >= 2 ? 10 : M.q === 1 ? 6 : 4;
  for (let i = 0; i < n; i++) {
    const l = new THREE.PointLight('#ffffff', 0, 8, 2);
    s.add(l);
    M.luzes.push(l);
  }

  ambiente(r);
  espelho.ligar(M.q >= 2);
  montarComposer();
  redimensionar();
  addEventListener('resize', redimensionar);
  return true;
}

const GRADE = {
  uniforms: {
    tDiffuse: { value: null },
    uT: { value: 0 },
    uVig: { value: 0.62 },
    uFlash: { value: 0 },
    uDano: { value: 0 },
    uLento: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uT, uVig, uFlash, uDano, uLento; uniform vec2 uRes; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - .5;
      float r2 = dot(c,c);
      vec2 off = c * (uLento*0.006 + uDano*0.004); // sem separação de cor fixa: a borda fica limpa
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + off).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - off).b;
      // Cor: sombra puxa pro roxo, luz pro amarelo (o mesmo hue shift dos sprites da Fita).
      float l = dot(col, vec3(.299,.587,.114));
      col = mix(col, col * vec3(.86,.8,1.18) + vec3(.012,0.,.03), smoothstep(.45,.0,l));
      col = mix(col, col * vec3(1.08,1.02,.9), smoothstep(.35,1.2,l));
      // Contraste leve
      col = mix(vec3(l), col, 1.12);
      // Câmera lenta da esquiva perfeita: dessatura e esfria.
      col = mix(col, vec3(l)*vec3(.82,.92,1.12), uLento*.55);
      col += uFlash;
      // Dano: borda vermelha.
      col = mix(col, vec3(.55,.03,.08), uDano * smoothstep(.12,.42,r2) * .8);
      col *= 1. - uVig * smoothstep(.16,.62,r2);
      col += (h(vUv*uRes + fract(uT*7.)) - .5) * .035;
      gl_FragColor = vec4(col,1.);
    }`,
};

function montarComposer() {
  const r = M.renderer;
  const alvo = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: M.q >= 2 ? 4 : 0 });
  const comp = new EffectComposer(r, alvo);
  comp.addPass(new RenderPass(M.scene, M.cam));
  M.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.55, 0.92);
  M.bloom.enabled = M.q >= 1;
  comp.addPass(M.bloom);
  comp.addPass(new OutputPass());
  M.grade = new ShaderPass(GRADE);
  comp.addPass(M.grade);
  M.composer = comp;
}

export function redimensionar() {
  const w = innerWidth, h = innerHeight;
  M.w = w; M.h = h;
  M.retrato = h > w * 1.1;
  const orc = M.q >= 2 ? 2.4e6 : M.q === 1 ? 1.25e6 : 0.7e6;
  const pr = Math.min(devicePixelRatio || 1, M.q >= 2 ? 1.75 : 1.4, Math.sqrt(orc / (w * h))) * M.prEscala;
  M.renderer.setPixelRatio(pr);
  M.renderer.setSize(w, h, false);
  M.composer.setPixelRatio(pr);
  M.composer.setSize(w, h);
  M.cam.aspect = w / h;
  M.cam.fov = M.retrato ? 52 : w / h < 1.4 ? 42 : 36;
  M.cam.updateProjectionMatrix();
  M.grade.uniforms.uRes.value.set(w * pr, h * pr);
}

// ─── Câmera diagonal com coleira ──────────────────────────

const camAlvo = new THREE.Vector3();
const camOlho = new THREE.Vector3();
let tremor = 0, tremorT = 0;
export const camCfg = { dist: 10.5, pitch: 0.92, yaw: 0, foco: new THREE.Vector3(), zoom: 1, solto: 0 };

export function tremer(f) { tremor = Math.max(tremor, f); }

/** Põe a câmera olhando para `foco` (já suavizado por quem chama). */
export function posicionarCamera(dt) {
  const c = camCfg;
  const d = c.dist * c.zoom * (M.retrato ? 1.18 : 1);
  const p = c.pitch;
  camAlvo.copy(c.foco);
  camOlho.set(
    camAlvo.x + Math.sin(c.yaw) * Math.cos(p) * d,
    camAlvo.y + Math.sin(p) * d,
    camAlvo.z + Math.cos(c.yaw) * Math.cos(p) * d,
  );
  tremorT += dt;
  if (tremor > 0) {
    const k = tremor * tremor * 0.35;
    camOlho.x += Math.sin(tremorT * 61) * k;
    camOlho.y += Math.sin(tremorT * 47 + 1) * k * 0.6;
    camAlvo.x += Math.sin(tremorT * 53 + 2) * k * 0.5;
    tremor = Math.max(0, tremor - dt * 2.4);
  }
  M.cam.position.copy(camOlho);
  M.cam.lookAt(camAlvo);
  // Sombra do "luar" acompanha o foco.
  M.sol.position.set(camAlvo.x - 7, camAlvo.y + 16, camAlvo.z + 5);
  M.sol.target.position.copy(camAlvo);
}

// ─── Luzes pontuais: as N fontes mais perto do foco ───────

/** fonte: { p: Vector3, cor: Color, i: intensidade, r: alcance, pisca?: fn(t) } */
export function registrarLuz(f) { M.fontesLuz.push(f); return f; }
export function limparLuzes() { M.fontesLuz.length = 0; }

const tmpArr = [];
function escolherLuzes(t) {
  const foco = camCfg.foco;
  tmpArr.length = 0;
  for (const f of M.fontesLuz) {
    if (f.vivo === false) continue;
    f._d = f.p.distanceToSquared(foco) - (f.prio || 0);
    tmpArr.push(f);
  }
  tmpArr.sort((a, b) => a._d - b._d);
  for (let i = 0; i < M.luzes.length; i++) {
    const l = M.luzes[i], f = tmpArr[i];
    if (!f) { l.intensity = 0; continue; }
    l.position.copy(f.p);
    l.color.copy(f.cor);
    l.distance = f.r;
    l.intensity = f.i * (f.pisca ? f.pisca(t) : 1);
  }
}

// ─── Qualidade automática ─────────────────────────────────

let medT = 0, medN = 0, medAcum = 0, travado = PARAMS.has('q') || PARAMS.has('aq');
function autoQualidade(dt) {
  if (travado) return;
  medT += dt; medN++; medAcum += dt;
  if (medT < 2.5) return;
  const fps = medN / medAcum;
  medT = 0; medN = 0; medAcum = 0;
  if (fps < 40) {
    if (espelho.ligado) { M.semEspelho = true; espelho.ligar(false); } // o mais caro sai primeiro
    else if (M.prEscala > 0.72) { M.prEscala -= 0.14; redimensionar(); }
    else if (M.renderer.shadowMap.enabled && M.q > 0) { M.renderer.shadowMap.enabled = false; M.sol.castShadow = false; }
    else if (M.bloom.enabled) M.bloom.enabled = false;
    else travado = true;
  }
}

export function renderizar(dt, t) {
  M.tempo = t;
  escolherLuzes(t);
  M.grade.uniforms.uT.value = t;
  autoQualidade(dt);
  espelhar(M.renderer, M.scene, M.cam, M.grade.uniforms.uRes.value.x, M.grade.uniforms.uRes.value.y, t);
  M.composer.render(dt);
}

export { THREE };

/**
 * Acabamento do ESCOMBRO 2.0: o que tira a cara de plástico do cenário.
 *
 * Só mexe no cenário (rua, calçada, fachada). O material dos bonecos vem de
 * matToon, em boneco3d.js, e fica exatamente como está lá.
 *
 *  1. relevo   (normal map)    tirado do próprio desenho da textura
 *  2. brilho   (roughness map) idem: sujo é fosco, liso brilha
 *  3. ambiente (PMREM)         noite de São Paulo para as superfícies refletirem
 *  4. poça                     no espaço do mundo, então não repete como azulejo
 *  5. espelho  (planar)        a poça mostra o letreiro, o poste e a briga
 *
 * Desligar para comparar: ?ac=0 na URL. Só o espelho: ?espelho=0
 */
import * as THREE from 'three';

const PARAMS = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const LIGADO = PARAMS.get('ac') !== '0';
const QUER_ESPELHO = LIGADO && PARAMS.get('espelho') !== '0';

// ─── 1 e 2. Relevo e brilho a partir da textura de cor ────

const cache = new WeakMap();

/** Média móvel nos dois eixos, dando a volta na borda (a textura repete). */
function borrar(a, w, h, r) {
  const b = new Float32Array(w * h), c = new Float32Array(w * h), n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += a[y * w + ((k + w) % w)];
    for (let x = 0; x < w; x++) { b[y * w + x] = s / n; s += a[y * w + ((x + r + 1) % w)] - a[y * w + ((x - r + w) % w)]; }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += b[((k + h) % h) * w + x];
    for (let y = 0; y < h; y++) { c[y * w + x] = s / n; s += b[((y + r + 1) % h) * w + x] - b[((y - r + h) % h) * w + x]; }
  }
  return c;
}

function tela(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/**
 * Lê o canvas da cor e devolve os canvases de relevo e brilho.
 * A altura é a luminância menos a média em volta: rejunte e rachadura afundam,
 * mas uma pedra preta não vira buraco só por ser preta.
 */
function derivar(img, { forca = 2.2, liso = 0.45, fosco = 0.95 } = {}) {
  const w = img.width, h = img.height;
  const px = img.getContext('2d').getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255;
  const fina = borrar(lum, w, h, 1), larga = borrar(lum, w, h, 7);
  const alt = new Float32Array(w * h);
  for (let i = 0; i < alt.length; i++) alt[i] = Math.max(-0.22, Math.min(0.12, fina[i] - larga[i]));

  const cn = tela(w, h), gn = cn.getContext('2d'), dn = gn.createImageData(w, h);
  const cr = tela(w, h), gr = cr.getContext('2d'), dr = gr.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const dx = (alt[y * w + ((x + 1) % w)] - alt[y * w + ((x - 1 + w) % w)]) * forca * 4;
    const dy = (alt[((y + 1) % h) * w + x] - alt[((y - 1 + h) % h) * w + x]) * forca * 4;
    const k = 1 / Math.hypot(dx, dy, 1);
    dn.data[i * 4] = (-dx * k * 0.5 + 0.5) * 255;
    dn.data[i * 4 + 1] = (dy * k * 0.5 + 0.5) * 255; // canvas tem Y para baixo
    dn.data[i * 4 + 2] = (k * 0.5 + 0.5) * 255;
    dn.data[i * 4 + 3] = 255;
    // topo gasto brilha, fundo sujo é fosco
    const t = Math.max(0, Math.min(1, 0.5 - alt[i] * 4));
    const v = (liso + (fosco - liso) * t) * 255;
    dr.data[i * 4] = dr.data[i * 4 + 1] = dr.data[i * 4 + 2] = v; dr.data[i * 4 + 3] = 255;
  }
  gn.putImageData(dn, 0, 0); gr.putImageData(dr, 0, 0);
  return { cn, cr };
}

function comoTextura(canvas, modelo) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = modelo.wrapS; t.wrapT = modelo.wrapT;
  t.repeat.copy(modelo.repeat); t.offset.copy(modelo.offset);
  t.anisotropy = modelo.anisotropy;
  return t;
}

// matToon assina o programa com 'toonSF…', tanto o de desenho quanto o liso
const deBoneco = (m) => m.customProgramCacheKey().startsWith('toonSF');

/** Dá relevo e brilho a todo material padrão que tenha textura pintada e ainda não tenha os dois. */
export function acabar(grupo) {
  if (!LIGADO) return;
  const vistos = new Set();
  grupo.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m.isMeshStandardMaterial || vistos.has(m)) continue;
      vistos.add(m);
      if (deBoneco(m)) continue;
      // no material, e não na cena: assim a luz dos bonecos não muda
      if (!m.envMap && noite) { m.envMap = noite; m.envMapIntensity = FORCA_NOITE; }
      const img = m.map?.image;
      if (img?.getContext && !m.normalMap) {
        let d = cache.get(img);
        if (!d) { d = derivar(img, m.userData.relevo); cache.set(img, d); }
        m.normalMap = comoTextura(d.cn, m.map);
        const f = m.userData.relevo?.normal ?? 1;
        m.normalScale.set(f, f);
        if (!m.roughnessMap) { m.roughnessMap = comoTextura(d.cr, m.map); m.roughness = 1; }
      }
      if (m.userData.molhado) molhar(m);
      m.needsUpdate = true;
    }
  });
}

// ─── 3. Ambiente: a noite que as superfícies refletem ─────

let noite = null;
const FORCA_NOITE = 0.5;
export function ambiente(renderer) {
  if (!LIGADO) return;
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vP; void main(){
      float h = vP.y;
      vec3 c = mix(vec3(.30,.16,.20), vec3(.07,.06,.17), smoothstep(0., .45, h)); // clarão da cidade no horizonte
      c = mix(c, vec3(.05,.035,.06), smoothstep(0., -.25, h));
      gl_FragColor = vec4(c, 1.); }`,
  })));
  // janelas e letreiros fora de quadro: manchas de luz que dão vida ao reflexo
  const luz = (cor, i, x, y, z, w, h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(cor).multiplyScalar(i), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  luz('#ffab5c', 7, -8, 7, -9, 2.4, 1.2); luz('#ffab5c', 7, 9, 7, -8, 2.4, 1.2);
  luz('#ff4fa3', 4, -13, 4, -4, 3, 1.4); luz('#3df0e6', 3, 13, 4, -5, 3, 1.2);
  luz('#f6c443', 3, 2, 4, -14, 5, 1.6);
  const p = new THREE.PMREMGenerator(renderer);
  noite = p.fromScene(s, 0.03).texture;
  p.dispose();
  s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
}

// ─── 4 e 5. Rua molhada: poça no espaço do mundo e espelho ─

const U = {
  uEsp: { value: null }, uEspM: { value: new THREE.Matrix4() }, uEspOn: { value: 0 }, uTempo: { value: 0 },
};

function molhar(m) {
  if (m.userData.jaMolhado) return;
  m.userData.jaMolhado = true;
  const antes = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    antes?.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vMundo;
        uniform sampler2D uEsp; uniform mat4 uEspM; uniform float uEspOn, uTempo;
        float hA(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float rA(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
          return mix(mix(hA(i), hA(i+vec2(1,0)), f.x), mix(hA(i+vec2(0,1)), hA(i+vec2(1,1)), f.x), f.y); }
        float fbmA(vec2 p){ return rA(p)*.55 + rA(p*2.1+7.)*.28 + rA(p*4.3+3.)*.17; }
        // anel de pingo: um por célula, em tempos diferentes
        vec2 pingo(vec2 p){ vec2 c = floor(p), f = fract(p) - .5; float a = hA(c);
          float t = fract(uTempo * .9 + a); vec2 d = f - (vec2(hA(c+3.), hA(c+9.)) - .5) * .5; float r = length(d);
          return d / max(r, .001) * sin((r - t * .5) * 48.) * smoothstep(.08, 0., abs(r - t * .5)) * (1. - t); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float nA = fbmA(vMundo.xz * vec2(.42, .62) + 11.);
        float poca = smoothstep(.50, .60, nA);
        float umido = smoothstep(.36, .56, nA);
        // manchas grandes: quebra a repetição da textura
        diffuseColor.rgb *= .72 + .6 * fbmA(vMundo.xz * .9 + 40.);
        diffuseColor.rgb *= mix(1., .45, umido);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(max(roughnessFactor, .62), .42, umido);
        roughnessFactor = mix(roughnessFactor, .05, poca);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 ondaA = (pingo(vMundo.xz * 1.7) + pingo(vMundo.xz * 2.3 + 5.)) * .16;
        vec3 aguaN = normalize((viewMatrix * vec4(ondaA.x, 1., ondaA.y, 0.)).xyz);
        normal = normalize(mix(normal, aguaN, poca));`)
      .replace('#include <opaque_fragment>', `
        if (uEspOn > 0.) {
          vec4 eA = uEspM * vec4(vMundo, 1.);
          vec2 uvA = eA.xy / eA.w + ondaA * .10;
          // úmido espalha o reflexo na vertical, como no asfalto de verdade
          float bA = mix(.030, .002, poca);
          vec3 rfA = vec3(0.);
          for (int k = 0; k < 5; k++) { float s = float(k) - 2.; rfA += texture2D(uEsp, uvA + vec2((hA(vMundo.xz * 37. + s) - .5) * bA * .5, s * bA * .5)).rgb; }
          rfA /= 5.;
          float cosA = saturate(dot(normalize(vViewPosition), normal));
          float frA = .10 + .90 * pow(1. - cosA, 3.);
          outgoingLight += rfA * frA * (poca * 2.1 + (1. - poca) * umido * .8) * uEspOn;
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'rua-molhada';
}

/** Tinta de rua gasta: a faixa deixa de ser um adesivo perfeito. */
export function tintaGasta(cor, brilho = 0.6) {
  if (!LIGADO) return new THREE.MeshBasicMaterial({ color: new THREE.Color(cor).multiplyScalar(brilho) });
  const m = new THREE.MeshStandardMaterial({ color: cor, roughness: 0.6, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vMundo;
        float hT(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float rT(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
          return mix(mix(hT(i), hT(i+vec2(1,0)), f.x), mix(hT(i+vec2(0,1)), hT(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float gT = rT(vMundo.xz * vec2(1.6, 3.1)) * .5 + rT(vMundo.xz * 7.) * .3 + rT(vMundo.xz * 19.) * .2;
        diffuseColor.a *= mix(.35, .92, smoothstep(.24, .50, gT));
        diffuseColor.rgb *= .78 + .22 * rT(vMundo.xz * 6.);`);
  };
  m.customProgramCacheKey = () => 'tinta-gasta';
  return m;
}

/** Oclusão barata: escurece o encontro da parede com o chão, sem passe extra. */
let grad = null;
export function peDaParede(x0, x1, z, larg = 0.9, forca = 0.6, y = 0.018) {
  if (!LIGADO) return new THREE.Group();
  if (!grad) {
    const c = tela(4, 64), g = c.getContext('2d'), l = g.createLinearGradient(0, 0, 0, 64);
    l.addColorStop(0, 'rgba(0,0,0,1)'); l.addColorStop(0.35, 'rgba(0,0,0,.42)'); l.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = l; g.fillRect(0, 0, 4, 64);
    grad = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, larg).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: grad, color: '#05030a', transparent: true, opacity: forca, depthWrite: false }));
  m.position.set((x0 + x1) / 2, y, z + larg / 2);
  m.renderOrder = 1;
  return m;
}

const esp = { alvo: null, cam: new THREE.PerspectiveCamera(), ligado: false, esconder: [] };
const vF = new THREE.Vector3(), vU = new THREE.Vector3(), rot = new THREE.Matrix4();
const VIES = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export const espelho = {
  get ligado() { return esp.ligado; },
  ligar(v) { esp.ligado = v && QUER_ESPELHO; U.uEspOn.value = esp.ligado ? 1 : 0; },
  /** Coisas que não vale desenhar de novo no reflexo (chuva, faíscas). */
  ignorar(o) { esp.esconder.push(o); },
  limpar() { esp.esconder.length = 0; },
};

/** Desenha a cena vista de baixo do chão (y = 0) numa imagem pequena. */
export function espelhar(renderer, scene, cam, w, h, t) {
  U.uTempo.value = t;
  if (!esp.ligado) return;
  const W = Math.max(64, Math.round(w * 0.4)), H = Math.max(64, Math.round(h * 0.4));
  if (!esp.alvo) { esp.alvo = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType }); U.uEsp.value = esp.alvo.texture; }
  else if (esp.alvo.width !== W || esp.alvo.height !== H) esp.alvo.setSize(W, H);
  cam.updateMatrixWorld();
  rot.extractRotation(cam.matrixWorld);
  vF.set(0, 0, -1).applyMatrix4(rot); vU.set(0, 1, 0).applyMatrix4(rot);
  const c = esp.cam;
  c.position.set(cam.position.x, -cam.position.y, cam.position.z);
  c.up.set(vU.x, -vU.y, vU.z);
  c.lookAt(c.position.x + vF.x, c.position.y - vF.y, c.position.z + vF.z);
  c.near = cam.near; c.far = cam.far;
  c.updateMatrixWorld();
  c.projectionMatrix.copy(cam.projectionMatrix);
  c.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
  U.uEspM.value.copy(VIES).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);

  const antes = esp.esconder.map((o) => o.visible);
  for (const o of esp.esconder) o.visible = false;
  const auto = renderer.shadowMap.autoUpdate, alvo = renderer.getRenderTarget();
  const eraOn = U.uEspOn.value; U.uEspOn.value = 0; U.uEsp.value = null; // sem ler e escrever na mesma imagem
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(esp.alvo); renderer.clear(); renderer.render(scene, c);
  renderer.setRenderTarget(alvo);
  renderer.shadowMap.autoUpdate = auto;
  U.uEspOn.value = eraOn; U.uEsp.value = esp.alvo.texture;
  esp.esconder.forEach((o, i) => { o.visible = antes[i]; });
}

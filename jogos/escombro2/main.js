/**
 * ESCOMBRO 2.0: telas, laço principal, HUD, tutorial e ganchos de teste.
 */
import '@fontsource/anton/400.css';
import './estilo.css';
import * as THREE from 'three';
import { iniciarMotor, M, camCfg, posicionarCamera, renderizar, tremer } from './motor.js';
import { E, lerEntrada, ligarMouse, ligarToque, simular, segurar, painelDebug } from './entrada.js';
import { J, iniciarFase, passoJogo, animarJogo, continuar, G as GJ, preparar, fichaDe } from './jogo.js';
import { iniciarFX, passoFX, limparFX } from './fx.js';
import * as FXM from './fx.js';
import { montarCenario } from './cenarios.js';
import { sfx, musica, passoMusica, abafarMusica } from './som.js';
import { t, tri, idioma, definirIdioma } from './textos.js';
import { bonecoDaBanda, POSE_GUARDA, FICHAS, tarefasDe, prepararMalhas } from './boneco3d.js';
import { esculpirEmParalelo } from './escultores.js';
import { Animador, MOV } from './anim.js';
import { INTEGRANTES, COMBOS, FASES, nota, formatarTempo } from '../escombro/regras';
import { Tutorial } from '../compartilhado/tutorial';
import { ler, gravar } from '../compartilhado/salvar';
import { destravarAudio, setMudo, estaMudo } from '../compartilhado/som';
import { evento } from '../compartilhado/eventos';

const JOGO = 'escombro2';
const $ = (id) => document.getElementById(id);
const PARAMS = new URLSearchParams(location.search);
const app = $('app');

// ─── Áreas seguras (sem env() dentro de var(): navegador velho descarta) ───
(function seguras() {
  const p = document.createElement('div');
  p.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(p);
  const cs = getComputedStyle(p);
  for (const [k, l] of [['t', 'paddingTop'], ['r', 'paddingRight'], ['b', 'paddingBottom'], ['l', 'paddingLeft']]) document.documentElement.style.setProperty(`--safe-${k}`, cs[l] || '0px');
  p.remove();
})();

// ─── Progresso ────────────────────────────────────────────
const PROG0 = { liberada: 0, melhores: {}, zerou: false, tirouS: false, quem: 'igor', tutorial: false };
let prog = { ...PROG0, ...ler(JOGO, 'progresso', PROG0) };
const salvar = () => gravar(JOGO, 'progresso', prog);

// ─── Textos da página ─────────────────────────────────────
function traduzir() {
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
  document.querySelectorAll('[data-idioma]').forEach((b) => b.classList.toggle('ativo', b.dataset.idioma === idioma()));
}
definirIdioma(idioma());
traduzir();

// ─── Motor ────────────────────────────────────────────────
const ok3d = iniciarMotor($('gl'));
if (!ok3d) {
  $('carregando').textContent = t('titulo.semgl');
  throw new Error('sem WebGL 2');
}
iniciarFX(M.scene);
ligarMouse($('gl'));
ligarToque($('zona'), $('base'), $('pino'), { soco: $('t-soco'), chute: $('t-chute'), esquiva: $('t-esq'), especial: $('t-esp') });
destravarAudio();
setMudo(ler(JOGO, 'mudo', false) || PARAMS.has('mudo'));
const toqueGrosso = matchMedia('(pointer: coarse)').matches;

// ─── Estado de tela ───────────────────────────────────────
let modo = 'carregando';
const telas = ['titulo', 'selecao', 'fases', 'pausa', 'continue', 'resultado'];
function mostrar(id) {
  for (const s of telas) $(s).hidden = s !== id;
  if (id) { $('cartao').hidden = true; cartaoT = 0; }
  $('hud').hidden = !['jogo', 'pausa'].includes(modo);
  $('toque').hidden = !(modo === 'jogo' && (E.toque || toqueGrosso));
  app.classList.toggle('tem-toque', E.toque || toqueGrosso); // não usar 'toque': é a classe da camada dos controles (pointer-events: none)
}

// ─── Vitrine (título e seleção): a banda na frente da Galeria ─────
const vitrine = { bonecos: {}, anims: {}, pronta: false, t: 0, sel: prog.quem ?? 'igor' };
const ORDEM = ['igor', 'pucci', 'renato', 'vocal', 'duxxo', 'felipeles'];
const POS_VIT = { igor: [3.2, 1.0], pucci: [4.4, 0.7], renato: [5.5, 1.1], vocal: [6.7, 0.8], duxxo: [7.9, 1.2], felipeles: [2.0, 1.3] };
function liberado(q) {
  const i = INTEGRANTES.find((x) => x.id === q);
  if (!i?.secreto) return true;
  if (i.secreto === 'zerar') return prog.zerou;
  return !!prog.tirouS;
}
async function montarVitrine() {
  montarCenario('centro');
  camCfg.foco.set(5, 1.1, 0.5); camCfg.dist = 7.5; camCfg.pitch = 0.32;
  const fila = ORDEM.filter(liberado);
  await Promise.all([esculpirEmParalelo(fila.flatMap((q) => tarefasDe(FICHAS[q]))), prepararMalhas(fila.map((q) => FICHAS[q]))]);
  for (const q of fila) {
    await new Promise((r) => setTimeout(r, 16));
    const b = bonecoDaBanda(q);
    const [x, z] = POS_VIT[q];
    b.grupo.position.set(x, 0, z);
    b.grupo.rotation.y = 0.15 - (x - 5) * 0.05;
    M.scene.add(b.grupo);
    const a = new Animador(b);
    a.guarda = false;
    vitrine.bonecos[q] = b; vitrine.anims[q] = a;
  }
  vitrine.pronta = true;
}
function animarVitrine(dt, t) {
  vitrine.t += dt;
  for (const q in vitrine.bonecos) {
    const a = vitrine.anims[q], b = vitrine.bonecos[q];
    const escolhido = modo === 'selecao' && q === vitrine.sel;
    if (escolhido && a.clip !== MOV.danca) a.tocar(MOV.danca);
    if (!escolhido && a.clip === MOV.danca) a.parar();
    a.guarda = modo === 'selecao' && !escolhido;
    a.passo(dt, 0);
    b.grupo.updateMatrixWorld(true);
  }
  // câmera: título passeia pela rua; seleção foca no escolhido
  if (modo === 'selecao') {
    const [x, z] = POS_VIT[vitrine.sel];
    camCfg.foco.lerp(new THREE.Vector3(x - (M.retrato ? 0 : 1.1), 1.0, z), Math.min(1, dt * 3));
    camCfg.dist += (4.6 - camCfg.dist) * Math.min(1, dt * 3); camCfg.pitch += (0.2 - camCfg.pitch) * Math.min(1, dt * 3);
  } else {
    camCfg.foco.lerp(new THREE.Vector3(5 + Math.sin(t * 0.08) * 2.5, 1.2, 0.2), Math.min(1, dt * 1.5));
    camCfg.dist += (8 - camCfg.dist) * Math.min(1, dt * 2); camCfg.pitch += (0.3 - camCfg.pitch) * Math.min(1, dt * 2);
  }
  camCfg.yaw = Math.sin(t * 0.11) * 0.12;
  J.cenVitrine?.passo?.(dt, t, camCfg.foco, []);
}
function tirarVitrine() {
  for (const q in vitrine.bonecos) M.scene.remove(vitrine.bonecos[q].grupo);
  vitrine.bonecos = {}; vitrine.anims = {}; vitrine.pronta = false;
}

// ─── Título ───────────────────────────────────────────────
function irTitulo() {
  modo = 'titulo';
  mostrar('titulo');
  musica('cicatrizes');
  if (!vitrine.pronta) carregarVitrine();
}
let carregandoVitrine = null;
function carregarVitrine() {
  if (!carregandoVitrine) carregandoVitrine = _carregarVitrine().finally(() => { carregandoVitrine = null; });
  return carregandoVitrine;
}
async function _carregarVitrine() {
  $('b-jogar').disabled = true;
  $('carregando').textContent = t('titulo.carregando');
  limparFX();
  J.cenVitrine = null;
  await montarVitrine();
  const { montarCenario: mc } = await import('./cenarios.js');
  void mc;
  $('b-jogar').disabled = false;
  $('carregando').textContent = '';
}
$('b-jogar').onclick = () => { sfx.menu(); irSelecao(); };
document.querySelectorAll('[data-idioma]').forEach((b) => (b.onclick = () => { definirIdioma(b.dataset.idioma); traduzir(); preencherSel(); }));
function atualizarSom() { $('b-som').setAttribute('aria-pressed', String(estaMudo())); $('b-som').textContent = estaMudo() ? '♪̸' : '♪'; $('p-som-v').textContent = estaMudo() ? 'OFF' : 'ON'; }
$('b-som').onclick = () => { setMudo(!estaMudo()); gravar(JOGO, 'mudo', estaMudo()); atualizarSom(); };
atualizarSom();

// ─── Seleção ──────────────────────────────────────────────
function irSelecao() {
  modo = 'selecao';
  mostrar('selecao');
  preencherSel();
}
function preencherSel() {
  const lista = $('sel-lista');
  lista.innerHTML = '';
  for (const i of INTEGRANTES) {
    const b = document.createElement('button');
    b.className = 'sel__card';
    const lib = liberado(i.id);
    b.textContent = lib ? i.nome : '???';
    b.classList.toggle('ativo', i.id === vitrine.sel);
    b.classList.toggle('trava', !lib);
    b.onclick = () => { if (!lib) { $('sel-trava').textContent = i.secreto === 'zerar' ? t('sel.travado') : t('sel.travadoS'); return; } vitrine.sel = i.id; sfx.menu(); preencherSel(); };
    lista.appendChild(b);
  }
  const i = fichaDe(vitrine.sel);
  $('sel-nome').textContent = i.nome;
  $('sel-inst').textContent = tri(i.instrumento);
  $('sel-esp').innerHTML = `<b>${tri(i.especialNome)}</b>${tri(i.especialTexto)}`;
  for (const [k, v] of [['forca', i.forca], ['vel', i.vel], ['alcance', i.alcance]]) $('st-' + k).style.setProperty('--v', `${Math.round(Math.min(1, v / 1.4) * 100)}%`);
  $('sel-trava').textContent = '';
}
$('sel-voltar').onclick = () => { sfx.menu(); irTitulo(); };
$('sel-ok').onclick = () => { sfx.menu(); prog.quem = vitrine.sel; salvar(); irFases(); };

// ─── Fases ────────────────────────────────────────────────
function irFases() {
  modo = 'fases';
  mostrar('fases');
  const l = $('fases-lista');
  l.innerHTML = '';
  FASES.forEach((f, n) => {
    const b = document.createElement('button');
    b.className = 'fase';
    const disponivel = n <= 1;
    const liberadaJa = n === 0 || prog.tutorial || prog.liberada >= 1;
    const melhor = prog.melhores[n];
    b.innerHTML = `<small>${f.ano}</small><b>${n === 0 ? t('fase.0') : n === 1 ? t('fase.1') : tri(f.nome)}</b><span>${n === 0 ? t('fase.0s') : n === 1 ? t('fase.1s') : t('fase.breve')}</span>${melhor ? `<em>${melhor.nota} · ${formatarTempo(melhor.tempo)}</em>` : ''}`;
    if (!disponivel) b.disabled = true;
    else if (!liberadaJa) { b.disabled = true; b.querySelector('span').textContent = t('fase.trava'); }
    b.onclick = () => { sfx.menu(); comecar(n); };
    l.appendChild(b);
  });
}
$('fases-voltar').onclick = () => { sfx.menu(); irSelecao(); };

// ─── Jogo ─────────────────────────────────────────────────
let tutorial = null;
let cartaoT = 0;
async function comecar(n) {
  modo = 'carregando';
  mostrar(null);
  $('titulo').hidden = false; $('b-jogar').disabled = true; $('carregando').textContent = t('titulo.carregando');
  await new Promise((r) => setTimeout(r, 20));
  tirarVitrine();
  limparFX();
  await preparar(n, vitrine.sel);
  iniciarFase(n, vitrine.sel);
  $('titulo').hidden = true;
  $('hud-nome').textContent = INTEGRANTES.find((x) => x.id === vitrine.sel).nome;
  retrato3D();
  $('hud-chefe').hidden = true;
  app.classList.remove('chefe-on');
  modo = 'jogo';
  mostrar(null);
  musica(n === 0 ? 'vidaVazia' : 'rasgando');
  const f = FASES[n];
  $('cartao-ano').textContent = f.ano; $('cartao-nome').textContent = n === 0 ? t('fase.0') : t('fase.1'); $('cartao-txt').textContent = tri(f.historia);
  $('cartao').hidden = false; cartaoT = 4.5;
  evento(JOGO, 'fase_inicio', { fase: n, quem: vitrine.sel });
  if (n === 0) iniciarTutorial();
}

function telaDe(x, y, z) {
  const v = new THREE.Vector3(x, y, z).project(M.cam);
  return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
}
const caixaEm = (x, y, z, r = 40) => { const p = telaDe(x, y, z); return { x: p.x - r, y: p.y - r, w: r * 2, h: r * 2 }; };

function iniciarTutorial() {
  gravar(JOGO, 'tutorial', false);
  const jogando = () => modo === 'jogo' && J.fase === 0;
  const inicio = { x: J.jog.x, z: J.jog.z };
  const rot = () => ({ pular: t('tut.pular'), entendi: 'OK', de: idioma() === 'pt' ? 'de' : idioma() === 'de' ? 'von' : 'of' });
  tutorial = new Tutorial(JOGO, [
    { id: 'mover', texto: () => t('tut.mover'), lugar: 'topo', quando: jogando, ok: () => Math.hypot(J.jog.x - inicio.x, J.jog.z - inicio.z) > 1.5 },
    { id: 'soco', texto: () => t('tut.soco'), lugar: 'topo', quando: jogando, alvo: () => { const e = J.inimigos[0]; return e ? caixaEm(e.x, 1.6, e.z) : null; }, ok: () => J.acertos >= 3 },
    { id: 'chute', texto: () => t('tut.chute'), lugar: 'topo', quando: jogando, alvo: () => ($('toque').hidden ? null : $('t-chute')), ok: () => J.chutes >= 2 },
    { id: 'esquiva', texto: () => t('tut.esquiva'), lugar: 'topo', quando: jogando, alvo: () => ($('toque').hidden ? null : $('t-esq')), ok: () => J.esquivas >= 1 },
    { id: 'perfeita', texto: () => t('tut.perfeita'), lugar: 'topo', quando: () => { if (jogando()) J.treinoEsquiva = true; return jogando(); }, ok: () => J.perfeitas >= 1, segundos: 28 },
    { id: 'combo', texto: () => t('tut.combo'), lugar: 'topo', quando: () => { J.treinoEsquiva = false; return jogando(); }, ok: () => J.combosFeitos.size >= 1 },
    { id: 'esp', texto: () => t('tut.esp'), lugar: 'topo', quando: () => { if (jogando() && !J.especialUsado) J.jog.mosh = 100; return jogando(); }, alvo: () => ($('toque').hidden ? null : $('t-esp')), ok: () => J.especialUsado },
    { id: 'comida', texto: () => t('tut.comida'), lugar: 'topo', quando: jogando, alvo: () => { const q = J.cen.quebraveis[0]; return q && !q.quebrado ? caixaEm(q.x, 0.6, q.z) : null; }, ok: () => J.itemPego, segundos: 25 },
    { id: 'fim', texto: () => t('tut.fim'), lugar: 'topo', quando: jogando, segundos: 3 },
  ], (pulou) => { J.treinoEsquiva = false; if (modo === 'jogo' && J.fase === 0) { prog.tutorial = true; salvar(); setTimeout(() => GJ.vencer(), pulou ? 100 : 600); } }, rot);
  tutorial.iniciar();
}

// ─── Eventos do jogo → interface ──────────────────────────
let avisoT = 0, falaT = 0, comboNomeT = 0, atrasoVida = 1, atrasoChefe = 1, flashT = 0;
function avisar(txt, curto = false) {
  const el = $('aviso-txt');
  el.textContent = txt;
  el.classList.remove('mostra', 'curto');
  void el.offsetWidth;
  el.classList.add('mostra');
  el.classList.toggle('curto', curto);
  avisoT = 1.2;
}
J.ev = (tipo, d = {}) => {
  switch (tipo) {
    case 'onda': avisar(t('hud.onda')); break;
    case 'livre': $('vai').hidden = false; setTimeout(() => ($('vai').hidden = true), 3500); break;
    case 'chefe':
      $('hud-chefe').hidden = false; app.classList.add('chefe-on'); $('vai').hidden = true;
      musica('sofrer');
      break;
    case 'texto': avisar(t(d.k), !!d.curto); break;
    case 'combo': $('combo-nome').textContent = tri(d.nome); comboNomeT = 1.6; break;
    case 'dano': M.grade.uniforms.uDano.value = Math.min(1, 0.5 + d.dano / 20); if (E.toque && navigator.vibrate) navigator.vibrate(30); break;
    case 'especial': flashT = 0.12; break;
    case 'fala':
      $('fala-quem').textContent = d.quem === 'pato' ? t('hud.chefe') : t('denao');
      $('fala-txt').textContent = t(d.k); $('fala').hidden = false; falaT = 3.2; abafarMusica(0.5);
      break;
    case 'morreu': setTimeout(irContinue, 600); break;
    case 'vitoria': setTimeout(irResultado, J.fase === 0 ? 1200 : 2600); break;
    case 'chefeCaiu': tremer(1); flashT = 0.2; musica('cicatrizes'); break;
  }
};

// ─── Pausa, continue, resultado ───────────────────────────
function pausar() {
  if (modo !== 'jogo') return;
  modo = 'pausa'; mostrar('pausa'); $('golpes').hidden = true; tutorial?.pausar();
}
function voltar() { modo = 'jogo'; mostrar(null); tutorial?.retomar(); }
$('b-pausa').onclick = pausar;
$('p-voltar').onclick = () => { sfx.menu(); voltar(); };
$('p-som').onclick = () => { setMudo(!estaMudo()); gravar(JOGO, 'mudo', estaMudo()); atualizarSom(); };
$('p-golpes').onclick = () => {
  const g = $('golpes');
  g.hidden = !g.hidden;
  g.innerHTML = `<p><b>${t('golpes.titulo')}</b></p>` + COMBOS.map((c) => `<p><b>${tri(c.nome)}</b> · ${c.seq.split('').map((x) => (x === 'S' ? 'J' : 'K')).join(' ')}<br>${tri(c.texto)}</p>`).join('') + `<p>${t('golpes.voadora')}</p><p>${t('golpes.esquiva')}</p><p>${t('golpes.bomba')}</p>`;
};
$('p-sair').onclick = () => { sfx.menu(); sairDaFase(); };
function sairDaFase() {
  tutorial?.pausar(); tutorial = null;
  document.querySelector('.tut')?.remove();
  irTituloDeVolta();
}
function irTituloDeVolta() {
  J.fim = 'saiu';
  modo = 'titulo';
  for (const e of J.inimigos) M.scene.remove(e.obj ?? e.b.grupo);
  if (J.jog) M.scene.remove(J.jog.b.grupo);
  if (J.chefe) J.chefe.remover();
  J.jog = null; J.inimigos = []; J.chefe = null;
  vitrine.pronta = false;
  irTitulo();
}

let contT = 0;
function irContinue() { modo = 'continue'; mostrar('continue'); contT = 9.99; }
$('c-sim').onclick = () => { sfx.menu(); continuar(); modo = 'jogo'; mostrar(null); };
$('c-nao').onclick = () => { sfx.menu(); sairDaFase(); };

function irResultado() {
  if (modo === 'resultado') return;
  modo = 'resultado';
  tutorial = null;
  document.querySelector('.tut')?.remove();
  const n = J.fase;
  const par = n === 0 ? 120 : 260;
  const nt = nota(J.dano, J.tempo, par, J.comboMax, J.continues);
  const antes = prog.melhores[n];
  const pts = J.pontos;
  if (!antes || pts > antes.pontos) prog.melhores[n] = { nota: nt, tempo: J.tempo, pontos: pts };
  prog.liberada = Math.max(prog.liberada, Math.min(1, n + 1));
  if (n === 0) prog.tutorial = true;
  if (nt === 'S') prog.tirouS = true;
  if (n === 1) prog.zerou = true;
  salvar();
  $('res-titulo').textContent = n === 0 ? t('res.tutorial') : t('res.completa');
  $('res-nota').textContent = nt;
  $('res-nota').hidden = n === 0;
  $('res-fita').hidden = n === 0;
  $('res-tempo').textContent = formatarTempo(J.tempo);
  $('res-combo').textContent = String(J.comboMax);
  $('res-dano').textContent = String(Math.round(J.dano));
  $('res-pontos').textContent = String(pts);
  $('res-breve').hidden = n === 0;
  $('r-prox').hidden = n !== 0;
  mostrar('resultado');
  evento(JOGO, 'fase_fim', { fase: n, nota: nt, tempo: Math.round(J.tempo) });
}
$('r-menu').onclick = () => { sfx.menu(); irTituloDeVolta(); };
$('r-prox').onclick = () => { sfx.menu(); comecar(1); };

// ─── Retrato do HUD: o próprio boneco 3D ──────────────────
function retrato3D() {
  const b = J.jog.b;
  const cena = new THREE.Scene();
  const luz = new THREE.DirectionalLight('#fff1dd', 2.4); luz.position.set(1, 2, 3);
  cena.add(new THREE.HemisphereLight('#c8b8ff', '#4a2a30', 1.6), luz);
  const pai = b.grupo.parent;
  const pos = b.grupo.position.clone(), rot = b.grupo.rotation.y;
  cena.add(b.grupo);
  b.grupo.position.set(0, 0, 0); b.grupo.rotation.y = 0.35;
  b.aplicar(POSE_GUARDA);
  b.grupo.updateMatrixWorld(true);
  const s = b.s;
  const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 10);
  cam.position.set(0.25 * s, 1.72 * s, 1.35 * s); cam.lookAt(0, 1.62 * s, 0);
  const rt = new THREE.WebGLRenderTarget(128, 128);
  const r = M.renderer;
  const fundo = cena.background = new THREE.Color('#f4f1ea');
  void fundo;
  r.setRenderTarget(rt); r.render(cena, cam); r.setRenderTarget(null);
  const px = new Uint8Array(128 * 128 * 4);
  r.readRenderTargetPixels(rt, 0, 0, 128, 128, px);
  rt.dispose();
  const cv = $('retrato'); cv.width = 128; cv.height = 128;
  const g = cv.getContext('2d');
  const img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) img.data.set(px.subarray((127 - y) * 512, (128 - y) * 512), y * 512);
  // o alvo é linear: corrige para sRGB
  for (let i = 0; i < img.data.length; i += 4) for (let k = 0; k < 3; k++) { const c = img.data[i + k] / 255; img.data[i + k] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); }
  g.putImageData(img, 0, 0);
  pai.add(b.grupo); b.grupo.position.copy(pos); b.grupo.rotation.y = rot;
}

// ─── HUD por quadro ───────────────────────────────────────
function hud(dt) {
  const j = J.jog;
  if (!j) return;
  const v = Math.max(0, j.vida / j.max);
  atrasoVida = Math.max(v, atrasoVida - dt * 0.45);
  $('vida').style.transform = `scaleX(${v})`;
  $('vida-atraso').style.transform = `scaleX(${atrasoVida})`;
  $('mosh').style.transform = `scaleX(${(j.mosh ?? 0) / 100})`;
  const cheia = (j.mosh ?? 0) >= 100;
  $('mosh-box').classList.toggle('cheia', cheia);
  $('t-esp').classList.toggle('pronto', cheia);
  const cb = $('combo');
  if (J.combo >= 2) { if (cb.hidden) cb.hidden = false; const n = String(J.combo); if ($('combo-n').textContent !== n) { $('combo-n').textContent = n; cb.classList.remove('pula'); void cb.offsetWidth; cb.classList.add('pula'); } }
  else cb.hidden = true;
  comboNomeT -= dt; if (comboNomeT <= 0) $('combo-nome').textContent = '';
  if (J.chefe) {
    const c = Math.max(0, J.chefe.vida / J.chefe.max);
    atrasoChefe = Math.max(c, atrasoChefe - dt * 0.3);
    $('chefe-vida').style.transform = `scaleX(${c})`; $('chefe-atraso').style.transform = `scaleX(${atrasoChefe})`;
    if (!J.chefe.vivo && J.fim) $('hud-chefe').hidden = true;
  }
  falaT -= dt; if (falaT <= 0 && !$('fala').hidden) { $('fala').hidden = true; abafarMusica(1); }
  if (cartaoT > 0) { cartaoT -= dt; if (cartaoT <= 0) $('cartao').hidden = true; }
  flashT -= dt; $('flash').style.opacity = flashT > 0 ? '0.35' : '0';
  $('toque').hidden = !(modo === 'jogo' && (E.toque || toqueGrosso));
  app.classList.toggle('tem-toque', E.toque || toqueGrosso); // não usar 'toque': é a classe da camada dos controles (pointer-events: none)
}

// ─── Laço ─────────────────────────────────────────────────
const debug = painelDebug(() => J.jog ? `estado: ${J.jog.estado} ${J.jog.golpe ?? ''}\npos: ${J.jog.x.toFixed(2)} ${J.jog.z.toFixed(2)}\nvida: ${J.jog.vida} mosh: ${J.jog.mosh}\ninimigos: ${J.inimigos.length} arena: ${J.arena}` : '');
let antes = performance.now(), relogio = 0;
function quadro(agora, dtForcado) {
  const dt = dtForcado ?? Math.max(0, Math.min(0.05, (agora - antes) / 1000)); // carimbo do rAF pode vir antes do último quadro
  antes = agora;
  relogio += dt;
  lerEntrada();
  if (modo === 'jogo') {
    if (E.pausa) pausar();
    else passoJogo(dt);
  } else if (modo === 'pausa') {
    if (E.pausa) voltar();
  } else if (modo === 'continue') {
    contT -= dt;
    $('cont-n').textContent = String(Math.max(0, Math.floor(contT)));
    if (E.ok) { continuar(); modo = 'jogo'; mostrar(null); }
    if (contT <= 0) sairDaFase();
  }
  if (['jogo', 'pausa', 'continue', 'resultado'].includes(modo) && J.jog) {
    if (!window.__camLivre) animarJogo(modo === 'pausa' ? 0 : dt, relogio);
    hud(dt);
  } else if (vitrine.pronta) animarVitrine(dt, relogio);
  passoFX(modo === 'pausa' ? 0 : dt, relogio);
  posicionarCamera(dt);
  renderizar(dt, relogio);
  passoMusica(dt);
  debug();
}
const RELOGIO = PARAMS.has('relogio');
function laco(a) { quadro(a); if (!pararLaco) RELOGIO ? setTimeout(() => laco(performance.now()), 16) : requestAnimationFrame(laco); }
let pararLaco = PARAMS.has('parado');

// ─── Ganchos de teste (skill: avançar quadros sem depender do rAF) ───
window.G = {
  J, M, E, fx: FXM, THREE, camCfg, criar: (t, x, z) => GJ.criarInimigo(t, x, z),
  step(n = 60, dt = 1 / 60) { for (let i = 0; i < n; i++) quadro(performance.now(), dt); },
  upd(n = 30, dt = 1 / 60) { for (let i = 0; i < n; i++) { lerEntrada(); passoJogo(dt); } },
  press: (...a) => a.forEach((x) => simular(x)),
  setMov(x, z) { segurar('KeyA', x < -0.3); segurar('KeyD', x > 0.3); segurar('KeyW', z < -0.3); segurar('KeyS', z > 0.3); },
  comecar, irSelecao, irFases,
  get modo() { return modo; },
  parar() { pararLaco = true; },
};

// ─── Início ───────────────────────────────────────────────
addEventListener('keydown', (e) => { if (modo === 'titulo' && (e.code === 'Enter' || e.code === 'Space') && !$('b-jogar').disabled) { e.preventDefault(); irSelecao(); } });
if (PARAMS.has('fase')) {
  vitrine.sel = PARAMS.get('quem') || 'igor';
  comecar(Number(PARAMS.get('fase'))).then(() => { window.pronto = true; });
} else {
  irTitulo();
  carregarVitrine().then(() => { window.pronto = true; });
}
laco(performance.now());
void FICHAS;

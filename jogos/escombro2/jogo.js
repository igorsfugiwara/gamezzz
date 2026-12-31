/**
 * O jogo em si: jogador, polícia, itens, cachorro caramelo, bomba de gás,
 * ondas por arena, acerto com ímã, travada por personagem (não global),
 * recuo graduado, esquiva perfeita com contra-ataque.
 */
import * as THREE from 'three';
import { M, camCfg, tremer } from './motor.js';
import { bonecoDaBanda, bonecoPolicial, papelao, matToon, matContorno, capsula, caixa, IX, aquecer, fichaPolicia, FICHAS, tarefasDe, prepararMalhas } from './boneco3d.js';
import { esculpirEmParalelo } from './escultores.js';
import { Animador, GOLPES, ESPECIAIS, MOV, GOLPES_POLICIA } from './anim.js';
import { FX, faiscas, poeira, brilho, fumaca, estrelas, anel, aviso, cancelarAviso, rastro, ligarFeixe, desligarFeixe } from './fx.js';
import { montarCenario, limitar } from './cenarios.js';
import { sfx } from './som.js';
import { E } from './entrada.js';
import { INTEGRANTES, golpeDoCombo, comboNomeado, ITENS, MOSH_POR_ACERTO, MOSH_POR_KO, VIDA_JOGADOR } from '../escombro/regras';
import { PALETA as P } from '../compartilhado/paleta';
import { criarChefe } from './chefe.js';

const V3 = () => new THREE.Vector3();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDif = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const aleat = (a, b) => a + Math.random() * (b - a);

export const J = {
  cen: null, fase: 0, quem: 'igor', ficha: null,
  jog: null, inimigos: [], itens: [], bombas: [], nuvens: [], cachorro: null, chefe: null,
  arena: -1, travada: null, filaOnda: [], ondaViva: false, ondasFeitas: 0,
  token: null, lento: 0, contraJanela: 0,
  pontos: 0, combo: 0, comboVida: 0, comboMax: 0, dano: 0, tempo: 0, continues: 0, acertos: 0, chutes: 0,
  esquivas: 0, perfeitas: 0, combosFeitos: new Set(), especialUsado: false, itemPego: false,
  fim: null, ev: () => {}, god: false, mostrarVai: 0,
};
const PARAMS = new URLSearchParams(location.search);
J.god = PARAMS.has('god');

// ─── Fichas 3D dos inimigos ───────────────────────────────

const FICHA = {
  gcm: { vida: 34, vel: 3.1, alc: 1.3, recarga: [1.2, 2.0], golpes: ['empurrao'], raio: 0.4, poise: 0, pontos: 100 },
  pm: { vida: 48, vel: 2.7, alc: 1.35, recarga: [1.4, 2.4], golpes: ['cassetada', 'varrida'], raio: 0.42, poise: 2, pontos: 150 },
  gas: { vida: 30, vel: 2.4, alc: 7, recarga: [3.2, 4.6], golpes: ['arremesso'], raio: 0.42, poise: 0, pontos: 200, longe: true },
  papelao: { vida: 14, vel: 0, alc: 1.2, recarga: [2.2, 3.2], golpes: [], raio: 0.35, poise: 99, pontos: 20 },
};

// ─── Lutador ──────────────────────────────────────────────

function novoLutador(b, x, z, raio) {
  return {
    b, anim: new Animador(b), x, z, yaw: 0, raio,
    vx: 0, vz: 0, vida: 100, max: 100, estado: 'livre', et: 0,
    hitstop: 0, treme: 0, invul: 0, flash: 0, morto: false,
    pos: new THREE.Vector3(),
  };
}

/** Ponto do mundo de uma junta: RH/LH punho, RF/LF tornozelo, RK joelho. */
const _w = V3();
function junta(l, ef, out = _w, base = false) {
  const J2 = l.b.J;
  let v;
  if (ef === 'RH') v = base ? J2.cot[0] : J2.pun[0];
  else if (ef === 'LH') v = base ? J2.cot[1] : J2.pun[1];
  else if (ef === 'RF') v = base ? J2.joe[0] : J2.tor[0];
  else if (ef === 'LF') v = base ? J2.joe[1] : J2.tor[1];
  else v = base ? J2.qua[0] : J2.joe[0];
  out.copy(v);
  return l.b.base.localToWorld(out);
}

// ─── Atributos da 2.0 (ajustes pedidos pela banda) ─────────

const AJUSTE = {
  renato: { vel: 1.34, forca: 1.1 }, // Titcho: o mais rápido, e ganhou força
  pucci: { alcance: 1.3 }, // Pucci (Henrique): braço comprido, o maior alcance
};
export const fichaDe = (quem) => ({ ...INTEGRANTES.find((i) => i.id === quem), ...(AJUSTE[quem] ?? {}) });

/** Esculpe antes as malhas que a fase vai usar (um respiro entre cada uma). */
export async function preparar(n, quem) {
  const respiro = () => new Promise((r) => setTimeout(r, 0));
  const fichas = [FICHAS[quem]];
  if (n >= 1) for (const tipo of ['gcm', 'pm', 'gas']) for (const v of [0, 1]) fichas.push(fichaPolicia(tipo, v));
  await Promise.all([esculpirEmParalelo(fichas.flatMap(tarefasDe)), prepararMalhas(fichas)]);
  aquecer(FICHAS[quem]); await respiro();
  if (n >= 1) for (const tipo of ['gcm', 'pm', 'gas']) for (const v of [0, 1]) { aquecer(fichaPolicia(tipo, v)); await respiro(); }
}

// ─── Início de fase ───────────────────────────────────────

export function iniciarFase(n, quem) {
  limparTudo();
  J.fase = n; J.quem = quem;
  J.ficha = fichaDe(quem);
  J.cen = montarCenario(n === 0 ? 'ensaio' : 'centro');
  const b = bonecoDaBanda(quem);
  M.scene.add(b.grupo);
  const j = novoLutador(b, J.cen.inicio.x, J.cen.inicio.z, 0.38 * (b.s));
  j.vida = j.max = VIDA_JOGADOR; j.mosh = 0; j.seq = ''; j.fila = null; j.filaT = 0; j.golpe = null; j.alvo = null; j.hits = 0;
  j.yaw = Math.PI * 0.5; j.time = 'banda'; j.velK = 0.85 + 0.25 * J.ficha.vel; j.forca = J.ficha.forca; j.alc = 0.6 + 0.4 * J.ficha.alcance;
  J.jog = j;
  Object.assign(J, { pontos: 0, combo: 0, comboVida: 0, comboMax: 0, dano: 0, tempo: 0, continues: 0, acertos: 0, chutes: 0, esquivas: 0, perfeitas: 0, especialUsado: false, itemPego: false, fim: null, arena: -1, travada: null, filaOnda: [], ondaViva: false, ondasFeitas: 0, token: null, lento: 0, contraJanela: 0, chefe: null, mostrarVai: 0 });
  J.combosFeitos = new Set();
  camCfg.foco.set(j.x, 0.9, j.z);
  if (n === 0) {
    // papelões de treino
    for (const [x, z] of [[1.2, -0.6], [2.6, 0.9]]) criarInimigo('papelao', x, z);
  }
  J.ev('fase', { n });
}

function limparTudo() {
  for (const e of J.inimigos) { M.scene.remove(e.obj ?? e.b.grupo); }
  for (const i of J.itens) M.scene.remove(i.obj);
  for (const b of J.bombas) M.scene.remove(b.obj);
  for (const nv of J.nuvens) nv.vivo = false;
  if (J.jog) M.scene.remove(J.jog.b.grupo);
  if (J.cachorro) M.scene.remove(J.cachorro.obj);
  if (J.chefe) J.chefe.remover();
  J.inimigos = []; J.itens = []; J.bombas = []; J.nuvens = []; J.cachorro = null; J.chefe = null;
  for (let i = 0; i < 4; i++) desligarFeixe(i);
}

// ─── Inimigos ─────────────────────────────────────────────

let seqId = 1;
export function criarInimigo(tipo, x, z, entrando = false) {
  const f = FICHA[tipo];
  let e;
  if (tipo === 'papelao') {
    const obj = papelao(seqId);
    M.scene.add(obj);
    e = { tipo, obj, x, z, yaw: 0, raio: f.raio, vida: f.vida, max: f.vida, estado: 'parado', et: 0, hitstop: 0, treme: 0, flash: 0, balanco: 0, vb: 0, recarga: 2.5, papelao: true, id: seqId++, invul: 0 };
    obj.position.set(x, 0, z);
  } else {
    const b = bonecoPolicial(tipo, seqId);
    M.scene.add(b.grupo);
    e = novoLutador(b, x, z, f.raio * b.s);
    Object.assign(e, { tipo, id: seqId++, vida: f.vida, max: f.vida, recarga: aleat(0.6, 1.4), poise: f.poise, golpesLevados: 0, ang: Math.random() * Math.PI * 2, raioCerco: aleat(2.6, 3.6), entrando });
    e.anim.guarda = true;
    e.estado = entrando ? 'entra' : 'cerca';
  }
  e.f = f;
  J.inimigos.push(e);
  return e;
}

const vivos = () => J.inimigos.filter((e) => !e.morto && !e.papelao);

// ─── Ondas e arenas ───────────────────────────────────────

const ONDAS_1 = [
  ['gcm', 'gcm', 'pm'],
  ['pm', 'gcm', 'gas', 'gcm'],
  ['pm', 'pm', 'gcm', 'gcm', 'gas'],
  ['pm', 'gcm', 'pm', 'gas', 'gcm', 'pm'],
];

function checarArenas() {
  if (J.fase === 0 || J.travada || J.fim) return;
  const j = J.jog;
  const arenas = J.cen.arenas;
  const prox = J.ondasFeitas;
  if (prox >= arenas.length) return;
  const a = arenas[prox];
  const meio = (a.x0 + a.x1) / 2;
  if (j.x > a.x0 + (a.chefe ? 4 : 3) || (prox === 0 && j.x > a.x0 + 1)) {
    if (a.chefe) { travar(prox); iniciarChefe(); return; }
    travar(prox);
    J.filaOnda = ONDAS_1[prox].slice();
    J.ondaViva = true;
    sfx.apito();
    J.ev('onda', { n: prox });
    void meio;
  }
}
function travar(i) {
  J.arena = i; J.travada = J.cen.arenas[i];
  if (J.cen.grades) J.cen.grades[i].alvo = 1;
}
function destravar() {
  if (J.cen.grades && J.arena >= 0) J.cen.grades[J.arena].alvo = 0;
  J.travada = null; J.ondasFeitas++; J.mostrarVai = 4;
  J.ev('livre', {});
}
function passoOndas(dt) {
  if (!J.ondaViva) return;
  const a = J.travada;
  const ativos = vivos().length;
  if (J.filaOnda.length && ativos < 4) {
    J._spawnT = (J._spawnT ?? 0) - dt;
    if (J._spawnT <= 0) {
      const tipo = J.filaOnda.shift();
      const lado = Math.random() < 0.5 ? -1 : 1;
      const x = lado < 0 ? a.x0 - 0.5 : a.x1 + 0.5;
      const z = aleat(a.z0 + 0.8, a.z1 - 0.8);
      const e = criarInimigo(tipo, x, z, true);
      e.entraX = lado < 0 ? a.x0 + 1.6 : a.x1 - 1.6;
      J._spawnT = 0.7;
    }
  }
  if (!J.filaOnda.length && ativos === 0) { J.ondaViva = false; destravar(); }
}

function iniciarChefe() {
  sfx.pato();
  J.chefe = criarChefe(J);
  J.ev('chefe', {});
}

// ─── Jogador ──────────────────────────────────────────────

const ESP_DE = { grave: 'grave', blast: 'blast', microfonia: 'microfonia', grito: 'grito' };

function escolherAlvo(j, dirYaw, maxD = 3.6) {
  let melhor = null, ms = Infinity;
  const cands = [...J.inimigos.filter((e) => !e.morto && !['voa', 'caido', 'levanta'].includes(e.estado))];
  if (J.chefe && J.chefe.vivo) cands.push(J.chefe.alvo());
  for (const e of cands) {
    const dx = e.x - j.x, dz = e.z - j.z, d = Math.hypot(dx, dz) - (e.raio ?? 0.4);
    if (d > maxD) continue;
    const ang = Math.abs(angDif(Math.atan2(dx, dz), dirYaw));
    if (ang > 1.4) continue;
    const s = d + ang * 1.3;
    if (s < ms) { ms = s; melhor = e; }
  }
  return melhor;
}

function iniciarGolpe(j, nome, clip) {
  j.estado = 'golpe'; j.et = 0; j.golpe = nome; j.clip = clip; j.hitIdx = 0; j.acertados = new Set();
  const temInput = Math.hypot(E.x, E.z) > 0.2;
  const dirYaw = temInput ? Math.atan2(E.x, E.z) : j.yaw;
  j.alvo = escolherAlvo(j, dirYaw);
  if (j.alvo) j.yawAlvo = Math.atan2(j.alvo.x - j.x, j.alvo.z - j.z);
  else j.yawAlvo = dirYaw;
  j.anim.tocar(clip, j.velK);
  sfx.vento(clip.hits?.[0]?.knock ?? 0);
  // rastro em cada acerto
  j.rastros = [];
  for (const h of clip.hits ?? []) {
    const ini = Math.max(0, h.t - 0.14) * clip.dur / j.velK, dur = 0.2 * clip.dur / j.velK + 0.04;
    j.rastros.push({ ini, dur, ef: h.ef, feito: false });
  }
}

function entradaAtaque(j) {
  if (E.soco) return 'S';
  if (E.chute) return 'C';
  return null;
}

function passoJogador(dt) {
  const j = J.jog;
  const b = j.b;
  j.et += dt;
  j.invul = Math.max(0, j.invul - dt);
  if (j.hitstop > 0) { j.hitstop -= dt; bufferizar(j); return; }
  const atk = entradaAtaque(j);
  if (atk) { j.fila = atk; j.filaT = 0.35; }
  else if (j.fila) { j.filaT -= dt; if (j.filaT <= 0) j.fila = null; }
  if (E.esquiva) { j.querEsq = 0.2; } else if (j.querEsq) j.querEsq = Math.max(0, j.querEsq - dt);
  if (E.especial) j.querEsp = 0.25; else if (j.querEsp) j.querEsp = Math.max(0, j.querEsp - dt);

  const mx = E.x, mz = E.z, m = Math.hypot(mx, mz);
  const podeEsquivar = !['voa', 'caido', 'levanta', 'especial', 'morto', 'vitoria'].includes(j.estado) && !(j.estado === 'apanha' && j.et < 0.2);
  // Esquiva tem prioridade: corta golpe, travada e reação curta.
  if (j.querEsq > 0 && podeEsquivar && j.estado !== 'esquiva') {
    j.querEsq = 0;
    j.estado = 'esquiva'; j.et = 0; j.esqIni = performance.now();
    j.yaw = m > 0.2 ? Math.atan2(mx, mz) : j.yaw;
    j.anim.tocar(MOV.esquiva, 1);
    j.invul = 0.38; j.esqPerf = 0.2;
    sfx.esquiva(); J.esquivas++;
    poeira(j.x, j.z, 6, '#6a6080', 0.8);
    return;
  }
  // Especial
  if (j.querEsp > 0 && j.mosh >= 100 && ['livre', 'golpe'].includes(j.estado)) {
    j.querEsp = 0; j.mosh = 0;
    const nome = ESP_DE[J.ficha.especial];
    j.estado = 'especial'; j.et = 0; j.espNome = nome; j.espFeito = false; j.espTick = 0;
    j.anim.tocar(ESPECIAIS[nome], 1);
    if (ESPECIAIS[nome].instr) b.instrumentoNaMao(true);
    j.invul = 1.2; J.especialUsado = true;
    J.ev('especial', { nome });
    return;
  }

  switch (j.estado) {
    case 'livre': {
      const vel = 4.1 * j.velK;
      j.anim.guarda = vivos().length > 0 || J.chefe?.vivo || J.fase === 0;
      if (m > 0.05) {
        j.x += mx * vel * dt; j.z += mz * vel * dt;
        const alvo = Math.atan2(mx, mz);
        j.yaw += angDif(alvo, j.yaw) * Math.min(1, dt * 14);
        j.velMov = vel * m;
      } else j.velMov = 0;
      if (j.fila) {
        const k = j.fila; j.fila = null;
        // esquiva + soco = voadora (até 0,25 s depois do rolamento)
        if (k === 'S' && j.posEsq > 0) { j.posEsq = 0; iniciarGolpe(j, 'voadora', GOLPES.voadora); break; }
        if (J.contraJanela > 0) { contraAtaque(j); break; }
        if (j.comboT <= 0) j.seq = '';
        j.seq = (j.seq.length >= 3 ? '' : j.seq) + k;
        const g = golpeDoCombo(j.seq);
        iniciarGolpe(j, g, GOLPES[g]);
        if (k === 'C') J.chutes++;
      }
      break;
    }
    case 'golpe': {
      const c = j.clip, u = j.anim.u;
      j.velMov = 0;
      // gira para o alvo
      j.yaw += angDif(j.yawAlvo, j.yaw) * Math.min(1, dt * 22);
      // avanço com ímã: nunca passa do ponto "encostado"
      for (const [a0, a1, v] of c.avanco ?? []) {
        if (u >= a0 && u <= a1) {
          let passo = v * j.velK * dt;
          if (j.alvo) {
            const d = Math.hypot(j.alvo.x - j.x, j.alvo.z - j.z) - (j.alvo.raio ?? 0.4) - j.raio - 0.15;
            passo = Math.min(passo, Math.max(0, d));
          }
          j.x += Math.sin(j.yaw) * passo; j.z += Math.cos(j.yaw) * passo;
        }
      }
      // rastros
      for (const r of j.rastros) if (!r.feito && j.et >= r.ini) { r.feito = true; const ef = r.ef; rastro(() => [junta(j, ef, V3()), junta(j, ef, V3(), true)], J.jog.b.cor ?? '#ffffff', r.dur); }
      // acertos
      while (j.hitIdx < (c.hits?.length ?? 0) && u >= c.hits[j.hitIdx].t) { acertarDoJogador(j, c.hits[j.hitIdx]); j.hitIdx++; }
      // encadeia
      if (j.fila && u >= (c.cancel ?? 0.6)) {
        const k = j.fila; j.fila = null;
        if (J.contraJanela > 0) { contraAtaque(j); break; }
        if (j.seq.length >= 3 || j.golpe === 'voadora' || j.golpe === 'contra') j.seq = '';
        j.seq += k;
        const g = golpeDoCombo(j.seq);
        if (j.seq.length === 3) { const n = comboNomeado(j.seq); if (n) { J.combosFeitos.add(j.seq); J.ev('combo', { nome: n.nome }); } }
        iniciarGolpe(j, g, GOLPES[g]);
        if (k === 'C') J.chutes++;
        break;
      }
      if (j.anim.acabou) { j.estado = 'livre'; j.comboT = 0.45; }
      break;
    }
    case 'esquiva': {
      const k = 1 - j.et / 0.5;
      const v = 8.5 * Math.max(0, k) * j.velK;
      j.x += Math.sin(j.yaw) * v * dt; j.z += Math.cos(j.yaw) * v * dt;
      j.velMov = 0;
      if (j.anim.acabou || j.et > 0.5) { j.estado = 'livre'; j.posEsq = 0.25; if (j.fila === 'S') { j.fila = null; j.posEsq = 0; iniciarGolpe(j, 'voadora', GOLPES.voadora); } }
      break;
    }
    case 'especial': {
      const c = ESPECIAIS[j.espNome], u = j.anim.u;
      especial(j, c, u, dt);
      if (j.anim.acabou) { j.estado = 'livre'; b.instrumentoNaMao(false); for (let i = 0; i < 2; i++) desligarFeixe(i); }
      break;
    }
    case 'apanha':
      if (j.et > j.atordoa) j.estado = 'livre';
      break;
    case 'voa':
      if (j.anim.acabou) { j.estado = 'caido'; j.et = 0; j.anim.tocar(MOV.caido); sfx.chao(); poeira(j.x, j.z, 10); tremer(0.25); }
      break;
    case 'caido':
      if (j.et > 0.55 && j.vida > 0) { j.estado = 'levanta'; j.et = 0; j.anim.tocar(MOV.levanta, 1.1); }
      if (j.vida <= 0 && j.et > 1.1) { j.estado = 'morto'; J.ev('morreu', {}); }
      break;
    case 'levanta':
      if (j.anim.acabou) { j.estado = 'livre'; j.invul = 0.8; }
      break;
    case 'pega':
      if (j.anim.acabou) j.estado = 'livre';
      break;
  }
  j.posEsq = Math.max(0, (j.posEsq ?? 0) - dt);
  j.comboT = (j.comboT ?? 0) - dt;
  // empurrão (recuo) decai
  j.x += j.vx * dt; j.z += j.vz * dt;
  const amort = Math.exp(-7 * dt); j.vx *= amort; j.vz *= amort;
  limitar(J.cen, j, j.raio, J.travada);
}

function bufferizar(j) {
  const atk = entradaAtaque(j);
  if (atk) { j.fila = atk; j.filaT = 0.4; }
  if (E.esquiva) { j.querEsq = 0.25; j.hitstop = 0; } // a esquiva corta a travada
}

function contraAtaque(j) {
  J.contraJanela = 0;
  const alvo = escolherAlvo(j, j.yaw, 7) ?? escolherAlvo(j, j.yaw + Math.PI, 7);
  if (alvo) {
    // teleporta pra frente do alvo
    const a = Math.atan2(j.x - alvo.x, j.z - alvo.z);
    const d = (alvo.raio ?? 0.4) + j.raio + 0.35;
    poeira(j.x, j.z, 8, '#9b5cff', 1.2);
    j.x = alvo.x + Math.sin(a) * d; j.z = alvo.z + Math.cos(a) * d;
    brilho(V3().set(j.x, 1, j.z), j.b.cor, 2.4, 0.3);
  }
  J.lento = Math.max(J.lento, 0.35);
  sfx.contra();
  J.ev('texto', { k: 'hud.contra' });
  iniciarGolpe(j, 'contra', GOLPES.contra);
  if (alvo) { j.alvo = alvo; j.yawAlvo = Math.atan2(alvo.x - j.x, alvo.z - j.z); j.yaw = j.yawAlvo; }
}

const _p = V3(), _d = V3();
function acertarDoJogador(j, h0) {
  const h = { ...h0, alc: h0.alc * (j.alc ?? 1) };
  const forca = j.forca;
  const dano = Math.max(1, Math.round(7 * h.peso * forca));
  let acertou = false;
  const fy = Math.sin(j.yaw), fz = Math.cos(j.yaw);
  const alvos = J.inimigos.filter((e) => !e.morto);
  for (const e of alvos) {
    if (['voa', 'caido', 'levanta'].includes(e.estado) && !e.papelao) continue;
    const dx = e.x - j.x, dz = e.z - j.z, d = Math.hypot(dx, dz);
    if (d > h.alc + e.raio + 0.1) continue;
    const ang = Math.abs(angDif(Math.atan2(dx, dz), j.yaw)) * 180 / Math.PI;
    if (ang > h.arco && d > e.raio + 0.25) continue;
    acertou = true;
    ferir(e, dano, h.knock, j, h);
  }
  // chefe
  if (J.chefe && J.chefe.vivo) {
    const c = J.chefe.alvo();
    const dx = c.x - j.x, dz = c.z - j.z, d = Math.hypot(dx, dz);
    const ang = Math.abs(angDif(Math.atan2(dx, dz), j.yaw)) * 180 / Math.PI;
    if (d < h.alc + c.raio + 0.15 && (ang < h.arco + 15 || d < c.raio + 0.5)) {
      acertou = true;
      const contato = junta(j, h.ef, _p);
      J.chefe.ferir(dano, h.knock, contato, j);
      hitstop(j, null, h.knock);
      faiscas(contato, _d.set(fy, 0, fz), j.b.cor, h.knock >= 1 ? 1.4 : 0.8);
      contarAcerto(dano);
    }
  }
  // quebráveis
  for (const q of J.cen.quebraveis) {
    if (q.quebrado) continue;
    const dx = q.x - j.x, dz = q.z - j.z, d = Math.hypot(dx, dz);
    if (d > h.alc + q.r + 0.2) continue;
    const ang = Math.abs(angDif(Math.atan2(dx, dz), j.yaw)) * 180 / Math.PI;
    if (ang > h.arco + 20) continue;
    acertou = true;
    q.vida -= dano; q.pisca = 0.15; q.treme = 0.25;
    const contato = junta(j, h.ef, _p);
    faiscas(contato, _d.set(fy, 0, fz), '#e8c27a', 0.6);
    sfx.acerto(0);
    hitstop(j, null, 0);
    if (q.vida <= 0) quebrar(q);
  }
  // bombas de gás: chuta de volta
  for (const bo of J.bombas) {
    if (bo.estourou || bo.chutada) continue;
    const dx = bo.x - j.x, dz = bo.z - j.z, d = Math.hypot(dx, dz);
    if (d > h.alc + 0.4) continue;
    const ang = Math.abs(angDif(Math.atan2(dx, dz), j.yaw)) * 180 / Math.PI;
    if (ang > h.arco + 25) continue;
    devolverBomba(bo, j);
    acertou = true;
  }
  if (!acertou) sfx.vento(0);
}

function contarAcerto(dano) {
  const j = J.jog;
  J.acertos++;
  J.combo++; J.comboVida = 1.6; J.comboMax = Math.max(J.comboMax, J.combo);
  j.mosh = Math.min(100, j.mosh + MOSH_POR_ACERTO);
  J.pontos += dano * 10;
}

function hitstop(atk, vit, knock) {
  const t = knock >= 2 ? 0.13 : knock === 1 ? 0.1 : 0.07;
  if (atk) atk.hitstop = Math.max(atk.hitstop, t);
  if (vit) { vit.hitstop = Math.max(vit.hitstop, t); vit.treme = t; }
  tremer(knock >= 2 ? 0.45 : knock === 1 ? 0.28 : 0.16);
}

/** Inimigo leva golpe. */
function ferir(e, dano, knock, atk, h) {
  const contato = h ? junta(atk, h.ef, _p).clone() : V3().set(e.x, 1.1, e.z);
  const dir = _d.set(e.x - atk.x, 0, e.z - atk.z).normalize();
  if (e.papelao) {
    e.vida -= dano; e.vb += (knock >= 1 ? 7 : 4); e.flash = 0.12; e.hitstop = 0.06;
    faiscas(contato, dir, '#e8c27a', 0.7);
    sfx.acerto(knock);
    if (atk === J.jog) { hitstop(atk, e, knock); contarAcerto(dano); }
    if (e.vida <= 0) { e.vida = e.max; e.vb += 10; poeira(e.x, e.z, 8, '#b98a52'); }
    return;
  }
  // corte: acertar na segunda metade da preparação interrompe o golpe
  let interrompeu = false;
  if (e.estado === 'prepara' && e.et > e.prepDur * 0.4) { interrompeu = true; dano = Math.round(dano * 1.4); cancelarAviso(e.aviso); }
  e.vida -= dano;
  e.flash = 0.1;
  e.b.setFlash(1);
  hitstop(atk === J.jog ? atk : null, e, knock);
  faiscas(contato, dir, atk.b?.cor ?? '#fff', knock >= 1 ? 1.3 : 0.7);
  sfx.acerto(knock);
  if (atk === J.jog) contarAcerto(dano);
  if (interrompeu) { J.ev('texto', { k: 'hud.interrompeu' }); knock = Math.max(knock, 1); }
  // aguenta: PM só balança nos leves e trava a cada 3
  let k = knock;
  if (k === 0 && e.poise > 0) { e.golpesLevados++; if (e.golpesLevados % (e.poise + 1) !== 0) { e.anim.reagir(false, Math.random() < 0.5 ? 1 : -1); e.vx += dir.x * 0.8; e.vz += dir.z * 0.8; if (e.vida <= 0) matar(e, atk, dir); return; } }
  liberarToken(e);
  if (e.aviso) { cancelarAviso(e.aviso); e.aviso = null; }
  if (e.vida <= 0) { matar(e, atk, dir); return; }
  if (k >= 2) derrubar(e, dir, 5.5);
  else if (k === 1) { e.estado = 'apanha'; e.et = 0; e.atordoa = 0.5; e.anim.parar(); e.anim.reagir(true, 1); e.vx += dir.x * 3.2; e.vz += dir.z * 3.2; }
  else { e.estado = 'apanha'; e.et = 0; e.atordoa = 0.28; e.anim.parar(); e.anim.reagir(false, Math.random() < 0.5 ? 1 : -1); e.vx += dir.x * 1.6; e.vz += dir.z * 1.6; }
}

function derrubar(e, dir, v) {
  e.estado = 'voa'; e.et = 0; e.anim.tocar(MOV.voa, 1); e.anim.guarda = false;
  e.vx = dir.x * v; e.vz = dir.z * v;
  e.yaw = Math.atan2(-dir.x, -dir.z);
}

function matar(e, atk, dir) {
  e.morto = true; e.vida = 0;
  derrubar(e, dir, 6.5);
  J.pontos += e.f.pontos;
  J.jog.mosh = Math.min(100, J.jog.mosh + MOSH_POR_KO);
  liberarToken(e);
  // coxinha só cai de policial
  if (Math.random() < 0.3) soltarItem('coxinha', e.x, e.z);
}

function liberarToken(e) { if (J.token === e) J.token = null; }

function passoInimigos(dt) {
  const j = J.jog;
  const lento = J.lento > 0 ? 0.28 : 1;
  for (const e of J.inimigos) {
    const edt = dt * lento;
    if (e.papelao) { passoPapelao(e, edt); continue; }
    e.et += edt;
    e.flash = Math.max(0, e.flash - dt);
    e.b.setFlash(Math.max(0, e.flash / 0.1));
    if (e.hitstop > 0) { e.hitstop -= dt; continue; }
    const dx = j.x - e.x, dz = j.z - e.z, d = Math.hypot(dx, dz);
    const olhar = Math.atan2(dx, dz);
    e.velMov = 0;
    switch (e.estado) {
      case 'entra': {
        const alvo = e.entraX ?? e.x;
        const s = Math.sign(alvo - e.x);
        e.x += s * e.f.vel * 1.2 * edt;
        e.yaw = s > 0 ? Math.PI / 2 : -Math.PI / 2;
        e.velMov = e.f.vel * 1.2;
        if (Math.abs(alvo - e.x) < 0.2 || e.et > 3) { e.estado = 'cerca'; e.et = 0; }
        break;
      }
      case 'cerca': {
        e.recarga -= edt;
        if (j.estado === 'morto') { e.yaw += angDif(olhar, e.yaw) * Math.min(1, edt * 6); break; }
        if (e.f.longe) {
          // fica longe e arremessa
          const quer = 6.5;
          const ang = Math.atan2(e.x - j.x, e.z - j.z) + edt * 0.25;
          const tx = j.x + Math.sin(ang) * quer, tz = j.z + Math.cos(ang) * quer;
          mover(e, tx, tz, e.f.vel, edt);
          e.yaw += angDif(olhar, e.yaw) * Math.min(1, edt * 6);
          if (e.recarga <= 0 && d < 10) iniciarAtaque(e, 'arremesso');
          break;
        }
        // espera a vez (só um bate de cada vez) rodeando
        e.ang += edt * 0.35 * (e.id % 2 ? 1 : -1);
        const tx = j.x + Math.sin(e.ang) * e.raioCerco, tz = j.z + Math.cos(e.ang) * e.raioCerco;
        mover(e, tx, tz, e.f.vel * 0.7, edt);
        e.yaw += angDif(olhar, e.yaw) * Math.min(1, edt * 6);
        if (e.recarga <= 0 && ['livre', 'golpe', 'esquiva'].includes(j.estado)) {
          const atacando = J.inimigos.filter((o) => !o.morto && ['vai', 'prepara', 'golpe'].includes(o.estado) && !o.f?.longe).length;
          const vagas = vivos().length >= 4 ? 2 : 1;
          if (atacando < vagas) { J.token = e; e.estado = 'vai'; e.et = 0; }
        }
        break;
      }
      case 'vai': {
        mover(e, j.x, j.z, e.f.vel * 1.15, edt, e.f.alc * 0.8);
        e.yaw += angDif(olhar, e.yaw) * Math.min(1, edt * 8);
        if (d < e.f.alc + j.raio * 0.5) {
          const g = e.f.golpes[e.tipo === 'pm' && Math.random() < 0.3 ? 1 : 0];
          iniciarAtaque(e, g);
        } else if (e.et > 3.5) { liberarToken(e); e.estado = 'cerca'; e.recarga = 0.8; }
        break;
      }
      case 'prepara':
      case 'golpe': {
        const c = e.clip, u = e.anim.u;
        if (u < (c.preparo ?? 0.4)) e.yaw += angDif(olhar, e.yaw) * Math.min(1, edt * 5);
        else if (e.estado === 'prepara') e.estado = 'golpe';
        for (const [a0, a1, v] of c.avanco ?? []) if (u >= a0 && u <= a1) { const passo = Math.min(v * edt, Math.max(0, d - j.raio - e.raio - 0.1)); e.x += Math.sin(e.yaw) * passo; e.z += Math.cos(e.yaw) * passo; }
        if (c.solta && !e.soltou && u >= c.solta) { e.soltou = true; arremessar(e); }
        if (c.hits && e.hitIdx < c.hits.length && u >= c.hits[e.hitIdx].t) { golpeInimigo(e, c.hits[e.hitIdx]); e.hitIdx++; }
        if (e.anim.acabou) {
          // PM pode emendar a varrida
          if (e.tipo === 'pm' && e.golpeNome === 'cassetada' && Math.random() < 0.5 && d < 2.4) { iniciarAtaque(e, 'varrida'); break; }
          liberarToken(e); e.estado = 'cerca'; e.et = 0;
          e.recarga = aleat(...e.f.recarga);
        }
        break;
      }
      case 'apanha':
        if (e.et > e.atordoa) { e.estado = 'cerca'; e.et = 0; e.recarga = Math.max(e.recarga, 0.5); }
        break;
      case 'tonto':
        if (e.et > e.atordoa) { e.estado = 'cerca'; e.et = 0; e.anim.parar(); e.anim.guarda = true; }
        else if (Math.random() < edt * 4) estrelas(V3().set(e.x, 2.0 * e.b.s, e.z));
        break;
      case 'voa':
        if (e.anim.acabou) { e.estado = 'caido'; e.et = 0; e.anim.tocar(MOV.caido); sfx.chao(); poeira(e.x, e.z, 10); tremer(0.18); }
        break;
      case 'caido':
        if (e.morto) {
          if (e.et > 1.2) e.b.setSome(Math.min(1, (e.et - 1.2) / 0.8));
          if (e.et > 2.1) e.remover = true;
        } else if (e.et > 0.8) { e.estado = 'levanta'; e.et = 0; e.anim.tocar(MOV.levanta); }
        break;
      case 'levanta':
        if (e.anim.acabou) { e.estado = 'cerca'; e.et = 0; e.anim.guarda = true; e.recarga = aleat(0.8, 1.6); }
        break;
    }
    e.x += e.vx * edt; e.z += e.vz * edt;
    const a = Math.exp(-6 * edt); e.vx *= a; e.vz *= a;
    if (!e.morto && e.estado !== 'entra') limitar(J.cen, e, e.raio, J.travada);
  }
  // corpos com volume: se empurram (menos quem está no chão ou rolando)
  const corpos = J.inimigos.filter((e) => !e.morto && !e.papelao && !['voa', 'caido'].includes(e.estado));
  if (!['esquiva', 'voa', 'caido'].includes(j.estado)) corpos.push(j);
  for (let a = 0; a < corpos.length; a++) for (let b = a + 1; b < corpos.length; b++) {
    const p = corpos[a], q = corpos[b];
    const dx = q.x - p.x, dz = q.z - p.z, rr = p.raio + q.raio;
    const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-6) {
      const d = Math.sqrt(d2), s = (rr - d) / d * 0.5;
      const kp = p === j ? 0.25 : 1, kq = q === j ? 0.25 : 1;
      p.x -= dx * s * kp; p.z -= dz * s * kp; q.x += dx * s * kq; q.z += dz * s * kq;
    }
  }
  J.inimigos = J.inimigos.filter((e) => { if (e.remover) { M.scene.remove(e.b.grupo); e.b.descartar(); return false; } return true; });
}

function mover(e, tx, tz, vel, dt, parar = 0) {
  const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
  if (d < 0.05 + parar) return;
  const s = Math.min(vel * dt, d - parar);
  e.x += (dx / d) * s; e.z += (dz / d) * s;
  e.velMov = vel;
}

function iniciarAtaque(e, nome) {
  const c = GOLPES_POLICIA[nome];
  e.estado = 'prepara'; e.et = 0; e.clip = c; e.golpeNome = nome; e.hitIdx = 0; e.soltou = false;
  e.prepDur = (c.preparo ?? 0.4) * c.dur;
  e.anim.tocar(c, 1);
  if (c.hits) {
    const h = c.hits[0];
    const yaw = e.yaw;
    e.aviso = aviso('leque', e.x, e.z, { raio: h.alc + 0.5, ang: (h.arco * Math.PI) / 180, yaw, dur: h.t * c.dur, cor: '#ff3b4e', segue: (a) => { a.m.position.set(e.x, 0.035, e.z); a.m.rotation.y = e.yaw; } });
  }
}

function golpeInimigo(e, h) {
  const j = J.jog;
  e.aviso = null;
  const dx = j.x - e.x, dz = j.z - e.z, d = Math.hypot(dx, dz);
  const ang = Math.abs(angDif(Math.atan2(dx, dz), e.yaw)) * 180 / Math.PI;
  sfx.vento(1);
  if (d > h.alc + j.raio || ang > h.arco + 10) return;
  if (['voa', 'caido', 'levanta', 'morto'].includes(j.estado)) return;
  if (j.invul > 0) {
    // esquiva perfeita: o golpe passou bem no começo do rolamento
    if (j.estado === 'esquiva' && j.et < 0.24) esquivaPerfeita();
    return;
  }
  ferirJogador(h.dano ?? 8, h.knock, e, h);
}

export function esquivaPerfeita() {
  if (J.lento > 0.1) return;
  J.lento = 0.7; J.contraJanela = 1.0; J.perfeitas++;
  J.jog.mosh = Math.min(100, J.jog.mosh + 20);
  sfx.perfeita();
  J.ev('texto', { k: 'hud.esquiva' });
  anel(J.jog.x, J.jog.z, '#3df0e6', 2.4, 0.6, 0.25);
}

export function ferirJogador(dano, knock, de, h) {
  const j = J.jog;
  if (J.god || J.fim) return;
  if (j.invul > 0 || ['voa', 'caido', 'levanta', 'morto', 'vitoria'].includes(j.estado)) return;
  j.vida -= dano; J.dano += dano; J.combo = 0;
  j.b.setFlash(0.7); j.flash = 0.1;
  const dir = _d.set(j.x - de.x, 0, j.z - de.z).normalize();
  const contato = V3().set(j.x - dir.x * 0.2, 1.2, j.z - dir.z * 0.2);
  faiscas(contato, dir, '#ff3b4e', 1);
  sfx.acerto(knock); sfx.dano();
  hitstop(de.anim ? de : null, j, knock);
  J.ev('dano', { dano });
  j.invul = 0.35;
  if (j.estado === 'especial') { j.b.instrumentoNaMao(false); for (let i = 0; i < 2; i++) desligarFeixe(i); }
  if (j.vida <= 0 || knock >= 1) {
    if (j.vida <= 0) j.vida = 0;
    j.estado = 'voa'; j.et = 0; j.anim.tocar(MOV.voa, 1);
    j.vx = dir.x * 5; j.vz = dir.z * 5; j.yaw = Math.atan2(-dir.x, -dir.z);
  } else {
    j.estado = 'apanha'; j.et = 0; j.atordoa = 0.3; j.anim.parar(); j.anim.reagir(false, 1);
    j.vx = dir.x * 2; j.vz = dir.z * 2;
  }
}

// ─── Papelão do treino ────────────────────────────────────

function passoPapelao(e, dt) {
  const pv = e.obj.userData.pivo;
  e.flash = Math.max(0, e.flash - dt);
  e.obj.userData.flash.value = e.flash > 0 ? 1 : 0;
  // mola
  e.vb += (-e.balanco * 60 - e.vb * 6) * dt;
  e.balanco += e.vb * dt;
  pv.rotation.x = -e.balanco * 0.12;
  // no tutorial, o papelão "bate" para treinar a esquiva perfeita
  const j = J.jog;
  if (J.treinoEsquiva) {
    e.recarga -= dt;
    const d = Math.hypot(j.x - e.x, j.z - e.z);
    e.obj.rotation.y = Math.atan2(j.x - e.x, j.z - e.z);
    if (e.recarga <= 0 && d < 2.4 && !e.prep) {
      e.prep = 0.9;
      e.aviso = aviso('leque', e.x, e.z, { raio: 1.9, ang: 0.8, yaw: e.obj.rotation.y, dur: 0.9, cor: '#ff3b4e' });
    }
    if (e.prep) {
      e.prep -= dt;
      pv.rotation.x = -0.35 * (1 - e.prep / 0.9);
      if (e.prep <= 0) {
        e.prep = 0; e.recarga = aleat(1.6, 2.4); e.vb = 18;
        const dd = Math.hypot(j.x - e.x, j.z - e.z);
        const ang = Math.abs(angDif(Math.atan2(j.x - e.x, j.z - e.z), e.obj.rotation.y));
        sfx.vento(1);
        if (dd < 1.9 + j.raio && ang < 0.9) {
          if (j.invul > 0 && j.estado === 'esquiva') esquivaPerfeita();
          else if (j.invul <= 0) ferirJogador(3, 0, e, null);
        }
      }
    }
  }
}

// ─── Especiais ────────────────────────────────────────────

const _a = V3(), _b = V3();
function especial(j, c, u, dt) {
  const ef = c.efeito;
  const nome = j.espNome;
  if (nome === 'grave') {
    if (!j.espFeito && u >= ef.t) {
      j.espFeito = true;
      sfx.grave(); tremer(0.9);
      anel(j.x, j.z, P.neon_roxo, 7, 0.8, 0.8); anel(j.x, j.z, '#ffffff', 4, 0.45, 0.3);
      poeira(j.x + Math.sin(j.yaw) * 0.9, j.z + Math.cos(j.yaw) * 0.9, 20, '#6a5a8a', 2.4);
      for (const e of J.inimigos) if (!e.morto && Math.hypot(e.x - j.x, e.z - j.z) < 7.5) {
        if (e.papelao) { ferir(e, 30, 2, j, null); continue; }
        ferir(e, Math.round(22 * j.forca), 2, j, null);
      }
      if (J.chefe?.vivo && Math.hypot(J.chefe.x - j.x, J.chefe.z - j.z) < 8) J.chefe.ferir(Math.round(30 * j.forca), 1, V3().set(J.chefe.x, 1, J.chefe.z), j);
      for (const bo of J.bombas) if (!bo.estourou && Math.hypot(bo.x - j.x, bo.z - j.z) < 7) devolverBomba(bo, j);
    }
  } else if (nome === 'blast') {
    if (u >= ef.t && u <= ef.ate) {
      j.espTick -= dt;
      if (j.espTick <= 0) {
        j.espTick = 0.07;
        const fx = Math.sin(j.yaw), fz = Math.cos(j.yaw);
        const p = _a.set(j.x + fx * 1.0 + (Math.random() - 0.5) * 0.8, 0.9 + Math.random() * 0.6, j.z + fz * 1.0 + (Math.random() - 0.5) * 0.8);
        faiscas(p, _b.set(fx, 0, fz), P.laranja, 0.5);
        for (const e of J.inimigos) {
          if (e.morto) continue;
          const dx = e.x - j.x, dz = e.z - j.z, d = Math.hypot(dx, dz);
          if (d < 2.6 && Math.abs(angDif(Math.atan2(dx, dz), j.yaw)) < 0.9) ferir(e, Math.max(2, Math.round(3.2 * j.forca)), u > ef.ate - 0.08 ? 2 : 0, j, null);
        }
        if (J.chefe?.vivo) { const c2 = J.chefe; const d = Math.hypot(c2.x - j.x, c2.z - j.z); if (d < 3.4) c2.ferir(Math.round(4 * j.forca), 0, p.clone(), j); }
      }
    }
    if (!j.espFeito && u >= ef.t) { j.espFeito = true; sfx.blast(); }
  } else if (nome === 'microfonia') {
    if (u >= ef.t && u <= ef.ate) {
      const fx = Math.sin(j.yaw), fz = Math.cos(j.yaw);
      const de = _a.set(j.x + fx * 0.8, 1.15 * j.b.s, j.z + fz * 0.8);
      const para = _b.set(j.x + fx * 14, 1.15 * j.b.s, j.z + fz * 14);
      const k = Math.min(1, (u - ef.t) / 0.08) * Math.min(1, (ef.ate - u) / 0.08);
      ligarFeixe(0, de, para, P.neon_ciano, 0.28 + Math.sin(u * 80) * 0.04, k);
      if (!j.espFeito) { j.espFeito = true; sfx.microfonia(); tremer(0.4); }
      j.espTick -= dt;
      if (j.espTick <= 0) {
        j.espTick = 0.12;
        for (const e of J.inimigos) {
          if (e.morto) continue;
          const rx = e.x - j.x, rz = e.z - j.z, ao = rx * fx + rz * fz, lat = Math.abs(rx * fz - rz * fx);
          if (ao > 0 && ao < 14 && lat < 0.9) ferir(e, Math.round(5 * j.forca), u > ef.ate - 0.15 ? 2 : 0, j, null);
        }
        if (J.chefe?.vivo) { const c2 = J.chefe; const rx = c2.x - j.x, rz = c2.z - j.z, ao = rx * fx + rz * fz, lat = Math.abs(rx * fz - rz * fx); if (ao > 0 && ao < 14 && lat < 1.6) c2.ferir(Math.round(6 * j.forca), 0, V3().set(c2.x, 1.2, c2.z), j); }
        for (let i = 0; i < 4; i++) { const s = Math.random() * 14; brilho(V3().set(j.x + fx * s, 1.15, j.z + fz * s), P.neon_ciano, 0.5, 0.15); }
      }
    } else desligarFeixe(0);
  } else if (nome === 'grito') {
    if (!j.espFeito && u >= ef.t) {
      j.espFeito = true;
      sfx.grito(); tremer(0.7);
      for (let i = 0; i < 4; i++) setTimeout(() => anel(j.x, j.z, P.vermelho, 9, 0.7, 0.4), i * 110);
      for (const e of J.inimigos) {
        if (e.morto || Math.hypot(e.x - j.x, e.z - j.z) > 9.5) continue;
        if (e.papelao) { ferir(e, 10, 1, j, null); continue; }
        e.vida -= Math.round(8 * j.forca); liberarToken(e);
        if (e.aviso) cancelarAviso(e.aviso);
        if (e.vida <= 0) { matar(e, j, V3().set(e.x - j.x, 0, e.z - j.z).normalize()); continue; }
        e.estado = 'tonto'; e.et = 0; e.atordoa = 3.2; e.anim.tocar(MOV.tonto, 1);
      }
      if (J.chefe?.vivo) J.chefe.atordoar(2.0);
    }
  }
}

// ─── Bomba de gás ─────────────────────────────────────────

const GEO_BOMBA = capsula(0.07, 0.07, 0.2, 10);
function arremessar(e) {
  const j = J.jog;
  const tx = j.x + (j.vx * 0.1) + aleat(-0.6, 0.6), tz = j.z + aleat(-0.6, 0.6);
  const obj = new THREE.Mesh(GEO_BOMBA, matToon('#5a6a4a', { rim: 0.6 }));
  obj.castShadow = true;
  obj.add(new THREE.Mesh(GEO_BOMBA, matContorno(P.preto, 0.01)));
  M.scene.add(obj);
  const voo = 1.0;
  const bo = { obj, x: e.x, z: e.z, y: 1.8, x0: e.x, z0: e.z, tx, tz, t: 0, voo, pavio: 1.0, estourou: false, chutada: false, dono: e };
  bo.aviso = aviso('circulo', tx, tz, { raio: 1.8, dur: voo + bo.pavio, cor: '#b6ff3d' });
  J.bombas.push(bo);
}
function devolverBomba(bo, j) {
  // vai pra cima do policial mais perto
  let alvo = null, md = 1e9;
  for (const e of J.inimigos) { if (e.morto || e.papelao) continue; const d = Math.hypot(e.x - bo.x, e.z - bo.z); if (d < md) { md = d; alvo = e; } }
  bo.chutada = true; bo.x0 = bo.x; bo.z0 = bo.z; bo.t = 0; bo.voo = 0.6;
  if (alvo) { bo.tx = alvo.x; bo.tz = alvo.z; } else { bo.tx = bo.x + Math.sin(j.yaw) * 6; bo.tz = bo.z + Math.cos(j.yaw) * 6; }
  cancelarAviso(bo.aviso); bo.aviso = null;
  sfx.acerto(1); tremer(0.2);
  faiscas(V3().set(bo.x, 0.3, bo.z), V3().set(bo.tx - bo.x, 0, bo.tz - bo.z).normalize(), '#b6ff3d', 0.6);
  J.ev('texto', { k: 'golpes.bomba', curto: true });
}
function passoBombas(dt) {
  for (const bo of J.bombas) {
    if (bo.estourou) continue;
    if (bo.t < bo.voo) {
      bo.t += dt;
      const u = Math.min(1, bo.t / bo.voo);
      bo.x = bo.x0 + (bo.tx - bo.x0) * u; bo.z = bo.z0 + (bo.tz - bo.z0) * u;
      bo.y = (bo.chutada ? 0.3 : 1.8) * (1 - u) + Math.sin(u * Math.PI) * (bo.chutada ? 1.2 : 2.2) + 0.08;
      bo.obj.rotation.x += dt * 14; bo.obj.rotation.z += dt * 9;
      if (u >= 1) { sfx.chao(); poeira(bo.x, bo.z, 4); if (bo.chutada) estourar(bo); }
    } else {
      bo.pavio -= dt; bo.y = 0.08;
      if (Math.random() < dt * 30) fumaca(bo.x, 0.2, bo.z, '#c8d4b0', 0.25, 0.6, aleat(-0.5, 0.5), 0.8, aleat(-0.5, 0.5));
      if (Math.random() < dt * 4) sfx.gas();
      if (bo.pavio <= 0) estourar(bo);
    }
    bo.obj.position.set(bo.x, bo.y, bo.z);
  }
  J.bombas = J.bombas.filter((b) => { if (b.estourou) { M.scene.remove(b.obj); return false; } return true; });
  // nuvens de gás
  const j = J.jog;
  for (const nv of J.nuvens) {
    nv.t += dt;
    if (nv.t > nv.dur) { nv.vivo = false; continue; }
    if (Math.random() < dt * 12) { const a = Math.random() * 6.28, r = Math.random() * nv.r; fumaca(nv.x + Math.cos(a) * r, 0.25 + Math.random() * 0.5, nv.z + Math.sin(a) * r, nv.amiga ? '#9ab070' : '#7a8a68', 0.55 + Math.random() * 0.4, 1.5, 0, 0.12, 0); }
    nv.tick -= dt;
    if (nv.tick <= 0) {
      nv.tick = 0.5;
      if (!nv.amiga && Math.hypot(j.x - nv.x, j.z - nv.z) < nv.r && j.estado !== 'esquiva') ferirJogador(3, 0, { x: nv.x, z: nv.z }, null);
      if (nv.amiga) for (const e of J.inimigos) if (!e.morto && !e.papelao && Math.hypot(e.x - nv.x, e.z - nv.z) < nv.r) { ferir(e, 5, 0, { x: nv.x, z: nv.z, b: { cor: '#b6ff3d' } }, null); if (e.estado !== 'tonto' && !e.morto) { e.estado = 'tonto'; e.et = 0; e.atordoa = 1.4; e.anim.tocar(MOV.tonto); } }
    }
  }
  J.nuvens = J.nuvens.filter((n) => n.vivo !== false);
}
function estourar(bo) {
  bo.estourou = true;
  sfx.estouro(); tremer(0.25);
  anel(bo.x, bo.z, '#b6ff3d', 2.2, 0.5, 0.3);
  J.nuvens.push({ x: bo.x, z: bo.z, r: 1.8, t: 0, dur: 4, tick: 0.2, amiga: bo.chutada, vivo: true });
  for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28; fumaca(bo.x, 0.3, bo.z, '#8a9a78', 0.55, 1.4, Math.cos(a) * 2.2, 0.5, Math.sin(a) * 2.2); }
}

// ─── Itens e quebráveis ───────────────────────────────────

function modeloItem(tipo) {
  const g = new THREE.Group();
  const add = (geo, cor, p, s, r) => { const m = new THREE.Mesh(geo, matToon(cor, { rim: 0.6 })); m.castShadow = true; if (p) m.position.set(...p); if (s) m.scale.set(...s); if (r) m.rotation.set(...r); m.add(new THREE.Mesh(geo, matContorno(P.preto, 0.008))); g.add(m); return m; };
  if (tipo === 'cafe') { add(new THREE.CylinderGeometry(0.1, 0.075, 0.22, 14), P.branco, [0, 0.11, 0]); add(new THREE.CylinderGeometry(0.104, 0.104, 0.05, 14), P.chocolate, [0, 0.16, 0]); add(new THREE.CylinderGeometry(0.11, 0.11, 0.025, 14), P.vermelho, [0, 0.235, 0]); }
  else if (tipo === 'coxinha') { add(new THREE.SphereGeometry(0.13, 14, 10), '#e08a3c', [0, 0.12, 0], [1, 1, 1]); add(new THREE.ConeGeometry(0.1, 0.18, 14), '#e08a3c', [0, 0.28, 0]); }
  else if (tipo === 'pastel') add(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 20, 1, false, 0, Math.PI), '#f0c060', [0, 0.06, 0], null, [0, 0, 0]);
  else if (tipo === 'caldo') { add(new THREE.CylinderGeometry(0.09, 0.08, 0.26, 14), '#c8d870', [0, 0.13, 0]); add(new THREE.CylinderGeometry(0.01, 0.01, 0.2, 6), P.vermelho, [0.04, 0.3, 0], null, [0, 0, 0.2]); }
  else if (tipo === 'caramelo') { add(new THREE.SphereGeometry(0.16, 12, 8), P.caramelo, [0, 0.16, 0], [1, 0.8, 1.4]); }
  else add(new THREE.SphereGeometry(0.12, 12, 8), P.amarelo, [0, 0.12, 0]);
  // brilho em volta (quanto melhor o item, maior)
  const luz = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.34, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(P.amarelo).multiplyScalar(1.6), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  luz.position.y = 0.02;
  g.add(luz);
  g.userData.luz = luz;
  return g;
}

function soltarItem(tipo, x, z) {
  const obj = modeloItem(tipo);
  M.scene.add(obj);
  const a = Math.random() * 6.28;
  J.itens.push({ tipo, obj, x, z, y: 0.6, vy: 4.2, vx: Math.cos(a) * 1.2, vz: Math.sin(a) * 1.2, t: 0, chao: false });
}

function quebrar(q) {
  q.quebrado = true;
  sfx.quebra(); tremer(0.35);
  for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28; fumaca(q.x, 0.5, q.z, '#6a6070', 0.3, 0.9, Math.cos(a) * 2, 1.5, Math.sin(a) * 2); }
  faiscas(V3().set(q.x, 0.6, q.z), V3().set(0, 1, 0), '#f6c443', 1.2);
  q.obj.scale.set(1, 0.35, 1); q.obj.rotation.z = 0.3;
  soltarItem(q.item, q.x, q.z + 0.6);
}

function passoItens(dt) {
  const j = J.jog;
  for (const it of J.itens) {
    it.t += dt;
    if (!it.chao) {
      it.vy -= 14 * dt; it.y += it.vy * dt; it.x += it.vx * dt; it.z += it.vz * dt;
      if (it.y <= 0) { it.y = 0; it.chao = true; sfx.sino(it.tipo === 'caramelo' ? 1 : 0); anel(it.x, it.z, P.amarelo, 0.9, 0.4, 0.15); }
    }
    it.obj.position.set(it.x, it.y + (it.chao ? Math.sin(it.t * 4) * 0.04 + 0.04 : 0), it.z);
    it.obj.rotation.y += dt * 1.6;
    it.obj.userData.luz.material.opacity = 0.5 + Math.sin(it.t * 6) * 0.3;
    if (it.chao && it.t > 0.3 && Math.hypot(j.x - it.x, j.z - it.z) < 0.9 && !['voa', 'caido', 'morto'].includes(j.estado)) {
      it.pego = true;
      if (it.tipo === 'caramelo') soltarCachorro(it.x, it.z);
      else {
        const k = ITENS[it.tipo] ?? { vida: 20, mosh: 0 };
        j.vida = Math.min(j.max, j.vida + k.vida); j.mosh = Math.min(100, j.mosh + k.mosh);
        J.ev('cura', { vida: k.vida, x: it.x, z: it.z });
      }
      J.itemPego = true;
      sfx.item();
      for (let i = 0; i < 10; i++) brilho(V3().set(it.x + (Math.random() - 0.5) * 0.5, 0.2 + Math.random() * 0.8, it.z + (Math.random() - 0.5) * 0.5), P.amarelo, 0.4, 0.4);
    }
  }
  J.itens = J.itens.filter((it) => { if (it.pego) { M.scene.remove(it.obj); return false; } return true; });
  for (const q of J.cen.quebraveis) {
    if (q.quebrado) continue;
    q.treme = Math.max(0, (q.treme ?? 0) - dt);
    q.obj.position.x = q.x + Math.sin(performance.now() / 18) * 0.04 * q.treme * 4;
  }
}

// ─── Cachorro caramelo (aliado) ───────────────────────────

function modeloCachorro() {
  const g = new THREE.Group();
  const c = matToon(P.caramelo, { rim: 0.5 }), cl = matToon(P.caramelo_claro, { rim: 0.4 });
  const add = (geo, m, p, s, r) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; o.position.set(...p); if (s) o.scale.set(...s); if (r) o.rotation.set(...r); o.add(new THREE.Mesh(geo, matContorno(P.preto, 0.01))); g.add(o); return o; };
  const esf = new THREE.SphereGeometry(1, 14, 10);
  add(esf, c, [0, 0.42, 0], [0.2, 0.2, 0.38]);
  const cab = add(esf, c, [0, 0.62, 0.36], [0.15, 0.15, 0.17]);
  add(esf, cl, [0, 0.57, 0.5], [0.08, 0.07, 0.1]);
  add(esf, matToon(P.preto), [0, 0.6, 0.6], [0.03, 0.03, 0.03]);
  for (const s of [-1, 1]) add(esf, matToon(P.ruga), [s * 0.1, 0.74, 0.3], [0.05, 0.09, 0.04], [0, 0, s * 0.4]);
  const pernas = [];
  for (const [x, z] of [[-0.1, 0.22], [0.1, 0.22], [-0.1, -0.22], [0.1, -0.22]]) pernas.push(add(capsula(0.045, 0.04, 0.3, 8), c, [x, 0.0, z]));
  const rabo = add(capsula(0.035, 0.02, 0.25, 8), c, [0, 0.48, -0.36], null, [-0.9, 0, 0]);
  g.userData = { pernas, rabo, cab };
  return g;
}
function soltarCachorro(x, z) {
  if (J.cachorro) return;
  const obj = modeloCachorro();
  M.scene.add(obj);
  J.cachorro = { obj, x, z, yaw: 0, vida: 20, morde: 0, t: 0 };
  sfx.latido();
}
function passoCachorro(dt) {
  const c = J.cachorro;
  if (!c) return;
  c.t += dt; c.vida -= dt; c.morde -= dt;
  let alvo = null, md = 1e9;
  for (const e of J.inimigos) { if (e.morto || e.papelao) continue; const d = Math.hypot(e.x - c.x, e.z - c.z); if (d < md) { md = d; alvo = e; } }
  const ir = alvo ?? (c.vida <= 0 ? { x: c.x + 20, z: c.z } : J.jog);
  const dx = ir.x - c.x, dz = ir.z - c.z, d = Math.hypot(dx, dz);
  const corre = d > (alvo ? 0.8 : 1.6);
  if (corre) { const v = 6 * dt; c.x += (dx / d) * v; c.z += (dz / d) * v; c.yaw = Math.atan2(dx, dz); }
  if (alvo && d < 1.0 && c.morde <= 0) { c.morde = 0.9; sfx.latido(); ferir(alvo, 4, 0, { x: c.x, z: c.z, b: { cor: P.caramelo } }, null); }
  const u = c.obj.userData;
  const k = corre ? 1 : 0.15;
  u.pernas.forEach((p, i) => { p.rotation.x = Math.sin(c.t * 18 + (i % 2) * Math.PI + (i > 1 ? 1 : 0)) * 0.7 * k; });
  u.rabo.rotation.z = Math.sin(c.t * 20) * 0.6;
  c.obj.position.set(c.x, Math.abs(Math.sin(c.t * 18)) * 0.05 * k, c.z);
  c.obj.rotation.y = c.yaw;
  if (c.vida <= -3) { M.scene.remove(c.obj); J.cachorro = null; }
}

// ─── Passo geral ──────────────────────────────────────────

export function passoJogo(dt) {
  if (J.fim) { passoPosFim(dt); return; }
  J.tempo += dt;
  J.lento = Math.max(0, J.lento - dt);
  J.contraJanela = Math.max(0, J.contraJanela - dt);
  J.comboVida -= dt; if (J.comboVida <= 0) J.combo = 0;
  J.mostrarVai = Math.max(0, J.mostrarVai - dt);
  passoJogador(dt);
  passoInimigos(dt);
  passoBombas(dt);
  passoItens(dt);
  passoCachorro(dt);
  if (J.chefe) J.chefe.passo(dt * (J.lento > 0 ? 0.3 : 1));
  checarArenas();
  passoOndas(dt);
  // a animação anda junto da lógica (o tempo do golpe é o tempo do clipe)
  const j = J.jog;
  j.anim.passo(j.hitstop > 0 ? 0 : dt, j.velMov ?? 0);
  posicionar(j, J.tempo);
  const lento = J.lento > 0 ? 0.28 : 1;
  for (const e of J.inimigos) if (!e.papelao) { e.anim.passo(e.hitstop > 0 ? 0 : dt * lento, e.velMov ?? 0); posicionar(e, J.tempo); }
}

function passoPosFim(dt) {
  const j = J.jog;
  if (!j) return;
  j.anim.passo(dt, 0);
  for (const e of J.inimigos) if (!e.papelao) e.anim.passo(dt, 0);
  if (J.chefe) J.chefe.passo(dt);
}

/** Desenho: animação dos bonecos, câmera e efeitos de cena. */
const _foco = V3();
export function animarJogo(dt, t) {
  const j = J.jog;
  if (!j) return;
  if (j.flash > 0) { j.flash -= dt; j.b.setFlash(Math.max(0, j.flash / 0.1) * 0.7); } else j.b.setFlash(J.contraJanela > 0 ? 0.15 + Math.sin(t * 30) * 0.1 : 0);
  posicionar(j, t);
  const lento = J.lento > 0 ? 0.28 : 1;
  for (const e of J.inimigos) { if (!e.papelao) posicionar(e, t); }
  if (J.chefe) J.chefe.animar(dt * lento, t);
  J.cen.passo(dt, t, camCfg.foco, [j, ...J.inimigos]);
  // câmera: foco com coleira, um pouco à frente; no chefe puxa um pouco para ele
  _foco.set(j.x + Math.sin(j.yaw) * 0.6, 0.9, j.z + Math.cos(j.yaw) * 0.4);
  if (J.chefe?.vivo) { _foco.x += (J.chefe.x - j.x) * 0.38; _foco.z += (J.chefe.z - j.z) * 0.38; }
  const lim = J.cen.camLimite;
  _foco.x = clamp(_foco.x, lim.x0, lim.x1); _foco.z = clamp(_foco.z, lim.z0, lim.z1);
  const f = camCfg.foco;
  f.lerp(_foco, Math.min(1, dt * 4.5));
  // coleira: o foco não se afasta mais de 3 m do jogador
  const dx = f.x - j.x, dz = f.z - j.z, dd = Math.hypot(dx, dz);
  const coleira = J.chefe?.vivo ? 4.5 : 3;
  if (dd > coleira) { f.x = j.x + (dx / dd) * coleira; f.z = j.z + (dz / dd) * coleira; }
  camCfg.zoom += ((J.chefe?.vivo ? 1.3 : 1) * (J.lento > 0 ? 0.92 : 1) - camCfg.zoom) * Math.min(1, dt * 3);
  M.grade.uniforms.uLento.value += ((J.lento > 0 ? 1 : 0) - M.grade.uniforms.uLento.value) * Math.min(1, dt * 8);
  M.grade.uniforms.uDano.value = Math.max(0, M.grade.uniforms.uDano.value - dt * 2.2);
}

function posicionar(l, t) {
  let x = l.x, z = l.z;
  if (l.treme > 0) { l.treme -= 1 / 60; x += Math.sin(t * 90) * 0.05; z += Math.cos(t * 77) * 0.04; }
  l.b.grupo.position.set(x, 0, z);
  l.b.grupo.rotation.y = l.yaw;
  l.b.grupo.updateMatrixWorld(true);
}

export function vencer() {
  if (J.fim) return;
  J.fim = 'vitoria';
  const j = J.jog;
  j.estado = 'vitoria'; j.anim.tocar(MOV.danca); j.anim.guarda = false;
  for (const e of J.inimigos) if (!e.morto && !e.papelao) { e.estado = 'tonto'; e.atordoa = 99; e.anim.tocar(MOV.tonto); }
  sfx.vitoria();
  J.ev('vitoria', {});
}

export function continuar() {
  const j = J.jog;
  J.continues++;
  j.vida = j.max; j.estado = 'levanta'; j.et = 0; j.anim.tocar(MOV.levanta); j.invul = 2.5; j.mosh = 100;
  // o grito de volta derruba quem está perto
  anel(j.x, j.z, '#ffffff', 6, 0.6, 0.5);
  for (const e of J.inimigos) if (!e.morto && !e.papelao && Math.hypot(e.x - j.x, e.z - j.z) < 6) derrubar(e, V3().set(e.x - j.x, 0, e.z - j.z).normalize(), 6);
}

/** Para testes e tutorial. */
export const G = {
  J,
  criarInimigo,
  ferirJogador,
  vencer,
};
export { escolherAlvo };
void IX; void caixa; void ligarFeixe; void FX;

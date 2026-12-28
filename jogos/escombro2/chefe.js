/**
 * O ALGORITMO: o pato amarelo de metal com um olho de LED. Pula e esmaga,
 * investe em linha reta, dispara laser pelo olho, bica de perto e grasna
 * chamando a polícia com 66% e 33% da vida. Todo ataque tem aviso no chão.
 * Leva mais dano atolado (depois do pulo) e tonto (bateu na grade).
 */
import * as THREE from 'three';
import { M, tremer } from './motor.js';
import { matToon, matContorno, capsula, caixa } from './boneco3d.js';
import { aviso, cancelarAviso, anel, faiscas, poeira, fumaca, estrelas, brilho, ligarFeixe, desligarFeixe } from './fx.js';
import { sfx } from './som.js';
import { J, ferirJogador, criarInimigo, vencer, esquivaPerfeita } from './jogo.js';
import { PALETA as P } from '../compartilhado/paleta';

const V3 = () => new THREE.Vector3();
const angDif = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

function texturaChapa() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f6c443'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '120,80,0' : '255,240,200'},${Math.random() * 0.12})`; g.fillRect(Math.random() * 512, Math.random() * 256, 2, 2); }
  g.strokeStyle = 'rgba(110,70,10,.7)'; g.lineWidth = 2;
  for (let x = 0; x < 512; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
  for (let y = 0; y < 256; y += 48) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  g.fillStyle = 'rgba(90,60,10,.9)';
  for (let x = 0; x < 512; x += 64) for (let y = 0; y < 256; y += 48) for (const [dx, dy] of [[6, 6], [58, 6], [6, 42], [58, 42]]) { g.beginPath(); g.arc(x + dx, y + dy, 2.4, 0, 7); g.fill(); }
  // escorrido de ferrugem
  for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(140,60,20,.18)'; g.fillRect(Math.random() * 512, Math.random() * 200, 3, 30 + Math.random() * 50); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

function telaPeito() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { c, g: c.getContext('2d'), t };
}

export function criarChefe() {
  const raiz = new THREE.Group();
  const flash = { value: 0 };
  const mt = (cor, o = {}) => matToon(cor, { flash, ...o });
  const cont = matContorno(P.preto, 0.02);
  const add = (pai, geo, mat, p, s, r, contorno = true) => {
    const m = new THREE.Mesh(geo, mat); m.castShadow = true;
    if (p) m.position.set(...p); if (s) m.scale.set(...s); if (r) m.rotation.set(...r);
    if (contorno) m.add(new THREE.Mesh(geo, cont));
    pai.add(m); return m;
  };
  const chapa = mt('#ffffff', { map: texturaChapa(), rim: 0.55, rimCor: '#ffe7a0' });
  const metal = mt(P.cimento, { rim: 0.8, rimCor: '#c9d6ff' });
  const laranja = mt(P.laranja, { rim: 0.5 });
  const esf = new THREE.SphereGeometry(1, 32, 22);

  const corpo = new THREE.Group(); corpo.position.y = 1.75; raiz.add(corpo);
  add(corpo, esf, chapa, [0, 0, 0], [1.25, 1.0, 1.55]);
  add(corpo, new THREE.ConeGeometry(0.55, 1.0, 16), chapa, [0, 0.55, -1.45], null, [-0.9, 0, 0]);
  // tela no peito
  const tp = telaPeito();
  const tela = add(corpo, caixa(0.9, 0.55, 0.08, 0.04), mt(P.noite, { rim: 0.4 }), [0, 0.05, 1.47], null, [-0.15, 0, 0]);
  const telaLuz = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.46), new THREE.MeshBasicMaterial({ map: tp.t, color: new THREE.Color(1.6, 1.6, 1.6) }));
  telaLuz.position.set(0, 0, 0.045); tela.add(telaLuz);
  // asas
  const asas = [-1, 1].map((s) => { const g = new THREE.Group(); g.position.set(s * 1.1, 0.25, -0.1); corpo.add(g); add(g, esf, chapa, [s * 0.15, -0.2, -0.1], [0.22, 0.62, 0.95], [0, 0, s * 0.2]); return g; });
  // pescoço e cabeça
  add(corpo, capsula(0.36, 0.3, 1.0, 14), chapa, [0, 0.55, 0.95], null, [0.55, 0, 0]);
  const cab = new THREE.Group(); cab.position.set(0, 1.55, 1.42); corpo.add(cab);
  add(cab, esf, chapa, [0, 0, 0], [0.64, 0.6, 0.66]);
  const bicoSup = add(cab, esf, laranja, [0, -0.08, 0.62], [0.36, 0.12, 0.48]);
  const bicoInf = new THREE.Group(); bicoInf.position.set(0, -0.16, 0.3); cab.add(bicoInf);
  add(bicoInf, esf, laranja, [0, -0.02, 0.3], [0.32, 0.09, 0.44]);
  // olho de LED (um só, no meio da testa)
  const olhoMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.15, 0.2) });
  add(cab, new THREE.CylinderGeometry(0.2, 0.2, 0.08, 24), mt(P.noite, { rim: 0.5 }), [0, 0.2, 0.55], null, [Math.PI / 2 - 0.35, 0, 0]);
  const olho = add(cab, new THREE.CircleGeometry(0.15, 24), olhoMat, [0, 0.215, 0.6], null, [-0.35, 0, 0], false);
  const halo = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 0.05, 0.08), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.position.set(0, 0.22, 0.62); halo.rotation.x = -0.35; cab.add(halo);
  // antena
  add(cab, capsula(0.025, 0.02, 0.5, 6), metal, [0.15, 0.5, -0.1], null, [-0.3, 0, 0.2]);
  const luzAntena = add(cab, new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 0.2, 0.2) }), [0.27, 0.97, -0.26], null, null, false);
  // pernas de máquina (joelho para trás, como de ave)
  const pernas = [-1, 1].map((s) => {
    const coxa = add(raiz, capsula(0.18, 0.14, 0.95, 12), metal, [s * 0.6, 1.25, 0]);
    const canela = add(raiz, capsula(0.12, 0.1, 0.95, 12), metal, [s * 0.6, 0.4, 0]);
    const joelho = add(raiz, new THREE.SphereGeometry(0.2, 12, 10), mt(P.concreto, { rim: 0.7 }), [s * 0.6, 0.8, 0]);
    const pe = add(raiz, new THREE.ConeGeometry(0.45, 0.12, 3), laranja, [s * 0.6, 0.06, 0.25], [1, 1, 1.5], [0, Math.PI, 0]);
    return { s, coxa, canela, joelho, pe, fase: s > 0 ? 0 : Math.PI };
  });
  const sombra = new THREE.Mesh(new THREE.CircleGeometry(1.7, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false }));
  sombra.position.y = 0.03; sombra.renderOrder = 1;
  raiz.add(sombra);
  M.scene.add(raiz);

  const arena = J.cen.arenas[J.cen.arenas.length - 1];
  const cx = (arena.x0 + arena.x1) / 2 + 1, cz = (arena.z0 + arena.z1) / 2 - 1.5;
  const C = {
    vivo: true, x: cx, z: cz, y: 14, vy: 0, yaw: -Math.PI / 2, raio: 1.4,
    vida: 420, max: 420, acao: 'entra', t: 0, timer: 0, chamou: 0, quebra: 0, carga: 0,
    alvoPulo: null, aviso: null, golpeou: false, tontoT: 0, andando: 0, bico: 0, asa: 0, falas: 0,
    caido: false, fita: null,
  };
  C.aviso = aviso('circulo', cx, cz, { raio: 2.8, dur: 1.4, cor: '#ff3b4e' });
  sfx.motor();

  const tmp = V3(), de = V3(), para = V3();
  function falar(k) { J.ev('fala', { k, quem: 'pato' }); }

  C.alvo = () => C;
  C.atordoar = (s) => { if (!C.vivo || C.acao === 'cai') return; desligarFeixe(2); cancelarAviso(C.aviso); C.acao = 'tonto'; C.timer = s; };
  C.ferir = (dano, knock, contato, atk) => {
    if (!C.vivo || C.acao === 'entra' || C.acao === 'cai') return;
    const vulneravel = C.acao === 'atolado' || C.acao === 'tonto';
    const d = Math.round(dano * (vulneravel ? 1.5 : 1));
    C.vida -= d;
    flash.value = 1;
    C.treme = 0.1;
    C.quebra += d * (knock >= 1 ? 1.4 : 1);
    void atk; void contato;
    if (C.vida <= 0) { morrer(); return; }
    if (C.chamou < 2 && C.vida / C.max < [0.66, 0.33][C.chamou] && !['pula', 'investe', 'laser'].includes(C.acao)) {
      C.chamou++; cancelarAviso(C.aviso); desligarFeixe(2);
      C.acao = 'grasna'; C.timer = 1.1; sfx.pato();
      falar(C.chamou === 1 ? 'pato.fala2' : 'pato.fala3');
      const a = arena;
      criarInimigo('pm', a.x1 - 1, (a.z0 + a.z1) / 2, false);
      criarInimigo('gcm', a.x0 + 1, (a.z0 + a.z1) / 2 - 2, false);
      if (C.chamou === 2) criarInimigo('gas', (a.x0 + a.x1) / 2, a.z0 + 1, false);
      anel(C.x, C.z, P.amarelo, 5, 0.6, 0.4);
      return;
    }
    // barra de quebra: muitos golpes seguidos deixam o pato tonto
    if (C.quebra > 70 && !vulneravel && !['pula', 'investe'].includes(C.acao)) { C.quebra = 0; cancelarAviso(C.aviso); desligarFeixe(2); C.acao = 'tonto'; C.timer = 2.2; sfx.pato(); J.ev('texto', { k: 'hud.interrompeu' }); }
  };
  function morrer() {
    C.vivo = false; C.vida = 0; C.acao = 'cai'; C.timer = 2.4;
    cancelarAviso(C.aviso); desligarFeixe(2);
    for (const e of J.inimigos) if (!e.morto && !e.papelao) { e.vida = 0; }
    sfx.estouro(); sfx.pato(); tremer(1);
    J.ev('chefeCaiu', {});
  }
  C.remover = () => { M.scene.remove(raiz); desligarFeixe(2); if (C.fita) M.scene.remove(C.fita.obj); };

  function escolher() {
    const j = J.jog;
    const d = Math.hypot(j.x - C.x, j.z - C.z);
    const r = Math.random();
    if (d < 3.2 && r < 0.55) { C.acao = 'bicada'; C.timer = 0.6; C.golpeou = false; C.aviso = aviso('leque', C.x, C.z, { raio: 3.2, ang: 0.75, yaw: C.yaw, dur: 0.6, segue: (a) => { a.m.position.set(C.x, 0.035, C.z); a.m.rotation.y = C.yaw; } }); return; }
    if (r < 0.36) { C.acao = 'agacha'; C.timer = 0.6; C.alvoPulo = { x: j.x, z: j.z }; C.aviso = aviso('circulo', j.x, j.z, { raio: 2.7, dur: 0.6 + 0.85 }); sfx.motor(); }
    else if (r < 0.7) {
      C.acao = 'mira'; C.timer = 0.85;
      C.aviso = aviso('linha', C.x, C.z, { comp: 16, larg: 2.6, yaw: C.yaw, dur: 0.85, segue: (a) => { const yy = C.yaw; a.m.rotation.y = yy; a.m.position.set(C.x + Math.sin(yy) * 8, 0.035, C.z + Math.cos(yy) * 8); } });
    } else {
      C.acao = 'carrega'; C.timer = 1.0; sfx.carrega();
      C.aviso = aviso('linha', C.x, C.z, { comp: 18, larg: 1.3, yaw: C.yaw, dur: 1.0, cor: '#ff2a6a', segue: (a) => { const yy = C.yaw; a.m.rotation.y = yy; a.m.position.set(C.x + Math.sin(yy) * 9, 0.035, C.z + Math.cos(yy) * 9); } });
    }
  }

  C.passo = (dt) => {
    const j = J.jog;
    C.t += dt; C.timer -= dt;
    flash.value = Math.max(0, flash.value - dt * 8);
    C.quebra = Math.max(0, C.quebra - dt * 6);
    const olhar = Math.atan2(j.x - C.x, j.z - C.z);
    const naArena = () => { C.x = Math.max(arena.x0 + 1.6, Math.min(arena.x1 - 1.6, C.x)); C.z = Math.max(arena.z0 + 1.6, Math.min(arena.z1 - 1.6, C.z)); };
    C.andando = 0;
    switch (C.acao) {
      case 'entra':
        C.vy -= 30 * dt; C.y = Math.max(0, C.y + C.vy * dt);
        if (C.y <= 0 && !C.pousou) {
          C.pousou = true; C.timer = 1.2; tremer(1); sfx.estouro();
          anel(C.x, C.z, '#ffffff', 6, 0.7, 0.6); poeira(C.x, C.z, 30, '#6a6080', 3);
          if (Math.hypot(j.x - C.x, j.z - C.z) < 2.8) ferirJogador(10, 2, C, null);
          falar('pato.fala1'); sfx.pato();
        }
        if (C.pousou && C.timer <= 0) { C.acao = 'pensa'; C.timer = 0.8; }
        break;
      case 'pensa': {
        C.yaw += angDif(olhar, C.yaw) * Math.min(1, dt * 3);
        const d = Math.hypot(j.x - C.x, j.z - C.z);
        if (d > 3.5) { C.x += Math.sin(C.yaw) * 1.6 * dt; C.z += Math.cos(C.yaw) * 1.6 * dt; C.andando = 1; }
        if (C.timer <= 0 && !['voa', 'caido', 'morto'].includes(j.estado)) escolher();
        break;
      }
      case 'bicada':
        C.yaw += angDif(olhar, C.yaw) * Math.min(1, dt * 2);
        C.bico = Math.min(1, C.bico + dt * 3);
        if (C.timer <= 0 && !C.golpeou) {
          C.golpeou = true; C.bico = 0; sfx.pato(); tremer(0.3);
          const d = Math.hypot(j.x - C.x, j.z - C.z), a = Math.abs(angDif(olhar, C.yaw));
          if (d < 3.4 && a < 0.85) { if (j.invul > 0 && j.estado === 'esquiva') esquivaPerfeita(); else ferirJogador(10, 1, C, null); }
          C.acao = 'recupera'; C.timer = 0.6;
        }
        break;
      case 'agacha':
        if (C.timer <= 0) { C.acao = 'pula'; C.timer = 0.85; C.px0 = C.x; C.pz0 = C.z; C.pt = 0; sfx.esquiva(); }
        break;
      case 'pula': {
        C.pt += dt;
        const u = Math.min(1, C.pt / 0.85);
        C.x = C.px0 + (C.alvoPulo.x - C.px0) * u; C.z = C.pz0 + (C.alvoPulo.z - C.pz0) * u;
        C.y = Math.sin(u * Math.PI) * 4.2;
        C.yaw += angDif(olhar, C.yaw) * Math.min(1, dt * 4);
        if (u >= 1) {
          C.y = 0; tremer(1.1); sfx.estouro(); sfx.chao();
          anel(C.x, C.z, '#ff3b4e', 3.2, 0.5, 0.5); anel(C.x, C.z, '#ffffff', 5, 0.6, 0.3); poeira(C.x, C.z, 26, '#6a6080', 3);
          const d = Math.hypot(j.x - C.x, j.z - C.z);
          if (d < 2.7 + j.raio) { if (j.invul > 0 && j.estado === 'esquiva') esquivaPerfeita(); else ferirJogador(14, 2, C, null); }
          C.acao = 'atolado'; C.timer = 1.25; naArena();
        }
        break;
      }
      case 'atolado':
        if (Math.random() < dt * 10) fumaca(C.x + (Math.random() - 0.5) * 2, 0.2, C.z + (Math.random() - 0.5) * 2, '#6a6080', 0.6, 0.8);
        if (C.timer <= 0) { C.acao = 'pensa'; C.timer = 0.9; }
        break;
      case 'mira':
        if (C.timer > 0.3) C.yaw += angDif(olhar, C.yaw) * Math.min(1, dt * 5);
        C.andando = 0.3;
        if (C.timer <= 0) { C.acao = 'investe'; C.timer = 1.6; C.golpeou = false; sfx.motor(); }
        break;
      case 'investe': {
        const v = 12;
        C.x += Math.sin(C.yaw) * v * dt; C.z += Math.cos(C.yaw) * v * dt; C.andando = 2.2;
        if (Math.random() < dt * 30) poeira(C.x, C.z, 2, '#6a6080', 1);
        const d = Math.hypot(j.x - C.x, j.z - C.z);
        if (!C.golpeou && d < 1.6 + j.raio) { C.golpeou = true; if (j.invul > 0 && j.estado === 'esquiva') esquivaPerfeita(); else ferirJogador(12, 2, C, null); }
        const bateu = C.x < arena.x0 + 1.6 || C.x > arena.x1 - 1.6 || C.z < arena.z0 + 1.6 || C.z > arena.z1 - 1.6;
        if (bateu) { naArena(); tremer(0.9); sfx.estouro(); anel(C.x, C.z, P.amarelo, 3, 0.4, 0.3); faiscas(V3().set(C.x + Math.sin(C.yaw) * 1.4, 1.5, C.z + Math.cos(C.yaw) * 1.4), V3().set(-Math.sin(C.yaw), 0.5, -Math.cos(C.yaw)), P.amarelo, 2); C.acao = 'tonto'; C.timer = 2.0; }
        else if (C.timer <= 0) { C.acao = 'pensa'; C.timer = 1.0; }
        break;
      }
      case 'carrega':
        if (C.timer > 0.3) C.yaw += angDif(olhar, C.yaw) * Math.min(1, dt * 3.5);
        C.carga = Math.min(1, C.carga + dt * 1.2);
        if (C.timer <= 0) { C.acao = 'laser'; C.timer = 0.75; C.golpeou = false; sfx.laser(); tremer(0.5); }
        break;
      case 'laser': {
        const fx = Math.sin(C.yaw), fz = Math.cos(C.yaw);
        cab.getWorldPosition(de); de.y += 0.2; de.x += fx * 0.6; de.z += fz * 0.6;
        para.set(C.x + fx * 20, 0.6, C.z + fz * 20);
        const k = Math.min(1, (0.75 - C.timer) / 0.06) * Math.min(1, C.timer / 0.1);
        ligarFeixe(2, de, para, '#ff2a4a', 0.32, k);
        const rx = j.x - C.x, rz = j.z - C.z, ao = rx * fx + rz * fz, lat = Math.abs(rx * fz - rz * fx);
        if (!C.golpeou && ao > 0 && lat < 0.75 + j.raio) { C.golpeou = true; if (j.invul > 0 && j.estado === 'esquiva') esquivaPerfeita(); else ferirJogador(13, 2, C, null); }
        if (Math.random() < dt * 40) { const s = 2 + Math.random() * 16; tmp.set(C.x + fx * s, 0.1, C.z + fz * s); brilho(tmp, '#ff3b4e', 0.6, 0.2); }
        if (C.timer <= 0) { desligarFeixe(2); C.carga = 0; C.acao = 'pensa'; C.timer = 1.1; }
        break;
      }
      case 'grasna':
        C.asa = 1;
        if (C.timer <= 0) { C.acao = 'pensa'; C.timer = 0.8; }
        break;
      case 'tonto':
        if (Math.random() < dt * 5) estrelas(V3().set(C.x, 3.9, C.z));
        if (C.timer <= 0) { C.acao = 'pensa'; C.timer = 0.6; }
        break;
      case 'recupera':
        if (C.timer <= 0) { C.acao = 'pensa'; C.timer = 0.9; }
        break;
      case 'cai':
        if (Math.random() < dt * 20) { fumaca(C.x + (Math.random() - 0.5) * 2, 1 + Math.random(), C.z + (Math.random() - 0.5) * 2, '#3a3448', 1.2, 1.5); }
        if (Math.random() < dt * 8) faiscas(V3().set(C.x + (Math.random() - 0.5) * 2, 1.2, C.z + (Math.random() - 0.5) * 2), V3().set(0, 1, 0), P.amarelo, 0.6);
        if (C.timer <= 0 && !C.fita) soltarFita();
        break;
    }
    if (C.fita) passoFita(dt);
    // corpo do pato empurra o jogador
    if (C.acao !== 'cai' && C.acao !== 'entra' && C.y < 0.5 && j.estado !== 'esquiva') {
      const dx = j.x - C.x, dz = j.z - C.z, d = Math.hypot(dx, dz), rr = C.raio + j.raio;
      if (d < rr && d > 1e-3) { j.x = C.x + (dx / d) * rr; j.z = C.z + (dz / d) * rr; }
    }
  };

  function soltarFita() {
    const g = new THREE.Group();
    add(g, caixa(0.5, 0.06, 0.32, 0.02), mt(P.noite, { rim: 0.6 }), [0, 0, 0]);
    add(g, new THREE.PlaneGeometry(0.4, 0.14).rotateX(-Math.PI / 2), mt(P.amarelo), [0, 0.032, -0.03], null, null, false);
    for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.05, 0.05, 0.065, 12), mt(P.branco), [s * 0.1, 0, 0.05], null, null, false);
    const luz = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 6, 20, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.2, 0.3), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    luz.position.y = 3; g.add(luz);
    M.scene.add(g);
    C.fita = { obj: g, x: C.x + 1.6, z: C.z + 1.2, y: 2.5, vy: 3, t: 0, luz };
    sfx.sino(1);
  }
  function passoFita(dt) {
    const f = C.fita, j = J.jog;
    f.t += dt;
    if (f.y > 0.25 || f.vy > 0) { f.vy -= 12 * dt; f.y = Math.max(0.25, f.y + f.vy * dt); if (f.y <= 0.25 && f.vy < 0) { f.vy = 0; anel(f.x, f.z, P.amarelo, 1.6, 0.5, 0.2); sfx.sino(1); } }
    f.obj.position.set(f.x, f.y + Math.sin(f.t * 3) * 0.06, f.z);
    f.obj.rotation.y += dt * 2;
    f.luz.material.opacity = 0.18 + Math.sin(f.t * 5) * 0.08;
    if (!f.pega && f.t > 1 && Math.hypot(j.x - f.x, j.z - f.z) < 1.1) { f.pega = true; f.obj.visible = false; sfx.item(); vencer(); }
  }

  // ─── Animação ───────────────────────────────────────────
  const _q = V3();
  C.animar = (dt, t) => {
    const agacha = C.acao === 'agacha' ? Math.min(1, (0.6 - C.timer) / 0.3) : C.acao === 'atolado' ? Math.max(0, C.timer / 1.25) * 0.6 : 0;
    C.treme = Math.max(0, (C.treme ?? 0) - dt);
    let x = C.x, z = C.z;
    if (C.treme > 0) { x += Math.sin(t * 90) * 0.08; z += Math.cos(t * 70) * 0.06; }
    raiz.position.set(x, C.y, z);
    raiz.rotation.y = C.yaw;
    // tombado no fim
    const cai = C.acao === 'cai' || C.fita ? Math.min(1, (2.4 - Math.max(0, C.timer)) / 0.6) : 0;
    raiz.rotation.z = cai * 1.3;
    raiz.position.y = C.y + cai * 0.5;
    C.fase = (C.fase ?? 0) + dt * (C.andando > 0 ? 6 + C.andando * 4 : 0);
    const bob = Math.sin(C.fase * 2) * 0.06 * Math.min(1, C.andando);
    corpo.position.y = 1.75 - agacha * 0.55 + bob + Math.sin(t * 2) * 0.03;
    corpo.rotation.x = (C.acao === 'investe' ? 0.35 : C.acao === 'mira' ? 0.15 : 0) + (C.acao === 'bicada' ? C.bico * 0.25 : 0) - agacha * 0.1;
    // cabeça olha o jogador, abaixa pra bicar
    const j = J.jog;
    const olhar = angDif(Math.atan2(j.x - C.x, j.z - C.z), C.yaw);
    cab.rotation.y = Math.max(-0.7, Math.min(0.7, olhar)) * 0.6;
    cab.rotation.x = C.acao === 'bicada' ? (C.timer > 0.1 ? -0.3 * C.bico : 0.9) : C.acao === 'laser' || C.acao === 'carrega' ? 0.35 : 0;
    bicoInf.rotation.x = C.acao === 'grasna' || C.acao === 'entra' ? 0.35 + Math.sin(t * 30) * 0.2 : C.acao === 'bicada' ? 0.25 : 0.04;
    for (const [i, a] of asas.entries()) a.rotation.z = (i ? -1 : 1) * (C.acao === 'grasna' ? 0.4 + Math.sin(t * 22) * 0.5 : C.acao === 'pula' ? 0.6 : 0.05 + Math.sin(t * 2) * 0.03);
    // olho: carrega e brilha
    const k = C.acao === 'carrega' ? 1 + C.carga * 2.5 : C.acao === 'laser' ? 4 : C.acao === 'tonto' ? 0.3 + Math.abs(Math.sin(t * 6)) : 1;
    olhoMat.color.setRGB(2.2 * k, 0.15 * k, 0.2 * k);
    halo.scale.setScalar(1 + (C.acao === 'carrega' ? C.carga * 1.4 : 0));
    luzAntena.visible = Math.sin(t * 8) > 0;
    // tela do peito: "algoritmo" rodando
    if (Math.floor(t * 10) !== C._tq) {
      C._tq = Math.floor(t * 10);
      const g = tp.g;
      g.fillStyle = '#0a1a10'; g.fillRect(0, 0, 256, 160);
      g.font = 'bold 16px monospace'; g.fillStyle = C.acao === 'tonto' ? '#ff4fa3' : '#5cff8a';
      for (let i = 0; i < 8; i++) g.fillText(Array.from({ length: 22 }, () => (Math.random() < 0.5 ? '0' : '1')).join(''), 6, 18 + i * 19);
      g.fillStyle = '#0a1a10'; g.fillRect(30, 50, 196, 56);
      g.font = 'bold 34px monospace'; g.fillStyle = C.acao === 'tonto' ? '#ff4fa3' : '#f6c443';
      g.fillText(C.acao === 'tonto' ? 'ERRO' : `${Math.max(0, Math.round((C.vida / C.max) * 100))}%`, 70, 92);
      tp.t.needsUpdate = true;
    }
    // pernas: ciclo de passo, joelho para trás
    for (const p of pernas) {
      const ph = C.fase + p.fase;
      const passo = Math.min(1, C.andando);
      const fz = Math.sin(ph) * 0.45 * passo, fy = Math.max(0, Math.cos(ph)) * 0.3 * passo;
      const quadril = _q.set(p.s * 0.6, corpo.position.y - 0.55, 0);
      const pe = V3().set(p.s * 0.65, 0.1 + fy, fz + (C.acao === 'investe' ? -0.2 : 0));
      const meio = quadril.clone().lerp(pe, 0.5); meio.z -= 0.35; // joelho para trás
      orient(p.coxa, quadril, meio); orient(p.canela, meio, pe);
      p.joelho.position.copy(meio);
      p.pe.position.set(pe.x, pe.y - 0.04, pe.z + 0.25);
    }
    sombra.scale.setScalar(Math.max(0.4, 1 - C.y * 0.12));
    sombra.position.y = 0.03 - C.y;
  };
  const CIMA = new THREE.Vector3(0, 1, 0);
  function orient(m, a, b) { const d = V3().subVectors(b, a); const l = d.length(); m.position.copy(a); m.quaternion.setFromUnitVectors(CIMA, d.multiplyScalar(1 / l)); m.scale.set(1, l / 0.95, 1); }

  return C;
}

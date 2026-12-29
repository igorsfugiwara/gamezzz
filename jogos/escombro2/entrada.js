/**
 * Entrada: teclado (resistente a soltura perdida, da skill), mouse, controle
 * e toque (analógico flutuante na metade esquerda + botões à direita).
 *
 * Ações: soco, chute, esquiva, especial, pausa. Movimento: vetor x/z.
 */
export const keys = new Set();
const pressed = new Set();
const OPP = { KeyW: 'KeyS', KeyS: 'KeyW', KeyA: 'KeyD', KeyD: 'KeyA', ArrowUp: 'ArrowDown', ArrowDown: 'ArrowUp', ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft' };
let log = [];
const note = (s) => { log.push(s); log = log.slice(-8); };

export const E = {
  x: 0, z: 0,
  /** apertos deste quadro */
  soco: false, chute: false, esquiva: false, especial: false, pausa: false, ok: false,
  segura: { soco: false, chute: false, esquiva: false },
  toque: false,
  controle: false,
};

const MAP = {
  soco: ['KeyJ', 'KeyZ', 'LMB', 'Numpad1'],
  chute: ['KeyK', 'KeyX', 'RMB', 'Numpad2'],
  esquiva: ['Space', 'ShiftLeft', 'ShiftRight', 'KeyL'],
  especial: ['KeyE', 'KeyC', 'KeyQ', 'Numpad3'],
  pausa: ['Escape', 'KeyP'],
  ok: ['Enter', 'Space', 'KeyJ', 'KeyZ'],
};

addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  if (/^(Meta|Alt|Control)/.test(e.code)) { keys.clear(); return; }
  if (e.metaKey || e.altKey || e.ctrlKey) return;
  if (!e.repeat) { note('↓' + e.code); if (OPP[e.code]) keys.delete(OPP[e.code]); }
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  E.toque = false;
});
addEventListener('keyup', (e) => { note('↑' + e.code); keys.delete(e.code); if (/^(Meta|Alt|Control)/.test(e.code)) keys.clear(); });
for (const ev of ['blur', 'focus', 'pagehide']) addEventListener(ev, () => { note('[' + ev + ']'); keys.clear(); });
document.addEventListener('visibilitychange', () => keys.clear());

let mouseLigado = false;
export function ligarMouse(alvo) {
  mouseLigado = true;
  alvo.addEventListener('mousedown', (e) => {
    if (E.toque) return;
    if (e.button === 0) pressed.add('LMB');
    if (e.button === 2) { pressed.add('RMB'); keys.add('RMB'); }
  });
  addEventListener('mouseup', (e) => { if (e.button === 2) keys.delete('RMB'); });
  addEventListener('mousemove', (e) => { if (!(e.buttons & 2)) keys.delete('RMB'); });
  alvo.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ─── Toque ────────────────────────────────────────────────

const toque = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const botoes = { soco: false, chute: false, esquiva: false, especial: false };
const botoesAntes = { soco: false, chute: false, esquiva: false, especial: false };
let pino = null, base = null;

export function ligarToque(zona, elBase, elPino, elBotoes) {
  base = elBase; pino = elPino;
  zona.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    E.toque = true;
    if (toque.id !== null) return;
    toque.id = e.pointerId; toque.ox = toque.x = e.clientX; toque.oy = toque.y = e.clientY;
    try { zona.setPointerCapture?.(e.pointerId); } catch { /* ponteiro já solto */ }
    base.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    base.classList.add('ativo');
    e.preventDefault();
  });
  zona.addEventListener('pointermove', (e) => {
    if (e.pointerId !== toque.id) return;
    toque.x = e.clientX; toque.y = e.clientY;
  });
  const solta = (e) => {
    if (e.pointerId !== toque.id) return;
    toque.id = null; base.classList.remove('ativo');
  };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) zona.addEventListener(ev, solta);
  for (const [nome, el] of Object.entries(elBotoes)) {
    if (!el) continue;
    el.addEventListener('pointerdown', (e) => { E.toque = true; botoes[nome] = true; el.classList.add('apertado'); e.preventDefault(); e.stopPropagation(); });
    const up = () => { botoes[nome] = false; el.classList.remove('apertado'); };
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, up);
  }
}

// ─── Controle ─────────────────────────────────────────────

const padAntes = {};
function lerControle() {
  const pads = navigator.getGamepads?.() ?? [];
  for (const g of pads) {
    if (!g || !g.connected) continue;
    E.controle = true;
    const bt = (i) => !!g.buttons[i]?.pressed;
    const ax = (i) => (Math.abs(g.axes[i] ?? 0) > 0.18 ? g.axes[i] : 0);
    let x = ax(0), z = ax(1);
    if (bt(14)) x = -1; if (bt(15)) x = 1; if (bt(12)) z = -1; if (bt(13)) z = 1;
    const est = { soco: bt(2), chute: bt(3), esquiva: bt(0) || bt(5) || bt(7), especial: bt(1) || bt(4) || bt(6), pausa: bt(9), ok: bt(0) };
    for (const k in est) { if (est[k] && !padAntes[k]) E[k] = true; padAntes[k] = est[k]; }
    E.segura.esquiva ||= est.esquiva;
    return { x, z };
  }
  return null;
}

const algum = (lista, set) => lista.some((c) => set.has(c));

/** Chamar uma vez por quadro, antes do jogo ler E. */
export function lerEntrada() {
  for (const k of ['soco', 'chute', 'esquiva', 'especial', 'pausa', 'ok']) E[k] = algum(MAP[k], pressed);
  let x = 0, z = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) z -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) z += 1;
  E.segura.soco = algum(MAP.soco, keys); E.segura.chute = algum(MAP.chute, keys); E.segura.esquiva = algum(MAP.esquiva, keys);
  if (toque.id !== null) {
    const dx = toque.x - toque.ox, dy = toque.y - toque.oy, R = 46;
    const d = Math.hypot(dx, dy);
    if (d > 8) { x = dx / Math.max(R, d); z = dy / Math.max(R, d); }
    if (pino) pino.style.transform = `translate(${Math.max(-R, Math.min(R, dx))}px, ${Math.max(-R, Math.min(R, dy))}px)`;
  } else if (pino) pino.style.transform = '';
  for (const k in botoes) { if (botoes[k] && !botoesAntes[k]) E[k] = true; botoesAntes[k] = botoes[k]; }
  if (botoes.esquiva) E.segura.esquiva = true;
  const c = lerControle();
  if (c && (c.x || c.z)) { x = c.x; z = c.z; }
  const m = Math.hypot(x, z);
  if (m > 1) { x /= m; z /= m; }
  E.x = x; E.z = z;
  pressed.clear();
}

/** Para os testes: aperta uma ação neste quadro. */
export function simular(acao) { pressed.add(MAP[acao][0]); }
export function segurar(code, sim) { if (sim) keys.add(code); else keys.delete(code); }

export function painelDebug(extra = () => '') {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;left:8px;top:60px;z-index:99;font:11px ui-monospace,Menlo,monospace;color:#9fe0c0;background:rgba(0,0,0,.6);padding:6px 8px;white-space:pre;display:none;pointer-events:none';
  document.body.appendChild(d);
  addEventListener('keydown', (e) => { if (e.code === 'F3') { e.preventDefault(); d.style.display = d.style.display === 'none' ? 'block' : 'none'; } }, true);
  return () => { if (d.style.display !== 'none') d.textContent = `held: ${[...keys].join(' ') || '-'}\nfocus: ${document.hasFocus()}\n${extra()}\nrecent: ${log.join(' ')}`; };
}
export { mouseLigado };

/**
 * Som do ESCOMBRO 2.0: efeitos sintetizados em camadas (estalo + baque grave
 * + ruído filtrado, três variações por tom) e a trilha da Escombro.
 * A música fica bem abaixo dos efeitos (≈ um terço), e abaixa na fala.
 */
import { contextoDeAudio, saidaDeAudio, estaMudo } from '../compartilhado/som';

let ruidoBuf = null;
function ctx() { return contextoDeAudio(); }
function saida(c) { return saidaDeAudio(c); }
function bufRuido(c) {
  if (ruidoBuf) return ruidoBuf;
  const n = c.sampleRate * 1.5;
  ruidoBuf = c.createBuffer(1, n, c.sampleRate);
  const d = ruidoBuf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return ruidoBuf;
}
const vari = (v = 0.12) => 1 + (Math.random() - 0.5) * 2 * v;

function env(c, g, t, a, pico, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(pico, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
function ruido(c, t, dur, vol, tipo = 'bandpass', f0 = 1200, f1 = 400, q = 1, destino) {
  const s = c.createBufferSource(); s.buffer = bufRuido(c); s.playbackRate.value = vari(0.2);
  const f = c.createBiquadFilter(); f.type = tipo; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  const g = c.createGain(); env(c, g, t, 0.004, vol, dur);
  s.connect(f); f.connect(g); g.connect(destino ?? saida(c));
  s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.05);
}
function tom(c, t, dur, vol, f0, f1, tipo = 'sine', destino) {
  const o = c.createOscillator(); o.type = tipo;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = c.createGain(); env(c, g, t, 0.003, vol, dur);
  o.connect(g); g.connect(destino ?? saida(c));
  o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  /** Golpe acertando: peso 0 leve, 1 médio, 2 pesado. */
  acerto(peso = 0) {
    const c = ctx(); if (!c) return; const t = c.currentTime;
    const k = vari();
    ruido(c, t, 0.05 + peso * 0.02, 0.5 + peso * 0.15, 'highpass', 2400 * k, 900, 0.7);
    tom(c, t, 0.12 + peso * 0.06, 0.55 + peso * 0.2, (150 - peso * 30) * k, 45, 'sine');
    ruido(c, t + 0.005, 0.14 + peso * 0.08, 0.3 + peso * 0.15, 'lowpass', 900 * k, 120, 0.8);
    if (peso >= 2) tom(c, t, 0.35, 0.5, 70, 32, 'triangle');
  },
  vento(peso = 0) {
    const c = ctx(); if (!c) return; const t = c.currentTime;
    ruido(c, t, 0.12 + peso * 0.05, 0.1 + peso * 0.04, 'bandpass', 500 * vari(), 2400 * vari(), 1.6);
  },
  passo() { const c = ctx(); if (!c) return; ruido(c, c.currentTime, 0.06, 0.05, 'lowpass', 600, 200, 0.8); },
  chao() { const c = ctx(); if (!c) return; const t = c.currentTime; tom(c, t, 0.22, 0.5, 95, 38); ruido(c, t, 0.25, 0.28, 'lowpass', 700, 90, 0.7); },
  esquiva() { const c = ctx(); if (!c) return; ruido(c, c.currentTime, 0.22, 0.14, 'bandpass', 900, 300, 1.2); },
  perfeita() {
    const c = ctx(); if (!c) return; const t = c.currentTime;
    // o som de "deu certo" é o mais alto e brilhante: duas camadas + metal
    for (const f of [1320, 1980, 2640]) tom(c, t, 0.6, 0.18, f, f * 0.98, 'sine');
    tom(c, t, 0.5, 0.25, 660, 640, 'triangle');
    ruido(c, t, 0.4, 0.2, 'highpass', 6000, 3000, 0.5);
  },
  contra() { const c = ctx(); if (!c) return; const t = c.currentTime; tom(c, t, 0.5, 0.6, 60, 28, 'sine'); ruido(c, t, 0.3, 0.5, 'bandpass', 2000, 300, 0.6); tom(c, t, 0.3, 0.2, 440, 880, 'square'); },
  quebra() { const c = ctx(); if (!c) return; const t = c.currentTime; for (let i = 0; i < 5; i++) ruido(c, t + i * 0.03, 0.15, 0.25, 'bandpass', 3000 * vari(0.3), 800, 2); tom(c, t, 0.2, 0.4, 120, 50); },
  item() { const c = ctx(); if (!c) return; const t = c.currentTime; for (const [i, f] of [523, 784, 1047].entries()) tom(c, t + i * 0.06, 0.25, 0.16, f, f, 'triangle'); },
  sino(alto = 0) { const c = ctx(); if (!c) return; const t = c.currentTime; for (const f of [880, 1320, 2200].map((x) => x * (1 + alto * 0.5))) tom(c, t, 0.9, 0.08, f, f * 0.995, 'sine'); },
  apito() { const c = ctx(); if (!c) return; const t = c.currentTime; for (const d of [0, 0.32]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(2700, t + d); const l = c.createOscillator(); l.frequency.value = 38; const lg = c.createGain(); lg.gain.value = 120; l.connect(lg); lg.connect(o.frequency); const g = c.createGain(); env(c, g, t + d, 0.01, 0.06, 0.26); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2700; o.connect(f); f.connect(g); g.connect(saida(c)); o.start(t + d); l.start(t + d); o.stop(t + d + 0.3); l.stop(t + d + 0.3); } },
  gas() { const c = ctx(); if (!c) return; ruido(c, c.currentTime, 0.9, 0.12, 'highpass', 4000, 2500, 0.4); },
  estouro() { const c = ctx(); if (!c) return; const t = c.currentTime; tom(c, t, 0.3, 0.5, 120, 40); ruido(c, t, 1.2, 0.3, 'lowpass', 2000, 200, 0.5); },
  pato() {
    const c = ctx(); if (!c) return; const t = c.currentTime;
    for (const d of [0, 0.18]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(420, t + d); o.frequency.exponentialRampToValueAtTime(260, t + d + 0.16); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 4; const g = c.createGain(); env(c, g, t + d, 0.01, 0.35, 0.18); o.connect(f); f.connect(g); g.connect(saida(c)); o.start(t + d); o.stop(t + d + 0.2); }
  },
  motor() { const c = ctx(); if (!c) return; const t = c.currentTime; tom(c, t, 0.9, 0.25, 55, 110, 'sawtooth'); ruido(c, t, 0.9, 0.15, 'lowpass', 400, 900, 1); },
  laser() { const c = ctx(); if (!c) return; const t = c.currentTime; tom(c, t, 0.7, 0.18, 1800, 300, 'sawtooth'); tom(c, t, 0.7, 0.2, 90, 60, 'square'); },
  carrega() { const c = ctx(); if (!c) return; const t = c.currentTime; tom(c, t, 0.85, 0.12, 200, 1600, 'sawtooth'); },
  grave() { const c = ctx(); if (!c) return; const t = c.currentTime; tom(c, t, 1.2, 0.8, 55, 30, 'sine'); tom(c, t, 0.8, 0.3, 110, 55, 'sawtooth'); ruido(c, t, 0.8, 0.4, 'lowpass', 500, 60, 0.6); },
  blast() { const c = ctx(); if (!c) return; const t = c.currentTime; for (let i = 0; i < 16; i++) { ruido(c, t + i * 0.055, 0.05, 0.3, 'bandpass', 1800 * vari(0.2), 900, 1.4); tom(c, t + i * 0.055, 0.06, 0.25, 180, 60); } },
  microfonia() { const c = ctx(); if (!c) return; const t = c.currentTime; for (const f of [1760, 2349]) tom(c, t, 0.9, 0.09, f, f * 1.02, 'sine'); tom(c, t, 0.9, 0.12, 82, 82, 'sawtooth'); },
  grito() { const c = ctx(); if (!c) return; const t = c.currentTime; for (const f of [180, 270, 400]) tom(c, t, 0.9, 0.12, f * vari(0.05), f * 0.85, 'sawtooth'); ruido(c, t, 0.9, 0.35, 'bandpass', 1500, 900, 0.8); },
  latido() { const c = ctx(); if (!c) return; const t = c.currentTime; tom(c, t, 0.12, 0.3, 520, 300, 'square'); ruido(c, t, 0.1, 0.2, 'bandpass', 1200, 800, 2); },
  dano() { const c = ctx(); if (!c) return; const t = c.currentTime; tom(c, t, 0.25, 0.35, 220, 90, 'square'); },
  morte() { const c = ctx(); if (!c) return; const t = c.currentTime; tom(c, t, 0.9, 0.3, 300, 60, 'triangle'); },
  vitoria() { const c = ctx(); if (!c) return; const t = c.currentTime; [523, 659, 784, 1047].forEach((f, i) => tom(c, t + i * 0.12, 0.4, 0.18, f, f, 'square')); },
  menu() { const c = ctx(); if (!c) return; tom(c, c.currentTime, 0.06, 0.08, 880, 880, 'square'); },
};

// ─── Trilha ───────────────────────────────────────────────

const FAIXAS = {
  cicatrizes: new URL('../escombro/musicas/cicatrizes.mp3', import.meta.url).href,
  sofrer: new URL('../escombro/musicas/sofrer.mp3', import.meta.url).href,
  rasgando: new URL('../escombro/musicas/rasgando-o-verbo.mp3', import.meta.url).href,
  vidaVazia: new URL('../escombro/musicas/vida-vazia.mp3', import.meta.url).href,
};
const SEM_MUSICA = typeof window !== 'undefined' && (window.__semMusica || new URLSearchParams(location.search).has('mudo'));

let el = null, atual = null, alvo = 0, vol = 0, abafa = 1;
const VOL = 0.32;
export function musica(nome) {
  if (SEM_MUSICA) return;
  if (atual === nome) return;
  atual = nome;
  if (!el) {
    el = new Audio(); el.loop = true; el.preload = 'auto'; el.volume = 0;
    document.addEventListener('visibilitychange', () => { if (!el) return; if (document.hidden) el.pause(); else if (atual && !estaMudo()) el.play().catch(() => {}); });
  }
  if (!nome) { alvo = 0; return; }
  vol = 0; el.volume = 0;
  el.src = FAIXAS[nome];
  alvo = VOL;
  if (!estaMudo()) el.play().catch(() => {});
}
export function abafarMusica(k) { abafa = k; }
export function passoMusica(dt) {
  if (!el) return;
  const quer = estaMudo() ? 0 : alvo * abafa;
  vol += (quer - vol) * Math.min(1, dt * 2.5);
  el.volume = Math.max(0, Math.min(1, vol));
  if (!estaMudo() && atual && el.paused && quer > 0 && !document.hidden) el.play().catch(() => {});
}

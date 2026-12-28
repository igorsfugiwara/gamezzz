/**
 * Escultura em paralelo: um punhado de workers esculpe corpos e cabeças ao
 * mesmo tempo (tela de título e início de fase carregam bem mais rápido).
 * Se o worker não puder nascer (sandbox, navegador velho), quem chamar
 * geometriaDe depois esculpe na thread principal, como antes.
 */
import { temGeometria, guardarGeometria } from './geometria.js';

let pool = null, quebrado = false, seq = 0;
const pend = new Map();

function novoWorker() {
  const src = typeof window !== 'undefined' ? window.__escultorSrc : null;
  if (src) return new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  return new Worker(new URL('./escultor.js', import.meta.url), { type: 'module' });
}

function iniciar() {
  if (pool || quebrado) return pool;
  if (typeof Worker === 'undefined') { quebrado = true; return null; }
  const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  try {
    pool = [];
    for (let i = 0; i < n; i++) {
      const w = novoWorker();
      w.livre = true;
      w.onmessage = (e) => { const p = pend.get(e.data.id); if (!p) return; pend.delete(e.data.id); w.livre = true; e.data.erro ? p.rej(new Error(e.data.erro)) : p.res(e.data.d); };
      w.onerror = (ev) => { ev.preventDefault?.(); quebrado = true; for (const [id, p] of pend) if (p.w === w) { pend.delete(id); p.rej(new Error('worker')); } };
      pool.push(w);
    }
  } catch {
    quebrado = true; pool = null;
  }
  return pool;
}

function rodar(w, t) {
  return new Promise((res, rej) => {
    const id = ++seq;
    const to = setTimeout(() => { if (pend.has(id)) { pend.delete(id); rej(new Error('tempo')); } }, 30000);
    pend.set(id, { w, res: (d) => { clearTimeout(to); res(d); }, rej: (e) => { clearTimeout(to); rej(e); } });
    w.livre = false;
    w.postMessage({ id, tipo: t.tipo, f: t.f, h: t.h });
  });
}

/** Esculpe em paralelo o que ainda não está no cache. tarefas: [{ chave, tipo: 'corpo'|'cabeca', f, h }] */
export async function esculpirEmParalelo(tarefas) {
  const vistas = new Set();
  // as mais caras (cabeças) primeiro
  const fila = tarefas.filter((t) => !temGeometria(t.chave) && !vistas.has(t.chave) && vistas.add(t.chave)).sort((a, b) => (a.tipo === 'cabeca' ? 0 : 1) - (b.tipo === 'cabeca' ? 0 : 1));
  if (!fila.length) return;
  const ws = iniciar();
  if (!ws) return;
  const trabalhador = async (w) => {
    while (fila.length && !quebrado) {
      const t = fila.shift();
      try { guardarGeometria(t.chave, await rodar(w, t)); } catch { /* fica para a thread principal */ }
    }
  };
  await Promise.all(ws.map(trabalhador));
}

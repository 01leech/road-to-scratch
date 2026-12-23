// Local storage on this device (IndexedDB). Nothing leaves the phone/computer.
const DB = 'swing-lab', VER = 1;
let dbp;
function open() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('sessions', { keyPath: 'id' });
      d.createObjectStore('poses');   // session id -> { fps, frames: packed }
      d.createObjectStore('videos');  // session id -> Blob
      d.createObjectStore('kv');      // settings, course stats
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(store, mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    t.onerror = () => rej(t.error);
  });
}
export const put = (store, val, key) => tx(store, 'readwrite', s => s.put(val, key));
export const get = (store, key) => tx(store, 'readonly', s => s.get(key));
export const del = (store, key) => tx(store, 'readwrite', s => s.delete(key));
export const keys = store => tx(store, 'readonly', s => s.getAllKeys());
export const all = store => tx(store, 'readonly', s => s.getAll());

// Pack frames compactly: one Float32Array of 33*3 + 12 per frame, NaN for missing.
export function packFrames(frames) {
  const N = 111, a = new Float32Array(frames.length * N).fill(NaN);
  frames.forEach((f, i) => { if (f) { a.set(f.p, i * N); if (f.w) a.set(f.w, i * N + 99); } });
  return a;
}
export function unpackFrames(a) {
  const N = 111, out = [];
  for (let i = 0; i < a.length / N; i++) {
    if (Number.isNaN(a[i * N])) { out.push(null); continue; }
    const w = a.subarray(i * N + 99, i * N + 111);
    out.push({ p: a.subarray(i * N, i * N + 99), w: Number.isNaN(w[0]) ? null : w });
  }
  return out;
}
export async function persist() { try { return await navigator.storage?.persist?.(); } catch { return false; } }

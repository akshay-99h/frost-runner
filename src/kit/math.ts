export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Moves a towards b by the same amount per second at any frame rate. */
export const ease = (a: number, b: number, rate: number, dt: number) => mix(b, a, Math.exp(-rate * dt));
export const range = (a: number, b: number) => a + Math.random() * (b - a);
export const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] as T;

export function seeded(seed: number) {
  let v = seed >>> 0;
  return () => {
    v += 0x6d2b79f5;
    let m = Math.imul(v ^ (v >>> 15), v | 1);
    m ^= m + Math.imul(m ^ (m >>> 7), m | 61);
    return ((m ^ (m >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const u = smooth(0, 1, x - ix);
  const v = smooth(0, 1, y - iy);
  return mix(mix(hash(ix, iy), hash(ix + 1, iy), u), mix(hash(ix, iy + 1), hash(ix + 1, iy + 1), u), v);
}
export function fbm(x: number, y: number, octaves = 4) {
  let sum = 0;
  let size = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y) * size;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 9.2;
    size *= 0.5;
  }
  return sum;
}

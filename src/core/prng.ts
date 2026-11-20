export interface Prng {
  next(): number;
  int(min: number, max: number): number;
  getState(): number;
  setState(state: number): void;
}

/**
 * Mulberry32 による決定論的疑似乱数生成器。
 * 同一シードおよび同一 state から常に同じ乱数列を再現する。
 */
export function createRng(seed: number): Prng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min: number, max: number): number => {
    if (max <= min) return min;
    return min + Math.floor(next() * (max - min + 1));
  };

  return {
    next,
    int,
    getState: () => state >>> 0,
    setState: (nextState: number) => {
      state = nextState >>> 0;
    },
  };
}

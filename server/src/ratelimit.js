// ponytail: rate-limit em memória, 1 instância (some no restart). Upgrade: tabela no DB.
export function makeRateLimiter({ max, windowMs, now = Date.now }) {
  const hits = new Map();
  return {
    hit(key) {
      const t = now();
      const arr = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
      if (arr.length >= max) { hits.set(key, arr); return false; }
      arr.push(t);
      hits.set(key, arr);
      return true;
    },
    size: () => hits.size,
  };
}

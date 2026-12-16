// ponytail: rate-limit em memória, 1 instância (some no restart). Upgrade: tabela no DB.
// Varredura global de chaves expiradas + teto de cardinalidade (chaves vêm do cliente: IP, identificador de login).
export function makeRateLimiter({ max, windowMs, now = Date.now, maxKeys = 10_000 }) {
  const hits = new Map();
  let swept = null; // lazy: não lê o relógio na construção
  const sweep = (t) => {
    swept = t;
    for (const [k, arr] of hits) if (t - arr[arr.length - 1] >= windowMs) hits.delete(k);
    while (hits.size >= maxKeys) hits.delete(hits.keys().next().value); // mais antiga (ordem de inserção/atualização)
  };
  return {
    hit(key) {
      const t = now();
      swept ??= t;
      if (t - swept >= windowMs || (!hits.has(key) && hits.size >= maxKeys)) sweep(t); // 1x/janela + sob pressão de cardinalidade
      const arr = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
      if (arr.length >= max) { hits.set(key, arr); return false; }
      arr.push(t);
      hits.delete(key); // reinsere → ordem = último uso
      hits.set(key, arr);
      return true;
    },
    size: () => hits.size,
  };
}

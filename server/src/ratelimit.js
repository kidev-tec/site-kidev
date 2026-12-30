// ponytail: rate-limit em memória, 1 instância (some no restart). Upgrade: tabela no DB.
// Política de capacidade (chaves vêm do cliente: IP, identificador de login):
//  - janela ativa NUNCA é despejada (despejar = zerar limite de IP/conta => bypass por inundação de chaves);
//  - saturado (maxKeys ativas): chave NOVA é negada (fail-closed); chaves já rastreadas seguem limitadas normalmente;
//  - custo: varredura completa de expirados no máx 1x/janela (O(maxKeys) amortizado); nada expira antes de windowMs, então varrer mais cedo seria custo sem ganho.
export function makeRateLimiter({ max, windowMs, now = Date.now, maxKeys = 10_000 }) {
  const hits = new Map();
  let swept = null; // lazy: não lê o relógio na construção
  const sweep = (t) => {
    swept = t;
    for (const [k, arr] of hits) if (t - arr[arr.length - 1] >= windowMs) hits.delete(k);
  };
  return {
    hit(key) {
      const t = now();
      swept ??= t;
      const known = hits.has(key);
      if (t - swept >= windowMs) sweep(t);
      if (!known && hits.size >= maxKeys) return false; // saturado de janelas ativas: nega chave nova
      const arr = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
      if (arr.length >= max) { hits.set(key, arr); return false; }
      arr.push(t);
      hits.set(key, arr);
      return true;
    },
    size: () => hits.size,
  };
}

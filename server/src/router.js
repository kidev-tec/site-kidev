// Roteador mínimo (YAGNI): método + path com :params. Handler devolve {status, headers?, json?|text?}.
export function makeRouter({ onError } = {}) {
  const routes = [];
  return {
    add(method, path, handler) {
      const keys = [];
      const re = new RegExp(`^${path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)'))}$`);
      routes.push({ method, path, re, keys, handler });
    },
    async handle(req, res) {
      const send = (status, headers, body) => { res.status = status; res.headers = headers; res.body = body; };
      const path = req.url.split('?')[0];
      const matches = routes.filter((r) => r.re.test(path));
      const route = matches.find((r) => r.method === req.method);
      if (!route) {
        if (matches.length) { req.routeKey = '<method-not-allowed>'; return send(405, { allow: matches.map((m) => m.method).join(', ') }, ''); }
        req.routeKey = '<unmatched>';
        return send(404, {}, '');
      }
      req.routeKey = route.path; // template (nunca o path bruto: sem PII no log, AC-09)
      try {
        const vals = route.re.exec(path).slice(1);
        const params = {};
        try { route.keys.forEach((k, i) => { params[k] = decodeURIComponent(vals[i]); }); } catch { return send(400, {}, ''); }
        const out = await route.handler({ req, params });
        const headers = { ...(out.headers ?? {}) };
        if (out.json !== undefined) {
          headers['content-type'] = 'application/json; charset=utf-8';
          return send(out.status, headers, JSON.stringify(out.json));
        }
        return send(out.status, headers, out.text ?? '');
      } catch (e) {
        onError?.(e);
        return send(500, { 'content-type': 'application/json; charset=utf-8' }, '{"error":"internal error"}');
      }
    },
  };
}

// Logger sem PII: só id, método, rota, status, ms (AC-09). Erros: só id + nome da classe (AC-10).
export function makeLogger(sink = (l) => process.stdout.write(`${l}\n`)) {
  return {
    request: ({ id, method, route, status, ms }) => sink(JSON.stringify({ id, method, route, status, ms })),
    error: (id, err) => sink(JSON.stringify({ id, error: err?.name ?? 'Error' })),
  };
}

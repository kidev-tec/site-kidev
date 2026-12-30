import { loadEnv } from './env.js';
import { makeApp } from './app.js';

export async function main(env = process.env, out = (l) => process.stdout.write(`${l}\n`)) {
  const config = loadEnv(env);
  const app = makeApp(config);
  const port = await app.listen(config.port);
  out(JSON.stringify({ event: 'listening', port }));
  return app;
}

// Env loader. Fails at boot listing variable NAMES only, never values (AC-19).
export const REQUIRED = [
  'DB_PATH', 'ALLOWED_ORIGINS', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS',
  'SMTP_FROM', 'LEADS_NOTIFY_TO', 'ADMIN_USERS', 'SESSION_SECRET', 'IP_HASH_SALT',
];

const list = (v) => v.split(',').map((x) => x.trim()).filter(Boolean);

export function loadEnv(env = process.env) {
  const missing = REQUIRED.filter((k) => !env[k]);
  if (missing.length) throw new Error(`missing env: ${missing.join(', ')}`);
  const port = env.PORT ? Number(env.PORT) : 3000;
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('invalid env: PORT');
  return {
    port,
    dbPath: env.DB_PATH,
    allowedOrigins: list(env.ALLOWED_ORIGINS),
    // Origem do PAINEL (admin.kidev.tec.br, SPEC D10): separada da allowlist CORS pública do formulário.
    adminOrigins: list(env.ADMIN_ORIGINS ?? 'https://admin.kidev.tec.br'),
    trustProxy: env.TRUST_PROXY ?? '',
    smtp: { host: env.SMTP_HOST, port: Number(env.SMTP_PORT), user: env.SMTP_USER, pass: env.SMTP_PASS, from: env.SMTP_FROM },
    notifyTo: env.LEADS_NOTIFY_TO,
    adminUsers: env.ADMIN_USERS,
    sessionSecret: env.SESSION_SECRET,
    ipHashSalt: env.IP_HASH_SALT,
  };
}

const POOL_SIZE = 5;

/**
 * Adds safe connection settings to a hosted Postgres URL:
 * - a small pool, because the free Supabase pooler allows few connections and during a deploy
 *   the old and the new instance are connected at the same time
 * - TLS required, so the password and data never travel unencrypted
 * A local database is returned unchanged. Settings already present in the URL win.
 */
export function withConnectionSettings(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  if (['localhost', '127.0.0.1'].includes(url.hostname)) return databaseUrl;
  if (!url.searchParams.has('connection_limit')) url.searchParams.set('connection_limit', String(POOL_SIZE));
  if (!url.searchParams.has('sslmode')) url.searchParams.set('sslmode', 'require');
  return url.toString();
}

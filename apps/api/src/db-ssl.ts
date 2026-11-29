import { readFileSync } from "node:fs";

/**
 * TLS for Postgres. Supabase (including the Session pooler) requires TLS; local Postgres usually doesn't.
 *  DATABASE_SSL=auto (default): TLS unless the host is localhost / 127.0.0.1 / ::1
 *  DATABASE_SSL=require | disable: force it
 *  DATABASE_CA_CERT=/path/to/ca.pem: verify the server certificate (Supabase: Database settings → SSL).
 *  Without a CA the connection is encrypted but the certificate isn't verified.
 */
export function sslFor(url: string, mode = process.env.DATABASE_SSL ?? "auto", caPath = process.env.DATABASE_CA_CERT) {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    /* non-URL connection strings: fall through to the mode */
  }
  const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(host);
  const on = mode === "require" || (mode === "auto" && !local);
  if (!on) return false;
  return caPath ? { ca: readFileSync(caPath, "utf8"), rejectUnauthorized: true } : { rejectUnauthorized: false };
}

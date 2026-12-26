import { verifyWithJwks } from "hono/jwt";
import { isLocal } from "./local.ts";

type LoginSettings = Pick<Env, "ACCESS_TEAM_DOMAIN" | "ACCESS_AUD" | "LOCAL_LOGIN_EMAIL">;

/** Returns the email Cloudflare Access verified, or null when the request carries no valid login. */
export async function readLoginEmail(request: Request, settings: LoginSettings): Promise<string | null> {
  if (settings.LOCAL_LOGIN_EMAIL && isLocal(request.url)) return settings.LOCAL_LOGIN_EMAIL;

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !settings.ACCESS_TEAM_DOMAIN || !settings.ACCESS_AUD) return null;

  const issuer = `https://${settings.ACCESS_TEAM_DOMAIN}`;
  const keys = await fetchSigningKeys(issuer);
  try {
    const { email, exp } = await verifyWithJwks(token, {
      keys,
      allowedAlgorithms: ["RS256"],
      verification: { iss: issuer, aud: settings.ACCESS_AUD },
    });
    // The verifier checks an expiry only when the token has one.
    return typeof email === "string" && email && exp !== undefined ? email : null;
  } catch {
    return null;
  }
}

async function fetchSigningKeys(issuer: string): Promise<(JsonWebKey & { kid?: string })[]> {
  const response = await fetch(`${issuer}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error(`Cloudflare Access returned ${response.status} for its signing keys`);
  return (await response.json<{ keys: (JsonWebKey & { kid?: string })[] }>()).keys;
}

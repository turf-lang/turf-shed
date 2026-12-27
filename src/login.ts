import { decode, verifyWithJwks } from "hono/jwt";
import { getSigningKeys } from "./access-keys.ts";
import { isLocal } from "./local.ts";

type LoginSettings = Pick<Env, "ACCESS_TEAM_DOMAIN" | "ACCESS_AUD" | "LOCAL_LOGIN_EMAIL">;

/** Returns the email Cloudflare Access verified, or null when the request carries no valid login. */
export async function readLoginEmail(request: Request, settings: LoginSettings): Promise<string | null> {
  if (settings.LOCAL_LOGIN_EMAIL && isLocal(request.url)) return settings.LOCAL_LOGIN_EMAIL;

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !settings.ACCESS_TEAM_DOMAIN || !settings.ACCESS_AUD) return null;

  const issuer = `https://${settings.ACCESS_TEAM_DOMAIN}`;
  const kid = readKeyId(token);
  if (kid === null) return null;
  const keys = await getSigningKeys(issuer, kid);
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

function readKeyId(token: string): string | null {
  try {
    const { kid } = decode(token).header as { kid?: unknown };
    return typeof kid === "string" ? kid : null;
  } catch {
    return null;
  }
}

export type SigningKey = JsonWebKey & { kid?: string };

/** How long a key that Cloudflare has withdrawn could still be trusted. */
const MAX_AGE_MS = 60 * 60 * 1000;
/** Anyone can make up a key id, so an unknown one must not cause a fetch every time. */
const PAUSE_MS = 10 * 1000;

let cached = { issuer: "", keys: [] as SigningKey[], fetchedAt: -Infinity, triedAt: -Infinity };

/** Returns the keys Cloudflare Access signs logins with. `kid` may still be missing from them, and then the login is not
 * from Access. Throws when that cannot be known, because the keys could not be fetched. */
export async function getSigningKeys(issuer: string, kid: string): Promise<SigningKey[]> {
  if (cached.issuer !== issuer) cached = { issuer, keys: [], fetchedAt: -Infinity, triedAt: -Infinity };
  const known = cached;

  const now = Date.now();
  if (now - known.fetchedAt < MAX_AGE_MS && known.keys.some((key) => key.kid === kid)) return known.keys;
  if (now - known.triedAt < PAUSE_MS) {
    if (known.triedAt > known.fetchedAt) throw new Error("Cloudflare Access did not return its signing keys just now");
    return known.keys;
  }

  // Requests that arrive together each fetch, because a Worker cannot wait for another request's fetch.
  try {
    known.keys = await fetchSigningKeys(issuer);
    known.fetchedAt = Date.now();
  } finally {
    known.triedAt = Date.now();
  }
  return known.keys;
}

async function fetchSigningKeys(issuer: string): Promise<SigningKey[]> {
  const response = await fetch(`${issuer}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error(`Cloudflare Access returned ${response.status} for its signing keys`);
  const { keys } = await response.json<{ keys?: SigningKey[] }>();
  if (!Array.isArray(keys) || keys.length === 0) throw new Error("Cloudflare Access returned no signing keys");
  return keys;
}

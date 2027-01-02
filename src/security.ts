import { createHash } from "node:crypto";
import { PREFERENCES_SCRIPT } from "../app/_lib/preferences.ts";

const COMMON_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  // Browsers ignore this over http, so it does not affect local development.
  "Strict-Transport-Security": "max-age=31536000",
  // For browsers that do not know frame-ancestors.
  "X-Frame-Options": "DENY",
};

const DATA_POLICY = "default-src 'none'; frame-ancestors 'none'";

/** The same on every page, so it needs no nonce. */
const PREFERENCES_HASH = `sha256-${createHash("sha256").update(PREFERENCES_SCRIPT).digest("base64")}`;

/** Only scripts from this site, or marked with the page's nonce, may run. */
function pagePolicy(nonce: string, isDevelopment: boolean): string {
  return [
    "default-src 'self'",
    // React uses eval in development only, for its error messages.
    `script-src 'self' 'nonce-${nonce}' '${PREFERENCES_HASH}'${isDevelopment ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // An image that waits in the message box is still a file in the browser.
    "img-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    // Another site could otherwise lay its own page over ours and steal a click on Publish.
    "frame-ancestors 'none'",
  ].join("; ");
}

export function secureData(response: Response): Response {
  const secured = withHeaders(response, DATA_POLICY);
  // Private text must not stay in a cache after its reader signs out. Hono keeps the header of a route that sets its own.
  if (!response.webSocket) secured.headers.set("Cache-Control", "no-store");
  return secured;
}

/** Next.js takes the nonce for its own scripts from the policy on the request. Built pages are marked with `x-nonce`. */
export async function securePage(
  request: Request,
  isDevelopment: boolean,
  servePage: (request: Request) => Response | Promise<Response>,
): Promise<Response> {
  const nonce = btoa(crypto.randomUUID());
  const policy = pagePolicy(nonce, isDevelopment);
  const marked = new Request(request);
  marked.headers.set("x-nonce", nonce);
  marked.headers.set("Content-Security-Policy", policy);
  return withHeaders(await servePage(marked), policy);
}

function withHeaders(response: Response, policy: string): Response {
  // The development server's live reload connects this way, and has no page to protect.
  if (response.webSocket) return response;
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(COMMON_HEADERS)) secured.headers.set(name, value);
  secured.headers.set("Content-Security-Policy", policy);
  return secured;
}

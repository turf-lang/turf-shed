import type { ServePage } from "./index.ts";
import { STAND_INS } from "./stand-ins.ts";

/** What is filled in lands inside a script, so an address with any other character is left to Next.js. */
const ADDRESSES: { pattern: RegExp; path: string; names: (keyof typeof STAND_INS)[] }[] = [
  { pattern: /^\/channels\/([a-z0-9-]{1,40})$/, path: `/channels/${STAND_INS.channel}`, names: ["channel"] },
  {
    pattern: /^\/channels\/([a-z0-9-]{1,40})\/(\d{1,15})$/,
    path: `/channels/${STAND_INS.channel}/${STAND_INS.thread}`,
    names: ["channel", "thread"],
  },
  ...["handoffs", "decisions", "known-issues", "updates"].map((section) => ({
    pattern: new RegExp(`^/${section}/(?!new$)([A-Za-z0-9-]{1,64})$`),
    path: `/${section}/${STAND_INS.id}`,
    names: ["id" as const],
  })),
];

/** Starting Next.js takes far longer than the free plan allows a request, so a built page is served without it. */
export function serveBuiltPages(servePage: ServePage): ServePage {
  return async (request, env, ctx) => {
    const url = new URL(request.url);
    const address = ADDRESSES.find(({ pattern }) => pattern.test(url.pathname));
    const values = address?.pattern.exec(url.pathname)!.slice(1) ?? [];
    const ask = (path: string, asked: RequestInit) =>
      servePage(new Request(new URL(path + url.search, url), asked), env, ctx);

    let response = await (address ? ask(address.path, request) : servePage(request, env, ctx));
    // Next.js sends this page without marking its scripts. The body of the request may have been read by now.
    if (response.status === 404 && isHtml(response)) response = await ask("/_not-found", { headers: request.headers });
    if (!isHtml(response) && !typeOf(response).startsWith("text/x-component")) return response;

    let text = await response.text();
    address?.names.forEach((name, index) => {
      text = text.replaceAll(STAND_INS[name], values[index]!);
    });
    const page = new Response(text, response);
    // Next.js lets caches keep a built page for a year, but each answer has its own nonce.
    page.headers.set("Cache-Control", "private, no-store");
    page.headers.delete("ETag");
    const isBuilt = response.headers.get("x-opennext-cache") === "HIT";
    return isBuilt && isHtml(page) ? markScripts(page, request.headers.get("x-nonce")!) : page;
  };
}

const typeOf = (response: Response) => response.headers.get("Content-Type") ?? "";
const isHtml = (response: Response) => typeOf(response).startsWith("text/html");

/** Only for a page from the build: in any other, this would also let a script run that someone slipped in. */
function markScripts(page: Response, nonce: string): Response {
  return new HTMLRewriter()
    .on("script", {
      element(script) {
        script.setAttribute("nonce", nonce);
      },
    })
    .transform(page);
}

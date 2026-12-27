import { DurableObject, waitUntil } from "cloudflare:workers";
import { createMiddleware } from "hono/factory";
import { type Notice, PING, PONG, type Signal, type Topic, type Typing } from "./signal.ts";

const NAME_HEADER = "Shed-Member";
/** A page connects again after this, which checks its login again. */
const LONGEST_CONNECTION_MS = 24 * 60 * 60 * 1000;
const LONGEST_NOTICE = 200;

type Page = { name: string; since: number };

/** Holds the connection of every open page. */
export class LiveUpdates extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered without waking the object, so a page can keep its connection from timing out at no cost.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  override fetch(request: Request): Response {
    const { 0: page, 1: connection } = new WebSocketPair();
    // Unlike connection.accept(), this lets the object sleep while pages stay connected.
    this.ctx.acceptWebSocket(connection);
    const name = decodeURIComponent(request.headers.get(NAME_HEADER)!);
    connection.serializeAttachment({ name, since: Date.now() } satisfies Page);
    return new Response(null, { status: 101, webSocket: page });
  }

  /** Without an answer, the browser waits 10 seconds before it gives up on the connection. */
  override webSocketClose(connection: WebSocket): void {
    connection.close();
  }

  /** Passes on who is typing, to everyone else. Nothing is stored. */
  override webSocketMessage(connection: WebSocket, message: string | ArrayBuffer): void {
    const typing = readTyping(message);
    if (!typing || isOver(connection)) return;
    const { name } = pageOf(connection);
    this.tell({ typing: { ...typing, name } }, (page) => page.name !== name);
  }

  announce(topic: Topic): void {
    this.tell({ changed: topic });
  }

  private tell(signal: Signal, isFor: (page: Page) => boolean = () => true): void {
    const text = JSON.stringify(signal);
    for (const connection of this.ctx.getWebSockets()) {
      if (connection.readyState !== WebSocket.OPEN) continue;
      if (isOver(connection)) connection.close(1000, "Connect again");
      else if (isFor(pageOf(connection))) connection.send(text);
    }
  }
}

const pageOf = (connection: WebSocket) => connection.deserializeAttachment() as Page;

const isOver = (connection: WebSocket) => Date.now() - pageOf(connection).since > LONGEST_CONNECTION_MS;

/** Returns null for anything but a notice of the right shape. */
function readTyping(message: string | ArrayBuffer): Typing | null {
  if (typeof message !== "string" || message.length > LONGEST_NOTICE) return null;
  try {
    const { channel, thread, isTyping } = (JSON.parse(message) as Notice).typing;
    const isPlace = typeof channel === "string" && (thread === null || Number.isSafeInteger(thread));
    return isPlace && typeof isTyping === "boolean" ? { channel, thread, isTyping } : null;
  } catch {
    return null;
  }
}

export function connect(env: Env, request: Request, memberName: string): Promise<Response> {
  const headers = new Headers(request.headers);
  // Headers cannot hold every letter that a name can.
  headers.set(NAME_HEADER, encodeURIComponent(memberName));
  return liveUpdates(env).fetch(new Request(request, { headers }));
}

/** Tells every open page, after the response. A failure is only logged, because the change itself is saved. */
export function announce(env: Env, topic: Topic): void {
  waitUntil(
    (async () => {
      try {
        await liveUpdates(env).announce(topic);
      } catch (error) {
        console.error(error);
      }
    })(),
  );
}

/** For a route that changes something others can see. A refused request announces nothing. */
export const announces = (topic: Topic) =>
  createMiddleware<{ Bindings: Env }>(async (c, next) => {
    await next();
    if (c.res.ok) announce(c.env, topic);
  });

function liveUpdates(env: Env) {
  return env.LIVE.getByName("team");
}

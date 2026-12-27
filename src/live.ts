import { DurableObject, waitUntil } from "cloudflare:workers";
import { createMiddleware } from "hono/factory";
import { notifyMembers } from "./notifications.ts";
import { IN_USE_MS, type Notice, PING, PONG, type Signal, type Topic, type Typing } from "./signal.ts";

const NAME_HEADER = "Shed-Member";
/** A page connects again after this, which checks its login again. */
const LONGEST_CONNECTION_MS = 24 * 60 * 60 * 1000;
const LONGEST_NOTICE = 200;

type Page = { name: string; since: number; usedAt: number | null };

/** Holds the connection of every open page, and notifies the devices of those who have none in use. */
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
    connection.serializeAttachment({ name, since: Date.now(), usedAt: null } satisfies Page);
    return new Response(null, { status: 101, webSocket: page });
  }

  /** Without an answer, the browser waits 10 seconds before it gives up on the connection. */
  override webSocketClose(connection: WebSocket): void {
    connection.close();
  }

  /** Passes on who is typing, to everyone else, and remembers which pages are being used. */
  override webSocketMessage(connection: WebSocket, message: string | ArrayBuffer): void {
    const notice = readNotice(message);
    if (!notice || isOver(connection)) return;
    const page = pageOf(connection);
    if ("isInUse" in notice) {
      connection.serializeAttachment({ ...page, usedAt: notice.isInUse ? Date.now() : null } satisfies Page);
    } else {
      this.tell({ typing: { ...notice.typing, name: page.name } }, ({ name }) => name !== page.name);
    }
  }

  async announce(topic: Topic): Promise<void> {
    this.tell({ changed: topic });
    // A status is nobody's news.
    if (topic !== "people") await this.notify();
  }

  override async alarm(): Promise<void> {
    await this.notify();
  }

  private async notify(): Promise<void> {
    const lookAgainAt = await notifyMembers(this.env, (member) => this.isUsing(member));
    if (lookAgainAt === null) return;
    const planned = await this.ctx.storage.getAlarm();
    if (planned === null || planned > lookAgainAt) await this.ctx.storage.setAlarm(lookAgainAt);
  }

  private isUsing(member: string): boolean {
    return this.ctx.getWebSockets().some((connection) => {
      if (connection.readyState !== WebSocket.OPEN || isOver(connection)) return false;
      const { name, usedAt } = pageOf(connection);
      return name === member && usedAt !== null && Date.now() - usedAt < IN_USE_MS;
    });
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
function readNotice(message: string | ArrayBuffer): Notice | null {
  if (typeof message !== "string" || message.length > LONGEST_NOTICE) return null;
  try {
    const { isInUse, typing } = JSON.parse(message) as { isInUse?: unknown; typing: Typing };
    if (typeof isInUse === "boolean") return { isInUse };
    const { channel, thread, isTyping } = typing;
    const isPlace = typeof channel === "string" && (thread === null || Number.isSafeInteger(thread));
    return isPlace && typeof isTyping === "boolean" ? { typing: { channel, thread, isTyping } } : null;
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

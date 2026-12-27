import { DurableObject, waitUntil } from "cloudflare:workers";
import { createMiddleware } from "hono/factory";

/** The kind of thing that changed. Every change can also show in chat. */
export type Topic = "messages" | "decisions" | "known-issues" | "handoffs";

/** What an open page receives. It says nothing of what was written, because a connection can outlive a login. */
export type Signal = { changed: Topic };

/** Holds the connection of every open page. */
export class LiveUpdates extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered without waking the object, so a page can keep its connection from timing out at no cost.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  override fetch(): Response {
    const { 0: page, 1: connection } = new WebSocketPair();
    // Unlike connection.accept(), this lets the object sleep while pages stay connected.
    this.ctx.acceptWebSocket(connection);
    return new Response(null, { status: 101, webSocket: page });
  }

  announce(topic: Topic): void {
    const signal = JSON.stringify({ changed: topic } satisfies Signal);
    for (const connection of this.ctx.getWebSockets()) {
      if (connection.readyState === WebSocket.OPEN) connection.send(signal);
    }
  }
}

export function connect(env: Env, request: Request): Promise<Response> {
  return liveUpdates(env).fetch(request);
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

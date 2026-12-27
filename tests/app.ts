import { createApp } from "../src/index.ts";

export const app = createApp(() => new Response("a page"));

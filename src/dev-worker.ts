import { createApp } from "./index.ts";

export { LiveUpdates } from "./live.ts";

const NEXT_DEV_SERVER = "http://localhost:3000";

export default createApp(
  (request) => {
    const { pathname, search } = new URL(request.url);
    return fetch(new Request(NEXT_DEV_SERVER + pathname + search, request));
  },
  { isDevelopment: true },
);

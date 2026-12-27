import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";

for (const port of [3000, 8787]) {
  const probe = createServer().listen(port);
  try {
    await once(probe, "listening");
  } catch {
    console.error(`Port ${port} is already in use. Stop the program using it, then run \`pnpm dev\` again.`);
    process.exit(1);
  }
  probe.close();
}

const servers = [
  ["next", "dev", "--hostname", "localhost", "--port", "3000"],
  ["wrangler", "dev", "--port", "8787"],
].map((args) => spawn("pnpm", ["exec", ...args], { stdio: ["ignore", "inherit", "inherit"] }));

function stopAll() {
  for (const server of servers) server.kill();
}

for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, stopAll);
for (const server of servers) {
  server.on("exit", (code) => {
    process.exitCode ||= code ?? 0;
    stopAll();
  });
}

import { spawn } from "node:child_process";

const servers = [
  ["next", "dev", "--port", "3000"],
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

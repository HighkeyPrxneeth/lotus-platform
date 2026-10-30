// Runs the local-ledger API and the Vite dev server together; stopping either stops both.
// PORT moves the API (passed to the Vite proxy as LOTUS_API_ORIGIN); LOTUS_WEB_PORT moves Vite.
import { spawn } from "node:child_process";

const apiPort = process.env.PORT ?? "8787";
const viteArgs = ["run", "dev", "-w", "apps/web", "--", "--host", "127.0.0.1"];
if (process.env.LOTUS_WEB_PORT) viteArgs.push("--port", process.env.LOTUS_WEB_PORT, "--strictPort");

const children = [
  spawn(process.execPath, ["apps/api/src/main.ts", "dev"], { stdio: "inherit" }),
  spawn("npm", viteArgs, {
    stdio: "inherit",
    env: { ...process.env, LOTUS_API_ORIGIN: `http://127.0.0.1:${apiPort}` },
  }),
];

const stop = () => {
  for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of children)
  child.on("exit", (code) => {
    if (code) process.exitCode = code;
    stop();
  });

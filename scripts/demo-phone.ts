// Opens a running demo to a phone. Phone cameras need HTTPS, so this uses Tailscale Serve, which
// reaches only devices signed in to your tailnet. `tailscale serve reset` closes it again.
import { spawnSync } from "node:child_process";
import { savedPatientLink } from "./seed/world.ts";

const port = process.env.PORT ?? "8787";

function tailscale(...args: string[]) {
  const result = spawnSync("tailscale", args, { encoding: "utf8" });
  if (result.error)
    throw new Error("Install Tailscale and sign in on this computer and the phone.");
  if (result.status !== 0) throw new Error(result.stderr.trim() || `tailscale ${args[0]} failed.`);
  return result.stdout;
}

function deviceName() {
  const status = JSON.parse(tailscale("status", "--json")) as {
    BackendState: string;
    Self?: { DNSName?: string };
  };
  if (status.BackendState !== "Running")
    throw new Error("Tailscale isn't connected. Run `tailscale up`, then try again.");
  const name = status.Self?.DNSName?.replace(/\.$/, "");
  if (!name) throw new Error("Tailscale gave no device name. Turn on MagicDNS for your tailnet.");
  return name;
}

try {
  const local = `http://127.0.0.1:${port}`;
  const running = await fetch(`${local}/api/session`).catch(() => null);
  if (!running?.ok)
    throw new Error(`Nothing is answering on ${local}. Run \`npm run demo\` first.`);
  const origin = `https://${deviceName()}`;
  tailscale("serve", "--bg", port);
  console.log(`\nOpen these on the phone, which must be signed in to the same tailnet:`);
  console.log(`\n  Patient app   ${origin}/patient`);
  console.log(`  Prescription  ${savedPatientLink().replace(local, origin)}\n`);
  console.log("Run `tailscale serve reset` when you finish.\n");
} catch (error) {
  console.error(`Could not open the demo to a phone: ${(error as Error).message}`);
  process.exit(1);
}

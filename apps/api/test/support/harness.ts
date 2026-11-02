import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { TestContext } from "node:test";
import { createApp, type LotusApp } from "../../src/app.ts";
import type { Config } from "../../src/config.ts";

export interface Running {
  base: string;
  service: LotusApp;
  dataDir: string;
}

/** Starts an app on an ephemeral port in a fresh temp directory, torn down after the test. */
export async function startService(
  t: TestContext,
  options: Partial<Config> = {},
): Promise<Running> {
  const dataDir = mkdtempSync(join(tmpdir(), "lotus-api-test-"));
  // Tests seal explicitly and set their own floor, so a run never races the background sealer.
  const service = createApp({
    dataDir,
    webDist: null,
    sealIntervalMs: 0,
    anonymityFloor: 1,
    ...options,
  });
  const server = await new Promise<import("node:http").Server>((done) => {
    const listening = service.app.listen(0, "127.0.0.1", () => done(listening));
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    await service.close();
    rmSync(dataDir, { recursive: true, force: true });
  });
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, service, dataDir };
}

export type ApiResponse = Record<string, any> & { status: number };

/** A browser-like client that keeps its session cookie and CSRF token. */
export function client(base: string) {
  let cookie = "";
  let csrf = "";
  return {
    async call(path: string, body?: unknown, method = body ? "POST" : "GET"): Promise<ApiResponse> {
      const response = await fetch(`${base}/api${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const setCookie = response.headers.get("set-cookie");
      if (setCookie) cookie = setCookie.split(";")[0]!;
      const data = (await response.json()) as Record<string, any>;
      if (data.csrf) csrf = data.csrf;
      return { ...data, status: response.status };
    },
    command(command: string, payload: unknown, requestId: string = randomUUID()) {
      return this.call("/commands", { command, payload, requestId });
    },
    /** A signed-in GET whose body is not JSON, such as a document download. */
    download(path: string): Promise<Response> {
      return fetch(`${base}/api${path}`, { headers: { Cookie: cookie } });
    },
  };
}

export type Client = ReturnType<typeof client>;

export const STAFF_ROLES = [
  ["Manufacturer", "manufacturer"],
  ["Distributor", "distributor"],
  ["Pharmacy A", "pharmacy"],
  ["Pharmacy B", "pharmacy"],
  ["Clinic", "prescriber"],
  ["Authority", "regulator"],
] as const;

export type OrgName = (typeof STAFF_ROLES)[number][0];

/**
 * Creates the operator, one organization per staff role and a signed-in staff client
 * for each, through the same setup and invitation routes a browser uses.
 */
export async function staffWorkspace(base: string) {
  const operator = client(base);
  const setup = await operator.call("/setup", {
    email: "operator@example.test",
    name: "Operator",
    password: "Operator-test-passphrase-123",
  });
  if (setup.status !== 201) throw new Error(`Setup failed: ${JSON.stringify(setup)}`);
  const orgs = {} as Record<OrgName, string>;
  const staff = {} as Record<OrgName, Client>;
  for (const [name, role] of STAFF_ROLES) {
    const created = await operator.command("createOrganization", {
      name,
      type: role,
      region: 1,
      facility: "Main",
    });
    orgs[name] = created.result.organization.id;
    const invitation = await operator.call("/invitations", {
      name,
      email: `${name.replaceAll(" ", "").toLowerCase()}@example.test`,
      role,
      orgId: orgs[name],
    });
    staff[name] = client(base);
    const joined = await staff[name].call("/join", {
      token: invitation.url.split("=")[1],
      password: "Staff-test-passphrase-123",
    });
    if (joined.status !== 201) throw new Error(`Join failed: ${JSON.stringify(joined)}`);
  }
  return { operator, orgs, staff };
}

export const inOneDay = () => Math.floor(Date.now() / 1000) + 86_400;

/** Registers a lot and moves `quantity` units through a distributor into Pharmacy A. */
export async function stockedLot(
  workspace: Awaited<ReturnType<typeof staffWorkspace>>,
  { lotNumber = `LOT-${randomUUID().slice(0, 8)}`, quantity = "1000", delivered = "200" } = {},
) {
  const { staff, orgs } = workspace;
  const lot = (
    await staff.Manufacturer.command("registerLot", {
      name: "Test medicine",
      namespace: "NDC",
      code: "0002-1433-80",
      lotNumber,
      quantity,
      expiry: inOneDay(),
    })
  ).result.lot;
  const outbound = await staff.Manufacturer.command("ship", {
    lotId: lot.id,
    toOrgId: orgs.Distributor,
    quantity: delivered,
  });
  await staff.Distributor.command("receive", {
    shipmentId: outbound.result.shipment.id,
    action: "accept",
  });
  const delivery = await staff.Distributor.command("ship", {
    lotId: lot.id,
    toOrgId: orgs["Pharmacy A"],
    quantity: delivered,
  });
  await staff["Pharmacy A"].command("receive", {
    shipmentId: delivery.result.shipment.id,
    action: "accept",
  });
  return lot;
}

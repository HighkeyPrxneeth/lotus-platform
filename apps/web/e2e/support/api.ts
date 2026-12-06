// API-side setup for the supply journey: a seven-organization consortium, prescriptions and
// stocked lots, all created through the same HTTP routes the app uses.
import { randomUUID } from "node:crypto";
import { newPatientSecret, commitmentAt, newPermit } from "@lotus/zk";
import { countRequest } from "./pace.ts";

export const PASSWORD = "Supply-flow-passphrase-42";

type Json = Record<string, any>;

/**
 * A signed-in API client: what a browser session does, without a browser. It keeps the session
 * cookie and the CSRF token (a per-session secret the API requires on every write) it is given.
 */
export function apiClient(baseUrl: string) {
  let cookie = "";
  let csrf = "";
  const client = {
    /** GET when there is no body, POST otherwise; returns the reply with its HTTP status. */
    async call(path: string, body?: unknown) {
      countRequest();
      const response = await fetch(`${baseUrl}/api${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const setCookie = response.headers.get("set-cookie");
      // Keep only `name=value`; the attributes after the first `;` are for browsers.
      if (setCookie) cookie = setCookie.split(";")[0]!;
      const data = (await response.json()) as Json;
      if (data.csrf) csrf = data.csrf;
      return { ...data, status: response.status } as Json;
    },
    /** Runs one ledger command and returns its result; throws unless the API answers 200. */
    async command(command: string, payload: unknown): Promise<Json> {
      const response = await client.call("/commands", {
        command,
        payload,
        requestId: randomUUID(),
      });
      if (response.status !== 200)
        throw new Error(`${command} failed: ${JSON.stringify(response.error)}`);
      return response.result;
    },
    workspace: () => client.call("/workspace"),
  };
  return client;
}

export type Client = ReturnType<typeof apiClient>;

/** One row per organization: staff key, name, type, facility and region. */
const ORGANIZATIONS = [
  ["manufacturer", "Meridian Pharma", "manufacturer", "Pune plant", 1],
  ["distributor", "Northline Distribution", "distributor", "Bengaluru hub", 1],
  ["pharmacy", "Northside Pharmacy", "pharmacy", "Main counter", 1],
  ["harbor", "Harbor Pharmacy", "pharmacy", "Harbor Road", 2],
  ["clinic", "Riverside Clinic", "prescriber", "Outpatients", 1],
  ["authority", "Central Safety Authority", "regulator", "Head office", 1],
  ["auditor", "Independent Audit Office", "auditor", "Remote", 1],
] as const;

export type StaffKey = (typeof ORGANIZATIONS)[number][0];

export const emailOf = (key: StaffKey) => `${key}@lotus.test`;

/** Creates the operator, the organizations and one staff member each, as the API tests do. */
export async function seedConsortium(baseUrl: string) {
  const operator = apiClient(baseUrl);
  const setup = await operator.call("/setup", {
    email: "operator@lotus.test",
    name: "Network Operator",
    password: PASSWORD,
  });
  if (setup.status !== 201) throw new Error(`Setup failed: ${JSON.stringify(setup)}`);
  const orgs = {} as Record<StaffKey, string>;
  const staff = {} as Record<StaffKey, Client>;
  for (const [key, name, type, facility, region] of ORGANIZATIONS) {
    const created = await operator.command("createOrganization", { name, type, region, facility });
    orgs[key] = created.organization.id;
    const invitation = await operator.call("/invitations", {
      name,
      email: emailOf(key),
      role: type,
      orgId: orgs[key],
    });
    staff[key] = apiClient(baseUrl);
    // The invitation link carries its token as `?invite=<token>`.
    const joined = await staff[key].call("/join", {
      token:
        new URL(invitation.url, baseUrl).searchParams.get("invite") ?? invitation.url.split("=")[1],
      password: PASSWORD,
    });
    if (joined.status !== 201) throw new Error(`Join failed: ${JSON.stringify(joined)}`);
  }
  return { orgs, staff };
}

/** The time `count` days from now, in seconds since 1970, as the ledger stores times. */
const days = (count: number) => Math.floor(Date.now() / 1000) + count * 86_400;

export interface PatientFixture {
  permitId: string;
  permitSecret: string;
  /** The patient code the app shows for commitment number `index`; each is good for one fill. */
  code: (index: number) => string;
}

/** A prescription and the one-time codes a patient's app would show for it. */
export async function issuePrescription(
  clinic: Client,
  code: string,
  quantity: string,
  network: string,
): Promise<PatientFixture> {
  const credential = newPermit();
  const secret = newPatientSecret();
  const issued = await clinic.command("issuePermit", {
    code,
    namespace: "NDC",
    quantity,
    expiry: days(30),
    holderCommit: credential.holderCommit,
  });
  return {
    permitId: issued.permit.id,
    permitSecret: credential.permitSecret,
    code: (index) =>
      JSON.stringify({
        v: 2,
        permitId: issued.permit.id,
        permitSecret: credential.permitSecret,
        commitment: commitmentAt(secret, index).toString(),
        index,
        network,
      }),
  };
}

/** Puts a lot straight on a pharmacy's shelf through the real custody commands. */
export async function stockLot(
  staff: Record<StaffKey, Client>,
  orgs: Record<StaffKey, string>,
  lot: { name: string; code: string; lotNumber: string; quantity: string; expiryDays: number },
  delivered: string,
) {
  const { lot: registered } = await staff.manufacturer.command("registerLot", {
    name: lot.name,
    namespace: "NDC",
    code: lot.code,
    lotNumber: lot.lotNumber,
    quantity: lot.quantity,
    expiry: days(lot.expiryDays),
  });
  const first = await staff.manufacturer.command("ship", {
    lotId: registered.id,
    toOrgId: orgs.distributor,
    quantity: delivered,
  });
  await staff.distributor.command("receive", { shipmentId: first.shipment.id, action: "accept" });
  const second = await staff.distributor.command("ship", {
    lotId: registered.id,
    toOrgId: orgs.pharmacy,
    quantity: delivered,
  });
  await staff.pharmacy.command("receive", { shipmentId: second.shipment.id, action: "accept" });
  return registered as Json;
}

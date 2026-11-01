/** Seeds a fresh API through the same routes a browser uses, for the end-to-end flows. */
import { randomUUID } from "node:crypto";

type Reply = Record<string, any> & { status: number };

function client(base: string) {
  let cookie = "";
  let csrf = "";
  const call = async (path: string, body?: unknown): Promise<Reply> => {
    const response = await fetch(`${base}/api${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        ...(csrf ? { "X-CSRF-Token": csrf } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0]!;
    const data = (await response.json()) as Record<string, unknown>;
    if (typeof data.csrf === "string") csrf = data.csrf;
    return { ...data, status: response.status };
  };
  return {
    call,
    command: (command: string, payload: unknown) =>
      call("/commands", { command, payload, requestId: randomUUID() }),
  };
}

export type Client = ReturnType<typeof client>;

const ROLES = [
  ["manufacturer", "Meridian Labs", "manufacturer"],
  ["distributor", "Coastal Distribution", "distributor"],
  ["pharmacy", "Northside Pharmacy", "pharmacy"],
  ["prescriber", "Harbor Clinic", "prescriber"],
  ["regulator", "Drug Safety Authority", "regulator"],
] as const;

type Staff = Record<(typeof ROLES)[number][0], Client>;

export interface Network extends Staff {
  name: string;
  orgs: Record<string, string>;
}

export async function seedNetwork(base: string): Promise<Network> {
  const operator = client(base);
  const setup = await operator.call("/setup", {
    email: "operator@lotus.test",
    name: "Operator",
    password: "Operator-test-passphrase-123",
  });
  if (setup.status !== 201) throw new Error(`Setup failed: ${JSON.stringify(setup)}`);
  const staff = {} as Staff;
  const orgs: Record<string, string> = {};
  for (const [key, name, role] of ROLES) {
    const created = await operator.command("createOrganization", {
      name,
      type: role,
      region: 1,
      facility: "Main",
    });
    orgs[key] = created.result.organization.id;
    const invitation = await operator.call("/invitations", {
      name,
      email: `${key}@lotus.test`,
      role,
      orgId: orgs[key],
    });
    staff[key] = client(base);
    const joined = await staff[key].call("/join", {
      token: invitation.url.split("=")[1],
      password: "Staff-test-passphrase-123",
    });
    if (joined.status !== 201) throw new Error(`Join failed: ${JSON.stringify(joined)}`);
  }
  const session = await operator.call("/session");
  return { ...staff, orgs, name: session.network };
}

/** Registers a lot and moves stock through the distributor into the pharmacy. */
export async function stockLot(
  { manufacturer, distributor, pharmacy, orgs }: Network,
  lotNumber: string,
) {
  const expiry = Math.floor(Date.now() / 1000) + 365 * 86_400;
  const registered = await manufacturer.command("registerLot", {
    name: "Atorvastatin 10 mg",
    namespace: "NDC",
    code: "0093-5057-98",
    lotNumber,
    quantity: "1000",
    expiry,
  });
  if (registered.status !== 200) throw new Error(`Register failed: ${JSON.stringify(registered)}`);
  const lot = registered.result.lot;
  const outbound = await manufacturer.command("ship", {
    lotId: lot.id,
    toOrgId: orgs.distributor,
    quantity: "200",
  });
  await distributor.command("receive", {
    shipmentId: outbound.result.shipment.id,
    action: "accept",
  });
  const delivery = await distributor.command("ship", {
    lotId: lot.id,
    toOrgId: orgs.pharmacy,
    quantity: "200",
  });
  await pharmacy.command("receive", { shipmentId: delivery.result.shipment.id, action: "accept" });
  return lot as { id: string; code: string; lotNumber: string };
}

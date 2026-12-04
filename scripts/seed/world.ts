// The demo's cast and story: nine organizations with one staff member each, four lots moved
// through real custody to pharmacies, and fills dispensed to simulated patients. Everything is
// created through the HTTP API, so the ledger holds exactly what the app itself would write.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { commitmentAt, newPatientSecret, newPermit } from "@lotus/zk";
import { apiClient, type ApiClient } from "./client.ts";

export const PASSWORD = process.env.LOTUS_DEMO_PASSWORD ?? "Lotus-demo-passphrase-2026";
export const operatorEmail = "operator@lotus.test";
export const staffEmail = (name: string) => `${name.toLowerCase()}@lotus.test`;
export const demoDataDir = resolve(".lotus-demo-data");

const patientLinkFile = resolve(demoDataDir, "patient-link.txt");

/** Each staff member's role, organization and region (a number standing for a district). */
const STAFF = {
  Maker: { role: "manufacturer", org: "Meridian Laboratories", region: 1 },
  Carrier: { role: "distributor", org: "Coastline Distribution", region: 1 },
  Northside: { role: "pharmacy", org: "Northside Pharmacy", region: 1 },
  Harbour: { role: "pharmacy", org: "Harbour Pharmacy", region: 2 },
  Lakeview: { role: "pharmacy", org: "Lakeview Pharmacy", region: 3 },
  Summit: { role: "pharmacy", org: "Summit Pharmacy", region: 4 },
  Clinic: { role: "prescriber", org: "Central Clinic", region: 1 },
  Authority: { role: "regulator", org: "Drug Safety Authority", region: 1 },
  Reviewer: { role: "auditor", org: "Independent Audit Office", region: 1 },
} as const;

type StaffName = keyof typeof STAFF;
type Pharmacy = "Northside" | "Harbour" | "Lakeview" | "Summit";

/** A simulated patient: the secret their phone would hold, and the lot they received. */
export interface Patient {
  secret: bigint;
  lotId: string;
}

interface SeededLot {
  id: string;
  code: string;
  lotNumber: string;
}

export interface World {
  /** A signed-in API client per staff member. */
  staff: Record<StaffName, ApiClient>;
  /** Organization ID per staff member. */
  orgs: Record<StaffName, string>;
  lots: { recalled: SeededLot; underReview: SeededLot; liquid: SeededLot; ointment: SeededLot };
  /** Patients by lot ID, in the order they were served. */
  patients: Map<string, Patient[]>;
}

const inOneYear = () => Math.floor(Date.now() / 1000) + 365 * 86_400;

/** Claims the empty network as its operator, then creates each organization and its staff. */
async function enrollStaff(baseUrl: string) {
  const operator = apiClient(baseUrl);
  await operator.call("/setup", {
    email: operatorEmail,
    name: "Priya Nair",
    password: PASSWORD,
  });
  const staff = {} as World["staff"];
  const orgs = {} as World["orgs"];
  for (const name of Object.keys(STAFF) as StaffName[]) {
    const { role, org, region } = STAFF[name];
    const created = await operator.command("createOrganization", {
      name: org,
      type: role,
      region,
      facility: "Main facility",
    });
    orgs[name] = created.organization.id;
    const invitation = await operator.call("/invitations", {
      name,
      email: staffEmail(name),
      role,
      orgId: orgs[name],
    });
    staff[name] = apiClient(baseUrl);
    // The invitation URL ends in `?invite=<token>`; joining with the token creates the account.
    await staff[name].call("/join", {
      token: invitation.url.split("=")[1],
      password: PASSWORD,
    });
  }
  return { staff, orgs };
}

/** Signs every staff account of a seeded network back in. */
export async function signInStaff(baseUrl: string) {
  const staff = {} as World["staff"];
  const orgs = {} as World["orgs"];
  for (const name of Object.keys(STAFF) as StaffName[]) {
    staff[name] = apiClient(baseUrl);
    const { user } = await staff[name].call("/login", {
      email: staffEmail(name),
      password: PASSWORD,
    });
    orgs[name] = user.orgId;
  }
  return { staff, orgs };
}

/**
 * Registers a lot and moves it through two-sided custody (each shipment is accepted by its
 * receiver): manufacturer to distributor, then 5,000 units to each pharmacy.
 */
export async function registerLot(
  world: Pick<World, "staff" | "orgs">,
  name: string,
  code: string,
  lotNumber: string,
  pharmacies: Pharmacy[],
): Promise<SeededLot> {
  const { staff, orgs } = world;
  const { lot } = await staff.Maker.command("registerLot", {
    name,
    namespace: "NDC",
    code,
    lotNumber,
    quantity: "20000",
    expiry: inOneYear(),
  });
  const delivered = 5000 * pharmacies.length;
  const inbound = await staff.Maker.command("ship", {
    lotId: lot.id,
    toOrgId: orgs.Carrier,
    quantity: String(delivered),
  });
  await staff.Carrier.command("receive", {
    shipmentId: inbound.shipment.id,
    action: "accept",
  });
  for (const pharmacy of pharmacies) {
    const delivery = await staff.Carrier.command("ship", {
      lotId: lot.id,
      toOrgId: orgs[pharmacy],
      quantity: "5000",
    });
    await staff[pharmacy].command("receive", {
      shipmentId: delivery.shipment.id,
      action: "accept",
    });
  }
  return { id: lot.id, code, lotNumber };
}

/**
 * Dispenses `records` fills of one lot at one pharmacy, all on one prescription, each to a new
 * patient. A fill records only the patient's commitment, a one-way fingerprint of their secret
 * (here its first one, index 0), so the ledger never learns who they are.
 */
async function dispenseToNewPatients(
  world: Pick<World, "staff" | "patients">,
  pharmacy: Pharmacy,
  lot: SeededLot,
  records: number,
) {
  const { staff, patients } = world;
  const credential = newPermit();
  const { permit } = await staff.Clinic.command("issuePermit", {
    code: lot.code,
    namespace: "NDC",
    quantity: "4000",
    expiry: inOneYear(),
    holderCommit: credential.holderCommit,
  });
  for (let fill = 0; fill < records; fill++) {
    const secret = newPatientSecret();
    await staff[pharmacy].command("dispense", {
      lotId: lot.id,
      permitId: permit.id,
      permitSecret: credential.permitSecret,
      quantity: fill % 3 === 0 ? "60" : "30",
      commitment: commitmentAt(secret, 0).toString(),
    });
    patients.set(lot.id, [...(patients.get(lot.id) ?? []), { secret, lotId: lot.id }]);
  }
}

/**
 * A prescriber's private link for a lot's product. It carries the permit secret after the `#`,
 * in the part of a URL that browsers never send to a server. The link is also saved to disk for
 * `npm run demo:phone`.
 */
export async function issuePatientLink(
  { staff }: Pick<World, "staff">,
  baseUrl: string,
  code: string,
) {
  const credential = newPermit();
  const expiry = Math.floor(Date.now() / 1000) + 30 * 86_400;
  const fields = { code, namespace: "NDC", quantity: "30", expiry };
  const { permit } = await staff.Clinic.command("issuePermit", {
    ...fields,
    holderCommit: credential.holderCommit,
  });
  const { network } = await staff.Clinic.call("/session");
  // `v: 2` is the version of the link format the patient app reads.
  const body = JSON.stringify({
    v: 2,
    id: permit.id,
    ...fields,
    holderCommit: credential.holderCommit,
    permitSecret: credential.permitSecret,
    network,
  });
  const link = `${baseUrl}/patient/medicines#permit=${Buffer.from(body).toString("base64url")}`;
  writeFileSync(patientLinkFile, link, { mode: 0o600 });
  return link;
}

export const savedPatientLink = () => readFileSync(patientLinkFile, "utf8");

/**
 * Organizations, staff, lots matching the sample recall notices, and dispenses across four
 * regions. The regulator's regional counts hide any region with fewer than 5 records, and some
 * of the small fill counts below fall under that line.
 */
export async function seedWorld(baseUrl: string): Promise<World> {
  const { staff, orgs } = await enrollStaff(baseUrl);
  const staffAndOrgs = { staff, orgs };
  const pharmacies: Pharmacy[] = ["Northside", "Harbour", "Lakeview", "Summit"];
  const lots = {
    recalled: await registerLot(
      staffAndOrgs,
      "Metrolene 500 mg tablets",
      "SMPL-2002-30",
      "TB23K118",
      pharmacies,
    ),
    underReview: await registerLot(
      staffAndOrgs,
      "Metrolene 500 mg tablets",
      "SMPL-2002-30",
      "TB23K119",
      ["Northside"],
    ),
    liquid: await registerLot(
      staffAndOrgs,
      "Ambrosyl oral liquid 100 mL",
      "SMPL-1001-01",
      "SMP24A01",
      pharmacies,
    ),
    // Registered under the notice's product code, but not the lot it names.
    ointment: await registerLot(
      staffAndOrgs,
      "Dermacort ointment 15 g",
      "SMPL-3003-15",
      "OT2405Y",
      ["Northside"],
    ),
  };
  const patients: World["patients"] = new Map();
  const world = { staff, orgs, lots, patients };
  for (const [pharmacy, records] of [
    ["Northside", 12],
    ["Harbour", 7],
    ["Lakeview", 3],
    ["Summit", 9],
  ] as const)
    await dispenseToNewPatients(world, pharmacy, lots.recalled, records);
  await dispenseToNewPatients(world, "Northside", lots.underReview, 5);
  for (const [pharmacy, records] of [
    ["Northside", 6],
    ["Harbour", 2],
    ["Lakeview", 2],
    ["Summit", 14],
  ] as const)
    await dispenseToNewPatients(world, pharmacy, lots.liquid, records);
  return world;
}

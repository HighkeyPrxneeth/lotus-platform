// The "Data display" section of the design gallery: badges, stats, the data table, hashes, the
// custody trail and cards, shown with made-up sample shipments.
import { Boxes, Package, ShieldAlert, Truck } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  CustodyTrail,
  DataTable,
  EmptyState,
  Hash,
  PageHeader,
  Section,
  Stat,
  StatusPill,
  Switch,
  type Column,
} from "@/design";
import { ExampleRow, GroupTitle, Specimen } from "./Specimen";

interface SampleShipment {
  id: string;
  lot: string;
  to: string;
  units: number;
  status: "pending" | "accepted" | "rejected";
}

const sampleShipments: SampleShipment[] = [
  {
    id: "0x4be1c09a7d2f",
    lot: "A24117",
    to: "Northside Pharmacy",
    units: 1200,
    status: "accepted",
  },
  {
    id: "0x91f0aa3c55e2",
    lot: "B11902",
    to: "Central Distribution",
    units: 4800,
    status: "pending",
  },
  { id: "0x0c7d2be81a4f", lot: "A24117", to: "Lakeview Pharmacy", units: 300, status: "rejected" },
];

const statusTones = { pending: "warning", accepted: "success", rejected: "danger" } as const;
const statusLabel = { pending: "In transit", accepted: "Accepted", rejected: "Rejected" };

const columns: Column<SampleShipment>[] = [
  {
    id: "to",
    header: "Recipient",
    primary: true,
    sortValue: (row) => row.to,
    cell: (row) => row.to,
  },
  {
    id: "lot",
    header: "Lot",
    sortValue: (row) => row.lot,
    cell: (row) => <span className="font-mono text-[13px]">{row.lot}</span>,
  },
  {
    id: "units",
    header: "Units",
    align: "right",
    sortValue: (row) => row.units,
    cell: (row) => row.units.toLocaleString(),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => (
      <StatusPill tone={statusTones[row.status]}>{statusLabel[row.status]}</StatusPill>
    ),
  },
  {
    id: "tx",
    header: "Transaction",
    hideOnMobile: true,
    cell: (row) => <Hash value={row.id} label="Transaction" />,
  },
];

export function DataGallery() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <GroupTitle id="data">Data display</GroupTitle>
      <BadgeSpecimen />
      <StatSpecimen />
      <DataTableSpecimen />
      <HashSpecimen />
      <CustodyTrailSpecimen />
      <CardSpecimen />
    </div>
  );
}

function BadgeSpecimen() {
  return (
    <Specimen
      name="Badge · StatusPill"
      file="Badge.tsx, StatusPill.tsx"
      note="Semantic color always comes with an icon or a word."
    >
      <div className="grid gap-3">
        <ExampleRow>
          <Badge>Neutral</Badge>
          <Badge tone="accent">Pharmacy</Badge>
          <Badge tone="success">Committed</Badge>
          <Badge tone="warning">Expiring</Badge>
          <Badge tone="danger">Class I</Badge>
          <Badge tone="info">Sandbox</Badge>
          <Badge tone="danger" variant="outline">
            Outline
          </Badge>
        </ExampleRow>
        <ExampleRow>
          <StatusPill tone="success">Accepted</StatusPill>
          <StatusPill tone="warning">In transit</StatusPill>
          <StatusPill tone="danger">Recalled</StatusPill>
          <StatusPill tone="info">Syncing</StatusPill>
          <StatusPill tone="neutral">Not yet</StatusPill>
          <StatusPill tone="success" size="md">
            Registered lot
          </StatusPill>
        </ExampleRow>
      </div>
    </Specimen>
  );
}

function StatSpecimen() {
  return (
    <Specimen name="Stat" file="Stat.tsx" className="grid grid-cols-2 gap-3 bg-bg lg:grid-cols-4">
      <Stat label="Units available" value="12,480" hint="320 in quarantine" icon={<Boxes />} />
      <Stat
        label="Incoming"
        value="3"
        hint="Waiting for acceptance"
        icon={<Truck />}
        tone="warning"
      />
      <Stat label="Active recalls" value="1" icon={<ShieldAlert />} tone="danger" />
      <Stat label="Loading" value="" loading />
    </Specimen>
  );
}

/** Two switches put the table into its loading and empty states, to show both. */
function DataTableSpecimen() {
  const [loading, setLoading] = useState(false);
  const [empty, setEmpty] = useState(false);
  return (
    <Specimen
      name="DataTable"
      file="DataTable.tsx"
      note="Sortable headers, skeleton rows, empty state; rows become cards on phones."
    >
      <ExampleRow className="mb-4">
        <Switch label="Loading" checked={loading} onCheckedChange={setLoading} />
        <Switch label="Empty" checked={empty} onCheckedChange={setEmpty} />
      </ExampleRow>
      <DataTable
        caption="Sample shipments"
        columns={columns}
        rows={empty ? [] : sampleShipments}
        rowKey={(row) => row.id}
        loading={loading}
        skeletonRows={3}
        empty={
          <EmptyState
            icon={<Truck aria-hidden />}
            title="No shipments yet"
            description="Shipments you send appear here until the recipient accepts them."
          />
        }
      />
    </Specimen>
  );
}

function HashSpecimen() {
  return (
    <Specimen
      name="Hash"
      file="Hash.tsx"
      note="Middle-truncated monospace. Click to copy; the tooltip shows the full value."
    >
      <ExampleRow>
        <Hash
          value="0x8f3a91c2e4b7d06a5f1e2c3b4a5d6e7f8091a2b3c4d5e6f708192a3b4c5db21c"
          label="Lot id"
        />
        <Hash
          value="17428919046603285671229031944920193302710264011723411529"
          label="Commitment"
          head={10}
          tail={6}
        />
        <Hash
          value="bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi"
          label="IPFS CID"
          head={8}
          tail={6}
        />
      </ExampleRow>
    </Specimen>
  );
}

function CustodyTrailSpecimen() {
  return (
    <Specimen
      name="CustodyTrail"
      file="CustodyTrail.tsx"
      note="Per-leg states. Vertical in narrow containers."
    >
      <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
          <CustodyTrail
            steps={[
              { stage: "manufacturer", state: "accepted", detail: "12 Mar" },
              { stage: "distributor", state: "accepted", detail: "14 Mar" },
              { stage: "pharmacy", state: "pending", detail: "Sent 18 Mar" },
              { stage: "dispensed", state: "none" },
            ]}
          />
          <CustodyTrail
            steps={[
              { stage: "manufacturer", state: "accepted" },
              { stage: "distributor", state: "rejected", label: "1 rejected" },
              { stage: "pharmacy", state: "none" },
              { stage: "dispensed", state: "none" },
            ]}
          />
        </div>
        <div className="max-w-xs">
          <CustodyTrail
            steps={[
              { stage: "manufacturer", state: "accepted" },
              { stage: "distributor", state: "accepted" },
              { stage: "pharmacy", state: "accepted", label: "2 accepted" },
              { stage: "dispensed", state: "withheld" },
            ]}
          />
        </div>
      </div>
    </Specimen>
  );
}

function CardSpecimen() {
  return (
    <Specimen
      name="Card · Section · PageHeader"
      file="Card.tsx, Section.tsx, PageHeader.tsx"
      className="bg-bg"
    >
      <PageHeader
        eyebrow="Manufacturer workspace"
        title="Products & lots"
        description="Register immutable batch identity, expiry, initial units and the certificate."
        actions={<Button leadingIcon={<Package aria-hidden />}>Register lot</Button>}
      />
      <Section title="Recent lots" description="A section groups related content inside a page.">
        <Card>
          <CardHeader
            icon={<Package />}
            title="Amoxicillin 500 mg"
            description="NDC 0093-3109 · lot A24117"
            actions={<StatusPill tone="success">Active</StatusPill>}
          />
          <CardBody>
            <p className="text-base text-fg-muted">
              Cards sit on a hairline border with a 12px radius.
            </p>
          </CardBody>
          <CardFooter>
            <Button variant="ghost">View custody</Button>
            <Button variant="secondary">Ship stock</Button>
          </CardFooter>
        </Card>
      </Section>
    </Specimen>
  );
}

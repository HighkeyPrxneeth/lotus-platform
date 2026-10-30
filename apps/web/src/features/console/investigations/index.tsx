import { Activity, FileLock2, Microscope, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Callout, PageHeader, Section, Select, Stat } from "@/design";
import { useWorkspace } from "@/lib/api/queries";
import type { Report } from "@/lib/api/types";
import { ReportSheet } from "./ReportSheet";
import { ReportsTable } from "./ReportsTable";
import { SignalsTable } from "./SignalsTable";

const ALL_LOTS = "all";

export default function InvestigationsSection() {
  const workspace = useWorkspace();
  const data = workspace.data;
  const [params] = useSearchParams();
  const [lotFilter, setLotFilter] = useState(params.get("lot") ?? ALL_LOTS);
  const [opened, setOpened] = useState<Report | null>(null);
  const loading = workspace.isPending;

  const lots = useMemo(() => data?.lots ?? [], [data]);
  const reports = useMemo(() => data?.reports ?? [], [data]);
  const signals = useMemo(() => lots.filter((lot) => lot.safetySignal), [lots]);
  const open = signals.filter((lot) => !lot.recallId).length;
  const severe = reports.filter((report) => report.severity >= 4).length;
  const reportedLots = lots.filter((lot) => lot.reportCount > 0);
  const shown =
    lotFilter === ALL_LOTS ? reports : reports.filter((report) => report.lotId === lotFilter);

  return (
    <>
      <PageHeader
        title="Safety investigations"
        description="Anonymous side-effect reports, each backed by a proof that the sender received the lot."
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Lots over threshold"
          value={signals.length}
          hint="Enough reports to review"
          icon={<Activity aria-hidden />}
          tone={signals.length ? "warning" : "default"}
          loading={loading}
        />
        <Stat
          label="Awaiting a decision"
          value={open}
          hint="Signals with no recall yet"
          icon={<Microscope aria-hidden />}
          loading={loading}
        />
        <Stat
          label="Anonymous reports"
          value={reports.length}
          hint="Encrypted narratives"
          icon={<FileLock2 aria-hidden />}
          loading={loading}
        />
        <Stat
          label="Severity 4 or 5"
          value={severe}
          hint="Self-reported by patients"
          icon={<TriangleAlert aria-hidden />}
          loading={loading}
        />
      </div>
      <Callout tone="warning" title="A threshold is not proof of causation" className="mt-4">
        A signal means enough eligible patients reported on one lot to need a review. The proofs
        show they received the lot. They don’t show the lot caused what they reported.
      </Callout>

      <Section
        title="Safety signals"
        description="Lots whose verified reports crossed the review threshold."
        className="mt-8"
      >
        <SignalsTable lots={signals} loading={loading} />
      </Section>

      <Section
        title="Report inbox"
        description="Narratives stay encrypted until authorized safety staff open them."
        className="mt-8"
        actions={
          reportedLots.length > 0 ? (
            <Select
              aria-label="Filter reports by lot"
              className="w-56 max-w-full"
              value={lotFilter}
              onValueChange={setLotFilter}
              options={[
                { value: ALL_LOTS, label: "All lots" },
                ...reportedLots.map((lot) => ({
                  value: lot.id,
                  label: `${lot.name} · ${lot.lotNumber}`,
                })),
              ]}
            />
          ) : undefined
        }
      >
        <ReportsTable reports={shown} lots={lots} loading={loading} onOpen={setOpened} />
      </Section>

      <ReportSheet
        report={opened}
        lot={lots.find((lot) => lot.id === opened?.lotId)}
        onClose={() => setOpened(null)}
      />
    </>
  );
}

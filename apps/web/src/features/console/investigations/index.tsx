/**
 * "Safety investigations" for the safety authority (the regulator role). Patients report side
 * effects anonymously, each report backed by a zero-knowledge proof that the sender really
 * received the lot (a proof that reveals nothing about who they are). Lots with enough reports
 * become safety signals to review; the inbox lists every encrypted report.
 */
import { Activity, FileLock2, Microscope, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Callout, PageHeader, Section, Select, Stat } from "@/design";
import { useWorkspace } from "@/lib/api/queries";
import type { Lot, Report } from "@/lib/api/types";
import { ReportSheet } from "./ReportSheet";
import { ReportsTable } from "./ReportsTable";
import { SignalsTable } from "./SignalsTable";

/** The lot filter's value for "no filter". */
const ALL_LOTS = "all";

export default function InvestigationsSection() {
  const workspaceQuery = useWorkspace();
  const workspace = workspaceQuery.data;
  const [params] = useSearchParams();
  // A link from a recall's safety reports card preselects its lot with ?lot=.
  const [lotFilter, setLotFilter] = useState(params.get("lot") ?? ALL_LOTS);
  const [openedReport, setOpenedReport] = useState<Report | null>(null);
  const loading = workspaceQuery.isPending;

  const lots = useMemo(() => workspace?.lots ?? [], [workspace]);
  const reports = useMemo(() => workspace?.reports ?? [], [workspace]);
  const signals = useMemo(() => lots.filter((lot) => lot.safetySignal), [lots]);
  const reportedLots = lots.filter((lot) => lot.reportCount > 0);
  const shownReports =
    lotFilter === ALL_LOTS ? reports : reports.filter((report) => report.lotId === lotFilter);

  return (
    <>
      <PageHeader
        title="Safety investigations"
        description="Anonymous side-effect reports, each backed by a proof that the sender received the lot."
      />
      <InvestigationStats signals={signals} reports={reports} loading={loading} />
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
            <LotFilter lots={reportedLots} value={lotFilter} onChange={setLotFilter} />
          ) : undefined
        }
      >
        <ReportsTable
          reports={shownReports}
          lots={lots}
          loading={loading}
          onOpen={setOpenedReport}
        />
      </Section>

      <ReportSheet
        report={openedReport}
        lot={lots.find((lot) => lot.id === openedReport?.lotId)}
        onClose={() => setOpenedReport(null)}
      />
    </>
  );
}

/** The four counts across the top of the page. */
function InvestigationStats({
  signals,
  reports,
  loading,
}: {
  signals: Lot[];
  reports: Report[];
  loading: boolean;
}) {
  const awaitingDecision = signals.filter((lot) => !lot.recallId).length;
  const severeCount = reports.filter((report) => report.severity >= 4).length;
  return (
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
        value={awaitingDecision}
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
        value={severeCount}
        hint="Self-reported by patients"
        icon={<TriangleAlert aria-hidden />}
        loading={loading}
      />
    </div>
  );
}

/** Narrows the report inbox to one lot. Only lots that have reports are offered. */
function LotFilter({
  lots,
  value,
  onChange,
}: {
  lots: Lot[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Select
      aria-label="Filter reports by lot"
      className="w-56 max-w-full"
      value={value}
      onValueChange={onChange}
      options={[
        { value: ALL_LOTS, label: "All lots" },
        ...lots.map((lot) => ({
          value: lot.id,
          label: `${lot.name} · ${lot.lotNumber}`,
        })),
      ]}
    />
  );
}

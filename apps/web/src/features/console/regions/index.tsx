/**
 * "Regional view" for the safety authority: where recalled lots were dispensed, by region, as a
 * privacy-controlled release (small counts are hidden before they reach the browser). Every
 * number is a dispense record, not a person and not a unit.
 */
import { Grid3x3, Info } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router";
import {
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  Skeleton,
} from "@/design";
import { useWorkspace } from "@/lib/api/queries";
import { largestReleased, regionsIn } from "@/lib/console/regions";
import { HeatGrid } from "./HeatGrid";
import { HeatLegend } from "./HeatLegend";

export default function RegionsSection() {
  const workspaceQuery = useWorkspace();
  const workspace = workspaceQuery.data;
  // A release with no cells means the recalled lot has no dispense records to map.
  const releases = useMemo(
    () => (workspace?.regions ?? []).filter((release) => release.cells.length > 0),
    [workspace],
  );
  const regions = useMemo(() => regionsIn(releases), [releases]);
  const largest = useMemo(() => largestReleased(releases), [releases]);
  const releasesWithoutRecords = (workspace?.regions.length ?? 0) - releases.length;

  return (
    <>
      <PageHeader
        title="Regional view"
        description="Where recalled lots were dispensed, as a privacy-controlled release."
      />
      <Callout tone="info" icon={<Info aria-hidden />} title="Every number is a dispense record">
        One record is one dispense event, not one person and not one unit. A patient with two
        dispenses counts twice.
      </Callout>
      <Card className="mt-4">
        <CardHeader
          title="Dispense records by region"
          description="Each row is a recalled lot and each column a region. Darker cells hold more records."
        />
        <CardBody>
          {workspaceQuery.isPending ? (
            <div className="grid gap-2" aria-busy="true">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
          ) : releases.length ? (
            <>
              <HeatGrid
                releases={releases}
                regions={regions}
                largest={largest}
                recalls={workspace?.recalls ?? []}
                lots={workspace?.lots ?? []}
              />
              <div className="mt-4 border-t border-border pt-4">
                <HeatLegend largest={largest} />
              </div>
            </>
          ) : (
            <NoReleaseYet anyWithoutRecords={releasesWithoutRecords > 0} />
          )}
        </CardBody>
      </Card>
      {releases.length > 0 && (
        <p className="mt-3 text-sm text-fg-muted">
          Regions with fewer than 5 records are suppressed. If that leaves a single hidden cell, the
          next smallest region is hidden too, so a suppressed cell can hold more than 5 once it
          protects another. Totals aren’t shown, because they could reveal what was hidden.
        </p>
      )}
    </>
  );
}

/** The empty state, which says whether recalls exist but have nothing to map. */
function NoReleaseYet({ anyWithoutRecords }: { anyWithoutRecords: boolean }) {
  return (
    <EmptyState
      icon={<Grid3x3 aria-hidden />}
      title="No regional release yet"
      description={
        anyWithoutRecords
          ? "The recalled lots have no dispense records, so there is nothing to map."
          : "A release is produced for each recall once its lot has dispense records."
      }
      action={
        <Button asChild variant="secondary">
          <Link to="/console/recalls">Open recalls</Link>
        </Button>
      }
    />
  );
}

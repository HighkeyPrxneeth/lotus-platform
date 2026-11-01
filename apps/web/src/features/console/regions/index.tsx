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
  const workspace = useWorkspace();
  const data = workspace.data;
  const releases = useMemo(
    () => (data?.regions ?? []).filter((release) => release.cells.length > 0),
    [data],
  );
  const regions = useMemo(() => regionsIn(releases), [releases]);
  const largest = useMemo(() => largestReleased(releases), [releases]);
  const withoutRecords = (data?.regions.length ?? 0) - releases.length;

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
          {workspace.isPending ? (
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
                recalls={data?.recalls ?? []}
                lots={data?.lots ?? []}
              />
              <div className="mt-4 border-t border-border pt-4">
                <HeatLegend largest={largest} />
              </div>
            </>
          ) : (
            <EmptyState
              icon={<Grid3x3 aria-hidden />}
              title="No regional release yet"
              description={
                withoutRecords
                  ? "The recalled lots have no dispense records, so there is nothing to map."
                  : "A release is produced for each recall once its lot has dispense records."
              }
              action={
                <Button asChild variant="secondary">
                  <Link to="/console/recalls">Open recalls</Link>
                </Button>
              }
            />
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

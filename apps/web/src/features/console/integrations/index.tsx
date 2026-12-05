/**
 * The Integrations screen for the operator and auditor: live health of the ledger, its gateway
 * and document storage, next to a feed of recently committed transactions.
 */
import { RotateCcw } from "lucide-react";
import { Button, Callout, PageHeader } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useIntegrations } from "@/lib/api/queries";
import { useLedgerStatus } from "@/lib/ledger";
import { ActivityStream } from "./ActivityStream";
import { StatusBoard } from "./StatusBoard";

export default function IntegrationsSection() {
  const integrationsQuery = useIntegrations();
  const statusQuery = useLedgerStatus();
  const failure = integrationsQuery.error ?? statusQuery.error;

  return (
    <>
      <PageHeader
        title="Integrations"
        description="Live status of the ledger, its gateway and document storage."
        actions={
          <Button
            variant="secondary"
            leadingIcon={<RotateCcw aria-hidden />}
            loading={integrationsQuery.isFetching}
            onClick={() => {
              integrationsQuery.refetch();
              statusQuery.refetch();
            }}
          >
            Check now
          </Button>
        }
      />
      {failure && (
        <Callout tone="danger" title="Couldn’t read every connection" className="mb-4">
          {errorMessage(failure)}
        </Callout>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <StatusBoard status={statusQuery.data} integrations={integrationsQuery.data} />
        <ActivityStream />
      </div>
    </>
  );
}

import { Badge, EmptyState, PageHeader } from "@/design";
import { useConsoleSection } from "@/app/console/useConsoleSection";

/**
 * Temporary body for console sections whose screens are not implemented yet. It renders the
 * section's registered title, purpose and icon so navigation, routing and layout can be exercised.
 */
export function SectionPlaceholder() {
  const section = useConsoleSection();
  if (!section) return null;
  return (
    <>
      <PageHeader title={section.title} description={section.description} />
      <div className="rounded-lg border border-border bg-surface shadow-xs">
        <EmptyState
          icon={section.icon}
          title={`${section.label} is not available yet`}
          description="This section is registered in the console and will show its records and actions here."
          action={<Badge tone="neutral">In progress</Badge>}
        />
      </div>
    </>
  );
}

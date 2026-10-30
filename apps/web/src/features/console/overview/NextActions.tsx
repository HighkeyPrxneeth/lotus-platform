import { ArrowRight, CircleCheck, CircleDot, ShieldAlert, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Card, CardBody, CardHeader, EmptyState, buttonClasses, cn } from "@/design";
import type { Workspace } from "@/lib/api/types";
import { nextActions, type NextAction } from "./next-actions";

const marks: Record<NextAction["tone"], { icon: ReactNode; tone: string }> = {
  danger: { icon: <ShieldAlert aria-hidden />, tone: "bg-danger-soft text-danger-text" },
  warning: { icon: <TriangleAlert aria-hidden />, tone: "bg-warning-soft text-warning-text" },
  accent: { icon: <CircleDot aria-hidden />, tone: "bg-accent-soft text-accent-text" },
};

export function NextActions({ workspace }: { workspace: Workspace }) {
  const actions = nextActions(workspace).slice(0, 5);
  return (
    <Card>
      <CardHeader title="Next actions" description="The most urgent first." />
      <CardBody className="pt-0">
        {actions.length === 0 ? (
          <EmptyState
            bordered
            className="py-6"
            icon={<CircleCheck aria-hidden />}
            title="All caught up"
            description="Nothing needs your attention right now."
          />
        ) : (
          <ul className="divide-y divide-border">
            {actions.map((action) => (
              <li key={action.id} className="flex items-center gap-3 py-2.5">
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-md [&_svg]:size-4",
                    marks[action.tone].tone,
                  )}
                >
                  {marks[action.tone].icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-base font-medium text-fg">{action.title}</div>
                  <div className="text-sm text-fg-muted">{action.detail}</div>
                </div>
                <Link
                  to={action.to}
                  className={buttonClasses("secondary", "sm")}
                  aria-label={`${action.label}: ${action.title}`}
                >
                  {action.label}
                  <ArrowRight aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

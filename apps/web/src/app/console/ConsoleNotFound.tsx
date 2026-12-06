// Shown inside the console frame for a /console/<something> address that matches no section.
import { Compass } from "lucide-react";
import { Link } from "react-router";
import { Button, EmptyState } from "@/design";

export default function ConsoleNotFound() {
  return (
    <EmptyState
      bordered
      icon={<Compass aria-hidden />}
      title="No section at this address"
      description="Use the sidebar or press ⌘K to jump to a section in your workspace."
      action={
        <Button asChild variant="secondary">
          <Link to="/console/overview">Go to overview</Link>
        </Button>
      }
    />
  );
}

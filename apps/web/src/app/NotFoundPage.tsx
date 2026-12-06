// The page for any address outside the console, patient and guardian areas that matches no route.
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/design";
import { PublicLayout } from "./public/PublicLayout";

export default function NotFoundPage() {
  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
        <p className="font-mono text-sm text-fg-subtle">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-fg">
          This page doesn’t exist
        </h1>
        <p className="mt-2 text-base text-fg-muted">
          Check the address, or head back to the start.
        </p>
        <Button
          asChild
          className="mt-6"
          variant="secondary"
          leadingIcon={<ArrowLeft aria-hidden />}
        >
          <Link to="/">Back to LOTUS</Link>
        </Button>
      </div>
    </PublicLayout>
  );
}

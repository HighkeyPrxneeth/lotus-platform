import { MailX } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import {
  Badge,
  Button,
  Callout,
  EmptyState,
  Field,
  Input,
  PasswordInput,
  Skeleton,
} from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useInvitation, useJoin } from "@/lib/api/queries";
import { roleName } from "@/lib/roles";
import { AuthLayout } from "./AuthLayout";
import { MIN_PASSWORD, newPasswordError } from "./validation";

/** Accepts a staff invitation: /join/<token>, or /join?invite=<token> as issued by the API. */
export default function JoinPage() {
  const params = useParams();
  const [search] = useSearchParams();
  const token = params.token ?? search.get("invite") ?? undefined;
  const invitation = useInvitation(token);
  const join = useJoin();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = newPasswordError(password);
    setError(found);
    if (found || !token) return;
    join.mutate({ token, password }, { onSuccess: () => navigate("/console", { replace: true }) });
  };

  if (!token || invitation.isError)
    return (
      <AuthLayout title="Join your organization">
        <div className="rounded-lg border border-border bg-surface shadow-xs">
          <EmptyState
            icon={<MailX aria-hidden />}
            title={token ? "This invitation can’t be used" : "No invitation in this link"}
            description={
              token
                ? errorMessage(invitation.error)
                : "Open the full link from your invitation email, or ask your operator for a new one."
            }
            action={
              <Button asChild variant="secondary">
                <Link to="/login">Go to sign in</Link>
              </Button>
            }
          />
        </div>
      </AuthLayout>
    );

  const invite = invitation.data;
  return (
    <AuthLayout
      title="Join your organization"
      description={
        invite ? (
          <>
            You’ve been invited as <span className="font-medium text-fg">{invite.name}</span>.
            Choose a password to activate your access.
          </>
        ) : (
          "Checking your invitation…"
        )
      }
    >
      {!invite ? (
        <div className="grid gap-4">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-10" />
        </div>
      ) : (
        <form noValidate onSubmit={submit} className="grid gap-4">
          {join.isError && <Callout tone="danger">{errorMessage(join.error)}</Callout>}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-2 px-3.5 py-3">
            <div className="min-w-0">
              <div className="truncate text-base font-medium text-fg">{invite.name}</div>
              <div className="truncate text-sm text-fg-muted">{invite.email}</div>
            </div>
            <Badge tone="accent">{roleName(invite.role)}</Badge>
          </div>
          <Field label="Invited email">
            <Input value={invite.email} readOnly size="lg" autoComplete="username" />
          </Field>
          <Field
            label="Choose a password"
            error={error}
            hint={error ? undefined : `At least ${MIN_PASSWORD} characters.`}
          >
            <PasswordInput
              name="password"
              autoComplete="new-password"
              autoFocus
              size="lg"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
          <Button type="submit" size="lg" loading={join.isPending} className="mt-2 w-full">
            Activate my access
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

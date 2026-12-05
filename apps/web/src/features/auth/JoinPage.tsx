// Accepting a staff invitation: the invited person sees who they were invited as, chooses a
// password, and lands in the console. A missing or unusable invitation gets a clear dead end.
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
import { MIN_PASSWORD_LENGTH, newPasswordError } from "./validation";

/** Accepts a staff invitation: /join/<token>, or /join?invite=<token> as issued by the API. */
export default function JoinPage() {
  const routeParams = useParams();
  const [searchParams] = useSearchParams();
  const token = routeParams.token ?? searchParams.get("invite") ?? undefined;
  const invitationQuery = useInvitation(token);
  const join = useJoin();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string>();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const newError = newPasswordError(password);
    setPasswordError(newError);
    if (newError || !token) return;
    join.mutate({ token, password }, { onSuccess: () => navigate("/console", { replace: true }) });
  };

  if (!token || invitationQuery.isError)
    return <InvitationUnusable token={token} error={invitationQuery.error} />;

  const invitation = invitationQuery.data;
  return (
    <AuthLayout
      title="Join your organization"
      description={
        invitation ? (
          <>
            You’ve been invited as <span className="font-medium text-fg">{invitation.name}</span>.
            Choose a password to activate your access.
          </>
        ) : (
          "Checking your invitation…"
        )
      }
    >
      {!invitation ? (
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
              <div className="truncate text-base font-medium text-fg">{invitation.name}</div>
              <div className="truncate text-sm text-fg-muted">{invitation.email}</div>
            </div>
            <Badge tone="accent">{roleName(invitation.role)}</Badge>
          </div>
          {/* Read-only, but there so password managers save the password under this email. */}
          <Field label="Invited email">
            <Input value={invitation.email} readOnly size="lg" autoComplete="username" />
          </Field>
          <Field
            label="Choose a password"
            error={passwordError}
            hint={passwordError ? undefined : `At least ${MIN_PASSWORD_LENGTH} characters.`}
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

/** No token in the link, or the API refused it (used up, expired or unknown). */
function InvitationUnusable({ token, error }: { token: string | undefined; error: unknown }) {
  return (
    <AuthLayout title="Join your organization">
      <div className="rounded-lg border border-border bg-surface shadow-xs">
        <EmptyState
          icon={<MailX aria-hidden />}
          title={token ? "This invitation can’t be used" : "No invitation in this link"}
          description={
            token
              ? errorMessage(error)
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
}

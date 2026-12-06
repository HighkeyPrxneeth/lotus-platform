// First-run setup: creates the first operator account for a new workspace. Once that exists the
// page sends everyone on to the console or the sign-in page.
import { ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import { Button, Callout, Field, Input, PasswordInput, Skeleton } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useSession, useSetup } from "@/lib/api/queries";
import { AuthLayout } from "./AuthLayout";
import {
  MIN_PASSWORD_LENGTH,
  emailError,
  hasErrors,
  newPasswordError,
  type FieldErrors,
} from "./validation";

/** First run: creates the operator account. The API accepts this only from the host computer. */
export default function SetupPage() {
  const session = useSession();
  const setup = useSetup();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<"email" | "password">>({});

  if (session.data && !session.data.setupRequired)
    return <Navigate to={session.data.user ? "/console" : "/login"} replace />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const newErrors = { email: emailError(email), password: newPasswordError(password) };
    setFieldErrors(newErrors);
    if (hasErrors(newErrors)) return;
    // The name is optional; a blank one becomes the default the field shows as its placeholder.
    setup.mutate(
      { name: name.trim() || "Workspace operator", email: email.trim(), password },
      { onSuccess: () => navigate("/console", { replace: true }) },
    );
  };

  return (
    <AuthLayout
      title="Set up your workspace"
      description="Create the first operator account. Operators approve organizations and invite their staff."
      footer={
        <span className="flex gap-2">
          <ShieldCheck className="mt-px size-4 shrink-0" aria-hidden />
          Setup only works from the computer running LOTUS, and only once.
        </span>
      }
    >
      {session.isPending ? (
        <div className="grid gap-4">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : (
        <form noValidate onSubmit={submit} className="grid gap-4">
          {setup.isError && <Callout tone="danger">{errorMessage(setup.error)}</Callout>}
          <Field label="Your name" hint="Shown in the audit journal.">
            <Input
              name="name"
              autoComplete="name"
              autoFocus
              size="lg"
              placeholder="Workspace operator"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Email" error={fieldErrors.email}>
            <Input
              name="email"
              type="email"
              inputMode="email"
              autoComplete="username"
              size="lg"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <Field
            label="Password"
            error={fieldErrors.password}
            hint={fieldErrors.password ? undefined : `At least ${MIN_PASSWORD_LENGTH} characters.`}
          >
            <PasswordInput
              name="password"
              autoComplete="new-password"
              size="lg"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
          <Button type="submit" size="lg" loading={setup.isPending} className="mt-2 w-full">
            Create operator account
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

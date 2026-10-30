import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { Button, Callout, Field, Input, PasswordInput, Skeleton } from "@/design";
import { errorMessage } from "@/lib/api/client";
import { useLogin, useSession } from "@/lib/api/queries";
import { AuthLayout } from "./AuthLayout";
import { emailError, hasErrors, safeNext, type FieldErrors } from "./validation";

export default function LoginPage() {
  const session = useSession();
  const login = useLogin();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors<"email" | "password">>({});
  const next = safeNext(params.get("next"));

  if (session.data?.setupRequired) return <Navigate to="/setup" replace />;
  if (session.data?.user) return <Navigate to={next} replace />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = {
      email: emailError(email),
      password: password ? undefined : "Enter your password.",
    };
    setErrors(found);
    if (hasErrors(found)) return;
    login.mutate(
      { email: email.trim(), password },
      { onSuccess: () => navigate(next, { replace: true }) },
    );
  };

  return (
    <AuthLayout
      title="Sign in to LOTUS"
      description="Use the staff account your organization invited you to."
      footer={
        <>
          Patients don’t need an account.{" "}
          <Link to="/patient" className="font-medium text-accent-text hover:underline">
            Open the patient app
          </Link>{" "}
          or{" "}
          <Link to="/verify" className="font-medium text-accent-text hover:underline">
            verify a pack
          </Link>
          .
        </>
      }
    >
      {session.isPending ? (
        <div className="grid gap-4">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-10" />
        </div>
      ) : (
        <form noValidate onSubmit={submit} className="grid gap-4">
          {login.isError && <Callout tone="danger">{errorMessage(login.error)}</Callout>}
          <Field label="Email" error={errors.email}>
            <Input
              name="email"
              type="email"
              autoComplete="username"
              inputMode="email"
              autoFocus
              size="lg"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <Field label="Password" error={errors.password}>
            <PasswordInput
              name="password"
              autoComplete="current-password"
              size="lg"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
          <Button type="submit" size="lg" loading={login.isPending} className="mt-2 w-full">
            Sign in
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

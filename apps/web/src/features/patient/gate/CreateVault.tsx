import { useState, type FormEvent } from "react";
import { Callout, Field, PasswordInput } from "@/design";
import { MIN_PASSPHRASE_LENGTH } from "@/lib/patient/sealed";
import { BigButton, ScreenHeader } from "../ui";
import { useT, useVault, useErrorText } from "../vault-context";
import { PassphraseMeter } from "./PassphraseMeter";

export function CreateVault({ onBack }: { onBack: () => void }) {
  const t = useT();
  const errorText = useErrorText();
  const { create } = useVault();
  const [passphrase, setPassphrase] = useState("");
  const [repeat, setRepeat] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tooShort = passphrase.length < MIN_PASSPHRASE_LENGTH;
  const mismatch = passphrase !== repeat;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (tooShort || mismatch) return;
    setBusy(true);
    setError(null);
    try {
      await create(passphrase);
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <ScreenHeader title={t("createTitle")} body={t("createBody")} />
      <div className="grid gap-4">
        <Field
          label={t("passphrase")}
          hint={t("passphraseHint")}
          error={submitted && tooShort ? t("passphraseShort") : undefined}
        >
          <PasswordInput
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
            autoComplete="new-password"
            className="h-12 text-lg"
          />
        </Field>
        <PassphraseMeter value={passphrase} />
        <Field
          label={t("passphraseRepeat")}
          error={submitted && mismatch ? t("passphraseMismatch") : undefined}
        >
          <PasswordInput
            value={repeat}
            onChange={(event) => setRepeat(event.target.value)}
            autoComplete="new-password"
            className="h-12 text-lg"
          />
        </Field>
        <Callout tone="neutral">{t("passphraseWarning")}</Callout>
        {error && <Callout tone="danger">{error}</Callout>}
        <BigButton type="submit" loading={busy}>
          {busy ? t("creating") : t("createAction")}
        </BigButton>
        <BigButton variant="ghost" onClick={onBack} disabled={busy}>
          {t("back")}
        </BigButton>
      </div>
    </form>
  );
}

// Creates the vault: the patient picks a passphrase (typed twice), and the browser derives the key
// that encrypts the vault from it. A new random patient secret is made inside the vault. Text is
// translated.
import { useState, type FormEvent } from "react";
import { Callout, Field, PasswordInput } from "@/design";
import { MIN_PASSPHRASE_LENGTH } from "@/lib/patient/sealed";
import { BigButton, ScreenHeader } from "../ui";
import { useT, useVault, useErrorText } from "../vault-context";
import { PassphraseMeter } from "./PassphraseMeter";

/** `onBack` returns to wherever the patient came from: the intro cards or the unlock screen. */
export function CreateVault({ onBack }: { onBack: () => void }) {
  const t = useT();
  const errorText = useErrorText();
  const { create } = useVault();
  const [passphrase, setPassphrase] = useState("");
  const [repeatedPassphrase, setRepeatedPassphrase] = useState("");
  // Field errors stay hidden until the first submit, so nobody is scolded while still typing.
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failureText, setFailureText] = useState<string | null>(null);

  const tooShort = passphrase.length < MIN_PASSPHRASE_LENGTH;
  const mismatch = passphrase !== repeatedPassphrase;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (tooShort || mismatch) return;
    setBusy(true);
    setFailureText(null);
    try {
      await create(passphrase);
    } catch (failure) {
      setFailureText(errorText(failure));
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
            value={repeatedPassphrase}
            onChange={(event) => setRepeatedPassphrase(event.target.value)}
            autoComplete="new-password"
            className="h-12 text-lg"
          />
        </Field>
        <Callout tone="neutral">{t("passphraseWarning")}</Callout>
        {failureText && <Callout tone="danger">{failureText}</Callout>}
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

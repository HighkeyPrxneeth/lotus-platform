// The Code tab: the patient picks a prescription and makes a one-time counter code (a QR code) for
// the pharmacist to scan. Each code uses the next commitment index, which is saved before the code
// appears. Text is translated.
import { ShieldCheck, FileText, QrCode } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Button, Callout, Card, EmptyState, Field, Select } from "@/design";
import { isExpired } from "@/lib/format";
import { dateIn } from "@/lib/i18n";
import { reserveCode } from "@/lib/patient/vault";
import { useRecallCheck } from "../recall-context";
import { BigButton, ScreenHeader } from "../ui";
import { useT, useVault, useWallet } from "../vault-context";
import { CODE_LIFETIME_MS, ShownCodeCard } from "./ShownCode";

export default function CodeScreen() {
  const t = useT();
  const wallet = useWallet();
  const { language, transact, shownCode, setShownCode } = useVault();
  const { feed } = useRecallCheck();
  const [searchParams] = useSearchParams();
  const activePermits = wallet.permits.filter((permit) => !isExpired(permit.expiry));
  // A ?permit= link from the Medicines tab wins; otherwise keep the prescription of the code
  // already on screen.
  const [selectedPermitId, setSelectedPermitId] = useState(
    searchParams.get("permit") ?? shownCode?.permitId ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const permit =
    activePermits.find((candidate) => candidate.id === selectedPermitId) ?? activePermits[0];

  /** The medicine's name from the public feed when known, else its code, plus the quantity. */
  const permitLabel = (candidate: { code: string; namespace: string; quantity: string }) => {
    const name = feed?.lots.find(
      (lot) => lot.code === candidate.code && lot.namespace === candidate.namespace,
    )?.name;
    return `${name ?? `${candidate.namespace} ${candidate.code}`} · ${t("unitsLabel", { count: candidate.quantity })}`;
  };

  /** The index reaches disk inside reserveCode, so a storage failure leaves nothing on screen. */
  const generate = async () => {
    if (!permit) return;
    setBusy(true);
    setSaveFailed(false);
    setShownCode(null);
    try {
      const code = await transact(async (current) => {
        const { wallet: next, code: reserved } = await reserveCode(current, permit);
        return [next, reserved];
      });
      setShownCode({ code, permitId: permit.id, expiresAt: Date.now() + CODE_LIFETIME_MS });
    } catch {
      setSaveFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (!activePermits.length) return <NoActivePermits hasExpired={wallet.permits.length > 0} />;

  return (
    <>
      <ScreenHeader title={t("codeTitle")} body={t("codeBody")} />
      <div className="grid gap-4">
        {activePermits.length > 1 && (
          <Field label={t("codePrescription")}>
            <Select
              className="h-12 text-lg"
              options={activePermits.map((candidate) => ({
                value: candidate.id,
                label: permitLabel(candidate),
                description: t("expiresOn", { date: dateIn(candidate.expiry, language) }),
              }))}
              value={permit?.id}
              onValueChange={(value) => {
                setSelectedPermitId(value);
                setShownCode(null);
              }}
            />
          </Field>
        )}
        {saveFailed && <Callout tone="danger">{t("codeSaveFailed")}</Callout>}
        {shownCode ? (
          <ShownCodeCard shown={shownCode} onNew={generate} busy={busy} />
        ) : (
          <GenerateCodeCard
            title={permit ? permitLabel(permit) : t("codeReady")}
            onGenerate={generate}
            busy={busy}
          />
        )}
        <Callout tone="neutral" icon={<ShieldCheck aria-hidden />} title={t("codeReveals")}>
          {t("codeRevealsBody")}
        </Callout>
      </div>
    </>
  );
}

/** No prescription can make a code: either all have expired or there are none yet. */
function NoActivePermits({ hasExpired }: { hasExpired: boolean }) {
  const t = useT();
  return (
    <>
      <ScreenHeader title={t("codeTitle")} body={t("codeBody")} />
      <Card>
        <EmptyState
          icon={<FileText aria-hidden />}
          title={t(hasExpired ? "codeAllExpiredTitle" : "codeNoPermitTitle")}
          description={t(hasExpired ? "codeAllExpiredBody" : "codeNoPermitBody")}
          action={
            <Button asChild>
              <Link to="/patient/medicines?add=1">{t("addPrescription")}</Link>
            </Button>
          }
        />
      </Card>
    </>
  );
}

function GenerateCodeCard({
  title,
  onGenerate,
  busy,
}: {
  title: string;
  onGenerate: () => void;
  busy: boolean;
}) {
  const t = useT();
  return (
    <Card className="p-6 text-center">
      <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-text [&_svg]:size-7">
        <QrCode aria-hidden />
      </span>
      <h2 className="mt-4 text-xl font-semibold text-fg">{title}</h2>
      <p className="mt-1 text-base text-fg-muted">{t("codeReadyBody")}</p>
      <BigButton className="mt-5" onClick={onGenerate} loading={busy}>
        {busy ? t("codeGenerating") : t("codeGenerate")}
      </BigButton>
    </Card>
  );
}

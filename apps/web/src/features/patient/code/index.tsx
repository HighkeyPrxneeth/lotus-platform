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
  const [params] = useSearchParams();
  const active = wallet.permits.filter((permit) => !isExpired(permit.expiry));
  const [selected, setSelected] = useState(params.get("permit") ?? shownCode?.permitId ?? "");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const permit = active.find((candidate) => candidate.id === selected) ?? active[0];

  const label = (candidate: { code: string; namespace: string; quantity: string }) => {
    const name = feed?.lots.find(
      (lot) => lot.code === candidate.code && lot.namespace === candidate.namespace,
    )?.name;
    return `${name ?? `${candidate.namespace} ${candidate.code}`} · ${t("unitsLabel", { count: candidate.quantity })}`;
  };

  /** The index reaches disk inside reserveCode, so a storage failure leaves nothing on screen. */
  const generate = async () => {
    if (!permit) return;
    setBusy(true);
    setFailed(false);
    setShownCode(null);
    try {
      const code = await transact(async (current) => {
        const { wallet: next, code: reserved } = await reserveCode(current, permit);
        return [next, reserved];
      });
      setShownCode({ code, permitId: permit.id, expiresAt: Date.now() + CODE_LIFETIME_MS });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (!active.length)
    return (
      <>
        <ScreenHeader title={t("codeTitle")} body={t("codeBody")} />
        <Card>
          <EmptyState
            icon={<FileText aria-hidden />}
            title={t(wallet.permits.length ? "codeAllExpiredTitle" : "codeNoPermitTitle")}
            description={t(wallet.permits.length ? "codeAllExpiredBody" : "codeNoPermitBody")}
            action={
              <Button asChild>
                <Link to="/patient/medicines?add=1">{t("addPrescription")}</Link>
              </Button>
            }
          />
        </Card>
      </>
    );

  return (
    <>
      <ScreenHeader title={t("codeTitle")} body={t("codeBody")} />
      <div className="grid gap-4">
        {active.length > 1 && (
          <Field label={t("codePrescription")}>
            <Select
              className="h-12 text-lg"
              options={active.map((candidate) => ({
                value: candidate.id,
                label: label(candidate),
                description: t("expiresOn", { date: dateIn(candidate.expiry, language) }),
              }))}
              value={permit?.id}
              onValueChange={(value) => {
                setSelected(value);
                setShownCode(null);
              }}
            />
          </Field>
        )}
        {failed && <Callout tone="danger">{t("codeSaveFailed")}</Callout>}
        {shownCode ? (
          <ShownCodeCard shown={shownCode} onNew={generate} busy={busy} />
        ) : (
          <Card className="p-6 text-center">
            <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-text [&_svg]:size-7">
              <QrCode aria-hidden />
            </span>
            <h2 className="mt-4 text-xl font-semibold text-fg">
              {permit ? label(permit) : t("codeReady")}
            </h2>
            <p className="mt-1 text-base text-fg-muted">{t("codeReadyBody")}</p>
            <BigButton className="mt-5" onClick={generate} loading={busy}>
              {busy ? t("codeGenerating") : t("codeGenerate")}
            </BigButton>
          </Card>
        )}
        <Callout tone="neutral" icon={<ShieldCheck aria-hidden />} title={t("codeReveals")}>
          {t("codeRevealsBody")}
        </Callout>
      </div>
    </>
  );
}

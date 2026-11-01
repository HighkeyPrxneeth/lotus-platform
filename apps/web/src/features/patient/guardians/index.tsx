import { CircleCheck, QrCode, ShieldAlert, Users } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Callout,
  Card,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  Input,
  StatusPill,
  toast,
} from "@/design";
import { saveVault, withGuardians } from "@/lib/patient/vault";
import { BigButton, ScreenHeader } from "../ui";
import { useT, useVault, useWallet, useErrorText } from "../vault-context";
import { HandoverSheet } from "./HandoverSheet";

export default function GuardiansScreen() {
  const t = useT();
  const errorText = useErrorText();
  const wallet = useWallet();
  const { transact, update } = useVault();
  const arrangement = wallet.guardians;
  const [busy, setBusy] = useState(false);
  const [handing, setHanding] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);

  const arrange = async () => {
    setBusy(true);
    try {
      await transact(async (current) => {
        const next = await withGuardians(current);
        await saveVault(next);
        return [next, undefined];
      });
      if (arrangement) toast.success(t("replaced"));
      setConfirming(false);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const changeGuardian = (position: number, change: { name?: string; handedOver?: boolean }) =>
    update((current) =>
      current.guardians
        ? {
            ...current,
            guardians: {
              ...current.guardians,
              guardians: current.guardians.guardians.map((guardian, index) =>
                index === position ? { ...guardian, ...change } : guardian,
              ),
            },
          }
        : current,
    ).catch((error: unknown) => toast.error(errorText(error)));

  return (
    <>
      <ScreenHeader
        back="/patient/settings"
        title={t("guardiansTitle")}
        body={t("guardiansBody")}
      />
      {arrangement ? (
        <div className="grid gap-3">
          {arrangement.guardians.some((guardian) => !guardian.share) && (
            <Callout tone="info">{t("guardiansRestoredNote")}</Callout>
          )}
          {arrangement.guardians.map((guardian, position) => (
            <Card key={`${arrangement.id}-${position}`} className="p-4" data-testid="guardian">
              <div className="flex items-center gap-2">
                <Input
                  aria-label={t("guardianName", { number: position + 1 })}
                  defaultValue={guardian.name}
                  maxLength={40}
                  onBlur={(event) => {
                    const name = event.target.value.trim();
                    if (name && name !== guardian.name) void changeGuardian(position, { name });
                  }}
                  className="h-10 flex-1 text-lg"
                />
                <StatusPill
                  tone={guardian.handedOver ? "success" : "neutral"}
                  icon={guardian.handedOver ? <CircleCheck aria-hidden /> : undefined}
                >
                  {t(guardian.handedOver ? "guardianHanded" : "guardianNotHanded")}
                </StatusPill>
              </div>
              {guardian.share ? (
                <Button
                  variant="secondary"
                  className="mt-3 h-11 w-full"
                  onClick={() => setHanding(position)}
                  leadingIcon={<QrCode aria-hidden />}
                >
                  {t("guardianHandOver")}
                </Button>
              ) : (
                <p className="mt-2 text-sm text-fg-subtle">{t("guardianRestored")}</p>
              )}
            </Card>
          ))}
          <Callout tone="neutral" icon={<ShieldAlert aria-hidden />}>
            {t("guardiansAdvice")}
          </Callout>
          <Dialog open={confirming} onOpenChange={setConfirming}>
            <DialogTrigger asChild>
              <Button variant="ghost" className="h-11">
                {t("guardiansReplace")}
              </Button>
            </DialogTrigger>
            <DialogContent
              size="sm"
              title={t("replaceTitle")}
              description={t("replaceBody")}
              footer={
                <>
                  <DialogClose asChild>
                    <Button variant="secondary">{t("cancel")}</Button>
                  </DialogClose>
                  <Button loading={busy} onClick={arrange}>
                    {t("replaceConfirm")}
                  </Button>
                </>
              }
            />
          </Dialog>
          <HandoverSheet
            arrangement={arrangement}
            position={handing}
            onClose={() => setHanding(null)}
            onHanded={(position) => {
              void changeGuardian(position, { handedOver: true });
              setHanding(null);
            }}
          />
        </div>
      ) : (
        <Card className="p-6 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-text [&_svg]:size-7">
            <Users aria-hidden />
          </span>
          <p className="mt-4 text-base text-fg-muted">{t("guardiansAdvice")}</p>
          <BigButton className="mt-5" onClick={arrange} loading={busy}>
            {t("guardiansCreate")}
          </BigButton>
        </Card>
      )}
    </>
  );
}

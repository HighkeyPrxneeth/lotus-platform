// Settings > Guardians: three trusted people who each keep one share of the patient secret. Any two
// shares together restore the secret (one alone reveals nothing), which is how a lost vault is
// recovered. Here the patient names the guardians, hands each one a share, or replaces them all.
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
import { saveVault, withGuardians, type Guardian, type Wallet } from "@/lib/patient/vault";
import { BigButton, ScreenHeader } from "../ui";
import { useT, useVault, useWallet, useErrorText } from "../vault-context";
import { HandoverSheet } from "./HandoverSheet";

type GuardianChange = { name?: string; handedOver?: boolean };

/** The wallet with one guardian changed. A wallet without guardians is returned as it is. */
function withGuardianChanged(wallet: Wallet, position: number, change: GuardianChange): Wallet {
  if (!wallet.guardians) return wallet;
  const guardians = wallet.guardians.guardians.map((guardian, index) =>
    index === position ? { ...guardian, ...change } : guardian,
  );
  return { ...wallet, guardians: { ...wallet.guardians, guardians } };
}

export default function GuardiansScreen() {
  const t = useT();
  const errorText = useErrorText();
  const wallet = useWallet();
  const { transact, update } = useVault();
  const arrangement = wallet.guardians;
  const [busy, setBusy] = useState(false);
  // The guardian whose handover sheet is open, by position in the list.
  const [handoverPosition, setHandoverPosition] = useState<number | null>(null);
  const [confirmingReplace, setConfirmingReplace] = useState(false);

  /** Splits the secret into fresh shares: the first set of guardians, or a replacement set. */
  const makeGuardians = async () => {
    setBusy(true);
    try {
      await transact(async (current) => {
        const next = await withGuardians(current);
        await saveVault(next);
        return [next, undefined];
      });
      if (arrangement) toast.success(t("replaced"));
      setConfirmingReplace(false);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const changeGuardian = (position: number, change: GuardianChange) =>
    update((current) => withGuardianChanged(current, position, change)).catch((error: unknown) =>
      toast.error(errorText(error)),
    );

  if (!arrangement)
    return (
      <>
        <GuardiansHeader />
        <NoGuardiansYet busy={busy} onCreate={makeGuardians} />
      </>
    );

  return (
    <>
      <GuardiansHeader />
      <div className="grid gap-3">
        {/* A restored backup brings names back but never shares. */}
        {arrangement.guardians.some((guardian) => !guardian.share) && (
          <Callout tone="info">{t("guardiansRestoredNote")}</Callout>
        )}
        {arrangement.guardians.map((guardian, position) => (
          <GuardianCard
            // The arrangement id in the key gives a replacement set fresh name fields.
            key={`${arrangement.id}-${position}`}
            guardian={guardian}
            position={position}
            onRename={(name) => void changeGuardian(position, { name })}
            onHandOver={() => setHandoverPosition(position)}
          />
        ))}
        <Callout tone="neutral" icon={<ShieldAlert aria-hidden />}>
          {t("guardiansAdvice")}
        </Callout>
        <ReplaceGuardiansDialog
          open={confirmingReplace}
          onOpenChange={setConfirmingReplace}
          busy={busy}
          onConfirm={makeGuardians}
        />
        <HandoverSheet
          arrangement={arrangement}
          position={handoverPosition}
          onClose={() => setHandoverPosition(null)}
          onHanded={(position) => {
            void changeGuardian(position, { handedOver: true });
            setHandoverPosition(null);
          }}
        />
      </div>
    </>
  );
}

function GuardiansHeader() {
  const t = useT();
  return (
    <ScreenHeader back="/patient/settings" title={t("guardiansTitle")} body={t("guardiansBody")} />
  );
}

/** One guardian: an editable name, whether their share was handed over, and the handover button. */
function GuardianCard({
  guardian,
  position,
  onRename,
  onHandOver,
}: {
  guardian: Guardian;
  position: number;
  onRename: (name: string) => void;
  onHandOver: () => void;
}) {
  const t = useT();
  return (
    <Card className="p-4" data-testid="guardian">
      <div className="flex items-center gap-2">
        <Input
          aria-label={t("guardianName", { number: position + 1 })}
          defaultValue={guardian.name}
          maxLength={40}
          // Saved when the field loses focus, and only for a real, non-empty change.
          onBlur={(event) => {
            const name = event.target.value.trim();
            if (name && name !== guardian.name) onRename(name);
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
          onClick={onHandOver}
          leadingIcon={<QrCode aria-hidden />}
        >
          {t("guardianHandOver")}
        </Button>
      ) : (
        <p className="mt-2 text-sm text-fg-subtle">{t("guardianRestored")}</p>
      )}
    </Card>
  );
}

/** New shares do not combine with old ones, so every guardian needs a new share: it asks first. */
function ReplaceGuardiansDialog({
  open,
  onOpenChange,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onConfirm: () => void;
}) {
  const t = useT();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
            <Button loading={busy} onClick={onConfirm}>
              {t("replaceConfirm")}
            </Button>
          </>
        }
      />
    </Dialog>
  );
}

function NoGuardiansYet({ busy, onCreate }: { busy: boolean; onCreate: () => void }) {
  const t = useT();
  return (
    <Card className="p-6 text-center">
      <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-text [&_svg]:size-7">
        <Users aria-hidden />
      </span>
      <p className="mt-4 text-base text-fg-muted">{t("guardiansAdvice")}</p>
      <BigButton className="mt-5" onClick={onCreate} loading={busy}>
        {t("guardiansCreate")}
      </BigButton>
    </Card>
  );
}

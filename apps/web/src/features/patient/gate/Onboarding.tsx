// The first-run intro: three translated cards, with a language picker so the patient can switch
// language before reading anything. The last card leads to creating the vault.
import { Eye, KeyRound, ShieldCheck } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Select } from "@/design";
import { languageOptions, type Language, type MessageKey } from "@/lib/i18n";
import { BigButton } from "../ui";
import { useT, useVault } from "../vault-context";

const steps: { icon: ReactNode; title: MessageKey; body: MessageKey }[] = [
  { icon: <KeyRound aria-hidden />, title: "onboard1Title", body: "onboard1Body" },
  { icon: <Eye aria-hidden />, title: "onboard2Title", body: "onboard2Body" },
  { icon: <ShieldCheck aria-hidden />, title: "onboard3Title", body: "onboard3Body" },
];

/** Three calm cards: where the data lives, how checks work, and what a response reveals. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const t = useT();
  const { language, setLanguage } = useVault();
  const [step, setStep] = useState(0);
  const currentStep = steps[step]!;
  const isLastStep = step === steps.length - 1;
  return (
    <div className="flex min-h-[calc(100dvh-180px)] flex-col md:min-h-full">
      <div className="flex items-center justify-between gap-3">
        <Select
          aria-label={t("chooseLanguage")}
          options={languageOptions}
          value={language}
          onValueChange={(value) => setLanguage(value as Language)}
          className="w-32"
        />
        {!isLastStep && (
          <Button variant="ghost" onClick={onDone}>
            {t("onboardSkip")}
          </Button>
        )}
      </div>
      <div className="flex flex-1 flex-col justify-center py-8">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-accent-soft text-accent-text [&_svg]:size-8">
          {currentStep.icon}
        </span>
        <p className="mt-8 text-sm font-medium text-fg-subtle">
          {t("onboardStep", { step: step + 1 })}
        </p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-fg">
          {t(currentStep.title)}
        </h1>
        <p className="mt-3 text-lg leading-relaxed text-fg-muted">{t(currentStep.body)}</p>
      </div>
      <div className="grid gap-5 pb-2">
        {/* Progress dots: the current step's dot is drawn wider. */}
        <div className="flex justify-center gap-1.5" aria-hidden>
          {steps.map((_, index) => (
            <span
              key={index}
              className={
                index === step
                  ? "h-1.5 w-5 rounded-full bg-accent transition-all duration-200"
                  : "h-1.5 w-1.5 rounded-full bg-border-strong transition-all duration-200"
              }
            />
          ))}
        </div>
        <BigButton onClick={() => (isLastStep ? onDone() : setStep(step + 1))}>
          {isLastStep ? t("onboardStart") : t("continue")}
        </BigButton>
      </div>
    </div>
  );
}

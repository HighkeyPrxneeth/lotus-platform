// The Home tab: the recall status at the top, a to-do list of things worth doing next, a link to
// public recall notices, and the most recent medicines. Text is translated.
import {
  Archive,
  Bell,
  FileText,
  Megaphone,
  Pill,
  Plus,
  ReceiptText,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { StatusPill } from "@/design";
import { dateIn } from "@/lib/i18n";
import type { Medicine } from "@/lib/patient/recalls";
import { backupStatus } from "@/lib/patient/vault";
import { useRecallCheck } from "../recall-context";
import { Row, RowGroup } from "../ui";
import { useT, useVault, useWallet } from "../vault-context";
import { StatusHero } from "./StatusHero";

interface Task {
  key: string;
  icon: ReactNode;
  title: string;
  detail: string;
  to: string;
}

/**
 * The to-do list, most urgent first: unanswered recalls, then a first prescription, receipts still
 * to import, and finally guardians or, once those exist, a backup.
 */
function useTasks(): Task[] {
  const t = useT();
  const wallet = useWallet();
  const { unanswered, medicines } = useRecallCheck();
  const tasks: Task[] = unanswered.map(({ recall, lot }) => ({
    key: recall.id,
    icon: <Bell aria-hidden />,
    title: t("todoRespond", { name: lot?.name ?? t("medicine") }),
    detail: t("todoRespondBody"),
    to: "/patient/alerts",
  }));
  if (!wallet.permits.length && !medicines.length)
    tasks.push({
      key: "prescription",
      icon: <Plus aria-hidden />,
      title: t("todoPrescription"),
      detail: t("todoPrescriptionBody"),
      to: "/patient/medicines?add=1",
    });
  for (const { record, lot, receipt } of medicines) {
    if (receipt) continue;
    tasks.push({
      key: `receipt-${record.commitment}`,
      icon: <ReceiptText aria-hidden />,
      title: t("todoReceipt", { name: lot?.name ?? t("medicine") }),
      detail: t("todoReceiptBody"),
      to: "/patient/medicines?add=1",
    });
  }
  // A backup can only be opened with the guardians' help, so it is suggested only once they exist.
  if (!wallet.guardians) {
    tasks.push({
      key: "guardians",
      icon: <Users aria-hidden />,
      title: t("todoGuardians"),
      detail: t("todoGuardiansBody"),
      to: "/patient/settings/guardians",
    });
  } else {
    const backupState = backupStatus(wallet).state;
    if (backupState !== "current")
      tasks.push({
        key: "backup",
        icon: <Archive aria-hidden />,
        title: t("todoBackup"),
        detail: t(backupState === "none" ? "todoBackupNone" : "todoBackupBody"),
        to: "/patient/settings/backup",
      });
  }
  return tasks;
}

export default function PatientHomeScreen() {
  const t = useT();
  const { medicines, notices, state } = useRecallCheck();
  const tasks = useTasks();
  return (
    <>
      <StatusHero />
      <p className="mt-3 flex items-center justify-center gap-1.5 text-sm text-fg-subtle [&_svg]:size-3.5">
        <ShieldCheck aria-hidden />
        {t("privacyNote")}
      </p>
      {tasks.length > 0 && (
        <RowGroup title={t("sectionToDo")} className="mt-7">
          {tasks.map((task) => (
            <Row
              key={task.key}
              icon={task.icon}
              title={task.title}
              detail={task.detail}
              to={task.to}
            />
          ))}
        </RowGroup>
      )}
      {/* Shown only when the latest check of the feed worked. */}
      {state === "fresh" && notices.length > 0 && (
        <RowGroup className="mt-7">
          <Row
            icon={<Megaphone aria-hidden />}
            title={
              notices.length === 1
                ? t("homeNoticesOne")
                : t("homeNoticesMany", { count: notices.length })
            }
            detail={t("homeNoticesBody")}
            to="/patient/alerts"
          />
        </RowGroup>
      )}
      <RecentMedicines recentMedicines={medicines.slice(0, 3)} />
    </>
  );
}

function RecentMedicines({ recentMedicines }: { recentMedicines: Medicine[] }) {
  const t = useT();
  const { language } = useVault();
  return (
    <RowGroup
      title={t("sectionRecent")}
      action={
        recentMedicines.length > 0 && (
          <Link to="/patient/medicines" className="text-sm font-medium text-accent-text">
            {t("seeAll")}
          </Link>
        )
      }
    >
      {recentMedicines.length ? (
        recentMedicines.map(({ record, lot, receipt, recall }) => (
          <Row
            key={record.commitment}
            icon={<Pill aria-hidden />}
            title={lot?.name ?? t("medicine")}
            // The lot and, once a receipt is imported, the day the medicine was handed over.
            detail={[
              t("lotLabel", { lot: lot?.lotNumber ?? "" }),
              receipt ? dateIn(receipt.at, language) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            trailing={
              recall ? <StatusPill tone="danger">{t("statusRecalled")}</StatusPill> : undefined
            }
            to="/patient/medicines"
          />
        ))
      ) : (
        <Row
          icon={<FileText aria-hidden />}
          title={t("noMedicinesTitle")}
          detail={t("noMedicinesBody")}
        />
      )}
    </RowGroup>
  );
}

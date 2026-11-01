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
  for (const { record, lot, receipt } of medicines)
    if (!receipt)
      tasks.push({
        key: `receipt-${record.commitment}`,
        icon: <ReceiptText aria-hidden />,
        title: t("todoReceipt", { name: lot?.name ?? t("medicine") }),
        detail: t("todoReceiptBody"),
        to: "/patient/medicines?add=1",
      });
  if (!wallet.guardians)
    tasks.push({
      key: "guardians",
      icon: <Users aria-hidden />,
      title: t("todoGuardians"),
      detail: t("todoGuardiansBody"),
      to: "/patient/settings/guardians",
    });
  else {
    const backup = backupStatus(wallet).state;
    if (backup !== "current")
      tasks.push({
        key: "backup",
        icon: <Archive aria-hidden />,
        title: t("todoBackup"),
        detail: t(backup === "none" ? "todoBackupNone" : "todoBackupBody"),
        to: "/patient/settings/backup",
      });
  }
  return tasks;
}

export default function PatientHomeScreen() {
  const t = useT();
  const { language } = useVault();
  const { medicines, notices, state } = useRecallCheck();
  const tasks = useTasks();
  const recent = medicines.slice(0, 3);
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
      <RowGroup
        title={t("sectionRecent")}
        action={
          recent.length > 0 && (
            <Link to="/patient/medicines" className="text-sm font-medium text-accent-text">
              {t("seeAll")}
            </Link>
          )
        }
      >
        {recent.length ? (
          recent.map(({ record, lot, receipt, recall }) => (
            <Row
              key={record.commitment}
              icon={<Pill aria-hidden />}
              title={lot?.name ?? t("medicine")}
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
    </>
  );
}

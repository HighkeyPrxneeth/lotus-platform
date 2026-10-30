import { Pill } from "lucide-react";
import { ScreenPlaceholder } from "../ScreenPlaceholder";

export default function MedicinesScreen() {
  return (
    <ScreenPlaceholder
      title="Medicines"
      description="Prescriptions and the medicines dispensed to you."
      icon={<Pill aria-hidden />}
      purpose="Lists your prescription permits and dispensed lots, with each lot's custody trail and recall status."
    />
  );
}

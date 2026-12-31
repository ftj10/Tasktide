import { useTranslation } from "react-i18next";
import type { planProgress } from "../app/planProgress";
import { Sea } from "./Sea";

export function PlanPicture({ date, ...progress }: ReturnType<typeof planProgress> & { date: string }) {
  const { t } = useTranslation();
  return <Sea title={t("plan.title")} subtitle={date} progress={progress} />;
}

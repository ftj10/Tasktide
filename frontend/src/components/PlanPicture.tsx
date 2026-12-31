import { useTranslation } from "react-i18next";
import type { planProgress } from "../app/planProgress";
import { Sea } from "./Sea";

export function PlanPicture({ date, clean, ...progress }: ReturnType<typeof planProgress> & { date: string; clean?: boolean }) {
  const { t } = useTranslation();
  return <Sea clean={clean} title={t("plan.title")} subtitle={date} progress={progress} />;
}

import { createContext } from "react";
import type { Look, LookChoice, PlanView, SizeChoice, TextSize } from "./look";

export const LookContext = createContext<{
  planView: PlanView;
  choosePlanView: (view: PlanView) => void;
  choice: LookChoice;
  look: Look;
  size: SizeChoice;
  deviceSize: TextSize;
  chooseSize: (value: SizeChoice) => void;
  choose: (choice: LookChoice) => void;
}>({ planView: "full", choosePlanView: () => {}, choice: "auto", look: "day", size: "device", deviceSize: "normal", chooseSize: () => {}, choose: () => {} });

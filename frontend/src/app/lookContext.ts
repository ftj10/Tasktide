import { createContext } from "react";
import type { Look, LookChoice, SizeChoice, TextSize } from "./look";

export const LookContext = createContext<{
  choice: LookChoice;
  look: Look;
  size: SizeChoice;
  deviceSize: TextSize;
  chooseSize: (value: SizeChoice) => void;
  choose: (choice: LookChoice) => void;
}>({ choice: "auto", look: "day", size: "device", deviceSize: "normal", chooseSize: () => {}, choose: () => {} });

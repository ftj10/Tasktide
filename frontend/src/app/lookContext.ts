import { createContext } from "react";
import type { Look, LookChoice } from "./look";

export const LookContext = createContext<{
  choice: LookChoice;
  look: Look;
  choose: (choice: LookChoice) => void;
}>({ choice: "auto", look: "day", choose: () => {} });

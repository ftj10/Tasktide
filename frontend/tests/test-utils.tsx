// INPUT: test UI trees and optional routes
// OUTPUT: rendered UI wrapped in app-level providers
// EFFECT: Recreates the planner's router, theme, and i18n context inside frontend tests
import type { ReactElement } from "react";
import { CssBaseline } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import "../src/i18n";

import { lookThemes } from "../src/app/theme";

export function renderWithProviders(ui: ReactElement, route = "/") {
  return render(
    <ThemeProvider theme={lookThemes.day}>
      <CssBaseline />
      <MemoryRouter initialEntries={[route]}>
        {ui}
      </MemoryRouter>
    </ThemeProvider>
  );
}

// INPUT: none
// OUTPUT: a promise that resolves after half a second
// EFFECT: Waits as a person reading a new delete question does, because it ignores clicks that quick
export function readQuestion() {
  return new Promise(resolve => setTimeout(resolve, 500));
}

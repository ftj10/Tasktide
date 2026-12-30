// INPUT: browser root element plus shared frontend providers
// OUTPUT: mounted React application
// EFFECT: Boots the planner shell with a modernized theme, router, and localization support
import React from "react";
import "./i18n";
import ReactDOM from "react-dom/client";
import App from "./App";
import "@fontsource-variable/figtree";
import { LookProvider } from "./components/LookProvider";
import { BrowserRouter } from "react-router-dom";
import { registerTaskTideServiceWorker } from "./app/serviceWorker";

registerTaskTideServiceWorker();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <LookProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </LookProvider>
  </React.StrictMode>
);

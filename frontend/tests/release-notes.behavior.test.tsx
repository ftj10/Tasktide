// INPUT: release metadata, localStorage state, and release-notes UI
// OUTPUT: behavior coverage for the update center
// EFFECT: Verifies the latest shipped release is shown once per user and remains available in history
import { readFileSync } from "node:fs";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, beforeEach, expect, it, vi } from "vitest";

import App from "../src/App";
import { ONBOARDING_STORAGE_KEY } from "../src/app/helpCenter";
import { setScreenWidth } from "./setup";
import i18n from "../src/i18n";
import { LATEST_RELEASE_ID, RELEASE_NOTES } from "../src/app/releaseNotes";
import { ReleaseNotesCenter } from "../src/components/ReleaseNotesCenter";
import { renderWithProviders } from "./test-utils";

describe("Release versions", () => {
  const releaseNotes = readFileSync("../RELEASENOTES.md", "utf8");
  const markdownVersions = Array.from(
    releaseNotes.matchAll(/^## Version (\d+\.\d+\.\d+)\b/gm),
    ([, version]) => `v${version}`,
  );

  it("uses the same current version in the app, docs, and packages", () => {
    const version = RELEASE_NOTES[0].version;
    const readme = readFileSync("../README.md", "utf8");

    expect(readme.match(/^Current version: `(v\d+\.\d+\.\d+)`/m)?.[1], "README.md").toBe(version);
    expect(markdownVersions[0], "RELEASENOTES.md").toBe(version);

    for (const directory of [".", "../backend"]) {
      const manifestPath = `${directory}/package.json`;
      const lockPath = `${directory}/package-lock.json`;
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      const lock = JSON.parse(readFileSync(lockPath, "utf8"));

      expect(`v${manifest.version}`, manifestPath).toBe(version);
      expect(`v${lock.version}`, lockPath).toBe(version);
      expect(`v${lock.packages?.[""]?.version}`, `${lockPath} root package`).toBe(version);
    }
  });

  it("shows the same changes in the latest English release and in the app", () => {
    const latest = releaseNotes.split(/^## Version /m)[1];
    const points = [...latest.matchAll(/^- (.+)$/gm)].map(([, point]) => point);
    expect(points).toEqual(RELEASE_NOTES[0].changes.en);
    expect(RELEASE_NOTES[0].changes.zh).toHaveLength(points.length);
  });

  it("lists each release once and in the same order in the app and Markdown", () => {
    const appVersions = RELEASE_NOTES.map(({ version }) => version);

    expect(appVersions, "app release history").toEqual([...new Set(appVersions)]);
    expect(markdownVersions, "Markdown release history").toEqual([...new Set(markdownVersions)]);
    expect(markdownVersions).toEqual(appVersions);
    expect(releaseNotes).not.toMatch(/^Title: Version/m);
  });
});

describe("ReleaseNotesCenter behavior", () => {
  beforeEach(async () => {
    localStorage.clear();
    await i18n.changeLanguage("en");
  });

  it("shows the latest update once per user and stores the seen release id", async () => {
    const user = userEvent.setup();

    renderWithProviders(<ReleaseNotesCenter username="tom" />);

    expect(screen.getByText("What's New")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close" }));

    await waitFor(() => {
      expect(localStorage.getItem("release-notes-seen:tom")).toBe(LATEST_RELEASE_ID);
    });
  });

  it("sorts the points of a release into the same sections in both languages", async () => {
    const sections = (language: "en" | "zh") => {
      const view = renderWithProviders(<ReleaseNotesCenter username="tom" />);
      const names = ["features", "improvements", "fixes"].map((key) => i18n.t(`release.sections.${key}`, { lng: language }));
      const text = screen.getByRole("dialog").textContent ?? "";
      const counts = names.map((name, index) => {
        const start = text.indexOf(name + "•");
        const end = names.slice(index + 1).map((next) => text.indexOf(next + "•")).find((at) => at > start) ?? text.length;
        return start < 0 ? 0 : text.slice(start, end).split("•").length - 1;
      });
      view.unmount();
      return counts;
    };

    const english = sections("en");
    await i18n.changeLanguage("zh");

    expect(english.reduce((sum, count) => sum + count)).toBe(RELEASE_NOTES[0].changes.en.length);
    expect(sections("zh")).toEqual(english);
  });

  it("shows the latest shipped version in the update dialog", () => {
    renderWithProviders(<ReleaseNotesCenter username="tom" />);

    expect(screen.getByText(RELEASE_NOTES[0].version)).toBeInTheDocument();
    expect(screen.getByText(RELEASE_NOTES[0].title.en)).toBeInTheDocument();
  });

  async function openHistory(user: ReturnType<typeof userEvent.setup>) {
    setScreenWidth(1280);
    localStorage.setItem(ONBOARDING_STORAGE_KEY, "done");
    const fetch = vi.spyOn(window, "fetch").mockImplementation(async url =>
      Response.json(String(url).endsWith("/session") ? { username: "tom", role: "USER" } : []));
    try {
      renderWithProviders(<App />, "/reminders");
      await user.click(await screen.findByRole("button", { name: "Updates" }));
    } finally {
      fetch.mockRestore();
    }
  }

  it("keeps the 1.18.3 and 1.18.4 coach-mark updates in history", async () => {
    const user = userEvent.setup();
    localStorage.setItem("release-notes-seen:tom", LATEST_RELEASE_ID);

    await openHistory(user);

    expect(screen.getByText("v1.18.3")).toBeInTheDocument();
    expect(screen.getByText("Help Center coach mark")).toBeInTheDocument();
    expect(screen.getByText("v1.18.4")).toBeInTheDocument();
    expect(screen.getByText("Install app coach mark")).toBeInTheDocument();
  });

  it("keeps onboarding and help walkthroughs in the 1.15 release series", async () => {
    const user = userEvent.setup();
    localStorage.setItem("release-notes-seen:tom", LATEST_RELEASE_ID);

    await openHistory(user);

    expect(screen.getByText("v1.15.0")).toBeInTheDocument();
    expect(screen.getByText("Onboarding and help walkthroughs")).toBeInTheDocument();
  });

  it("opens the history drawer from the side bar button", async () => {
    const user = userEvent.setup();
    localStorage.setItem("release-notes-seen:tom", LATEST_RELEASE_ID);

    await openHistory(user);
    expect(screen.getByText("Release History")).toBeInTheDocument();
  });
});

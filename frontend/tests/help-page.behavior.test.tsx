// INPUT: help page with mocked role-scoped question storage
// OUTPUT: behavior coverage for help-center interactions
// EFFECT: Verifies the help feature loads role-scoped questions and handles question submission outcomes
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useLocation } from "react-router-dom";
import { getOnboardingSteps } from "../src/app/helpCenter";
import i18n from "../src/i18n";
import { HelpPage } from "../src/pages/HelpPage";
import { readQuestion, renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

const storageMocks = vi.hoisted(() => ({
  loadHelpQuestions: vi.fn(),
  createHelpQuestion: vi.fn(),
  deleteHelpQuestion: vi.fn(),
  isAdminUser: vi.fn(),
}));
vi.mock("../src/app/storage", async () => {
  const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
  return {
    ...actual,
    loadHelpQuestions: storageMocks.loadHelpQuestions,
    createHelpQuestion: storageMocks.createHelpQuestion,
    deleteHelpQuestion: storageMocks.deleteHelpQuestion,
    isAdminUser: storageMocks.isAdminUser,
  };
});

describe("HelpPage behavior", () => {
  beforeEach(async () => {
    storageMocks.loadHelpQuestions.mockReset().mockResolvedValue([
      {
        id: "q1",
        username: "tom",
        question: "How do I move a task?",
        createdAt: "2026-04-20T12:00:00.000Z",
      },
    ]);
    storageMocks.createHelpQuestion.mockReset().mockResolvedValue({
      id: "q2",
      username: "tom",
      question: "Can I sort tasks by time?",
      createdAt: "2026-04-21T12:00:00.000Z",
    });
    storageMocks.deleteHelpQuestion.mockReset().mockResolvedValue(undefined);
    storageMocks.isAdminUser.mockReset().mockReturnValue(false);
    setScreenWidth(1024);
    await i18n.changeLanguage("en");
  });

  it("shows the signed-in user's questions and lets the user submit a new question", async () => {
    const user = userEvent.setup();

    renderWithProviders(<HelpPage />);

    expect(screen.queryByText("Notifications stopped after a key change?")).not.toBeInTheDocument();
    expect(await screen.findByText("My Questions")).toBeInTheDocument();
    expect(await screen.findByText("How do I move a task?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Your question"), "Can I sort tasks by time?");
    await user.click(screen.getByRole("button", { name: "Send Question" }));

    await waitFor(() => {
      expect(screen.getByText("Your question has been saved.")).toBeInTheDocument();
    });
    expect(screen.getByText("Can I sort tasks by time?")).toBeInTheDocument();
    expect(storageMocks.loadHelpQuestions).toHaveBeenCalledTimes(1);
  }, 15000);

  it.each([320, 1024])("shows the guide, every walkthrough and all questions at %i px", async width => {
    setScreenWidth(width);
    renderWithProviders(<HelpPage />);
    await screen.findByText("How do I move a task?");
    const help = i18n.getResourceBundle("en", "translation").help;
    for (const { title, text } of Object.values<{ title: string; text: string }>(help.guides).filter(item => item.title)) {
      const guideTitle = screen.getByText(title);
      expect(guideTitle.tagName).toBe("STRONG");
      expect(guideTitle).toHaveStyle({ display: "block" });
      expect(guideTitle.parentElement).toHaveTextContent(text.replace(/\s+/g, " "));
      expect(guideTitle.parentElement).toBeVisible();
    }
    for (const { title } of Object.values<{ title: string }>(help.walkthroughs)) {
      if (title) expect(screen.getByText(title).closest("button")).toBeVisible();
    }
    for (const { question } of Object.values<{ question: string }>(help.faq)) {
      if (question) expect(screen.getByText(question).closest("button")).toBeVisible();
    }
  });

  it("renders the Help sections in reading order", async () => {
    renderWithProviders(<HelpPage />);
    await screen.findByText("How do I move a task?");
    const sections = [
      screen.getByRole("searchbox"),
      ...["How To Use This Website", "Quick Walkthroughs", "Task Notifications", "Common Q&A",
        "Ask A Question", "My Questions"].map(title => screen.getByText(title)),
    ];
    for (const [index, section] of sections.slice(1).entries()) {
      expect(sections[index].compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("insets the white search field and aligns the no-results controls on phones", async () => {
    setScreenWidth(320);
    renderWithProviders(<HelpPage />);
    await screen.findByText("How do I move a task?");
    const search = screen.getByRole("searchbox");
    const input = search.parentElement!;
    const field = input.parentElement!;
    const group = field.parentElement!;
    const guideContent = screen.getByText("How To Use This Website").parentElement!.parentElement!;
    const inset = getComputedStyle(guideContent).paddingLeft;
    expect(inset).toBe("16px");
    expect(group).toHaveStyle({ paddingLeft: inset, paddingRight: inset });
    expect(getComputedStyle(input).backgroundColor).toBe("rgb(255, 255, 255)");
    fireEvent.change(search, { target: { value: "unlisted words" } });
    expect(screen.getByText("Nothing found").parentElement).toBe(group);
    const ask = screen.getByRole("button", { name: "Ask a question" });
    expect(ask.parentElement).toBe(group);
    expect(getComputedStyle(ask).paddingLeft).toBe("0px");
  });

  it("finds walkthroughs by their device headings", async () => {
    renderWithProviders(<HelpPage />);
    await screen.findByText("How do I move a task?");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Android" } });
    expect(within(screen.getByText("Quick Walkthroughs").parentElement!.parentElement!)
      .getAllByRole("button")).toEqual([
      screen.getByRole("button", { name: /Turn notifications on/ }),
      screen.getByRole("button", { name: /Install TaskTide/ }),
    ]);
  });

  it.each(["'", "’", "‘"])("matches straight and curly apostrophes for a query typed with %s", async apostrophe => {
    const key = "help.faq.aiLine.question";
    const original = i18n.t(key);
    const question = "Why can't I tick what’s in the AI‘s answer?";
    i18n.addResource("en", "translation", key, question);
    try {
      renderWithProviders(<HelpPage />);
      await screen.findByText("How do I move a task?");
      fireEvent.change(screen.getByRole("searchbox"), {
        target: { value: ["can't", "what's", "AI's"].join(" ").replaceAll("'", apostrophe) },
      });
      expect(screen.getByRole("button", { name: question })).toBeVisible();
    } finally {
      i18n.addResource("en", "translation", key, original);
    }
  });

  it.each([
    ["iPad", 1024, "add-in-week", ["On a computer", "On a phone"]],
    ["Macintosh", 599, "add-in-week", ["On a phone", "On a computer"]],
    ["Android", 600, "add-in-week", ["On a computer", "On a phone"]],
    ["iPad", 1024, "install-app", ["iPhone or iPad", "Android", "On a computer"]],
    ["Android", 1024, "turn-on-notifications", ["Android", "iPhone or iPad", "On a computer"]],
  ] as const)("orders device sections for %s at %i px in %s", async (userAgent, width, topic, headings) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
    try {
      setScreenWidth(width);
      renderWithProviders(<HelpPage />, "/help?topic=" + topic);
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getAllByRole("heading", { level: 3 }).map(heading => heading.textContent)).toEqual(headings);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it.each(["en", "zh"])("filters retention questions and walkthroughs in %s without closing a match", async language => {
    await i18n.changeLanguage(language);
    renderWithProviders(<HelpPage />);
    const help = i18n.getResourceBundle(language, "translation").help;
    const search = screen.getByRole("searchbox", { name: help.search.field });
    const question = screen.getByRole("button", { name: help.faq.autoDelete.question });
    expect(question).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(question);
    fireEvent.change(search, { target: { value: language === "en" ? " DeLeTe " : "删除" } });
    expect(screen.getByText(help.walkthroughs["restore-deleted"].title)).toBeVisible();
    expect(screen.queryByText(help.guides.title)).toBeNull();
    expect(screen.queryByText(help.taskNotifications.title)).toBeNull();
    expect(screen.queryByText(help.faq.whereDay.question)).toBeNull();
    expect(question).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(help.faq.autoDelete.answer)).toBeVisible();
    fireEvent.click(question);
    expect(question).toHaveAttribute("aria-expanded", "false");
    fireEvent.change(search, { target: { value: language === "en" ? "   30   dELETE  " : "30   删除" } });
    expect(screen.getByText(help.faq.autoDelete.question)).toBeVisible();
    expect(screen.queryByText(help.walkthroughs.title)).toBeNull();
    fireEvent.change(search, { target: { value: "   " } });
    for (const title of [help.guides.title, help.taskNotifications.title, help.walkthroughs.title]) expect(screen.getByText(title)).toBeVisible();
  });

  it("treats unspaced Chinese as one word and searches only the displayed language", async () => {
    await i18n.changeLanguage("zh");
    renderWithProviders(<HelpPage />);
    const search = screen.getByRole("searchbox");
    for (const value of ["deleted", "删除的任务", "删除任务"]) {
      fireEvent.change(search, { target: { value } });
      expect(!!screen.queryByText("恢复删除的任务")).toBe(value === "删除的任务");
    }
  });

  it.each(["", "My draft"])("offers to ask after no matches and respects draft '%s'", async draft => {
    renderWithProviders(<HelpPage />);
    const search = screen.getByRole("searchbox");
    const field = screen.getByLabelText("Your question");
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    field.scrollIntoView = vi.fn(() => {
      expect(screen.getByText("Task Notifications")).toBeVisible();
    });
    fireEvent.change(field, { target: { value: draft } });
    fireEvent.change(search, { target: { value: "unlisted words" } });
    expect(status).toHaveTextContent("Nothing found");
    expect(screen.queryByText("Common Q&A")).toBeNull();
    expect(screen.queryByText("Quick Walkthroughs")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ask a question" }));
    expect(search).toHaveValue("");
    expect(field).toHaveValue(draft || "unlisted words");
    expect(field.scrollIntoView).toHaveBeenCalled();
    expect(field).toHaveFocus();
    expect(screen.getByText("Task Notifications")).toBeVisible();
  });

  it("keeps a linked topic open while filtering and removes only topic on Close", async () => {
    function Address() {
      return <span>{useLocation().search}</span>;
    }
    renderWithProviders(<><HelpPage /><Address /></>, "/help?keep=yes&topic=add-in-week");
    const search = screen.getByLabelText("Search Help");
    fireEvent.change(search, { target: { value: "missing words" } });
    expect(screen.getByRole("dialog", { name: "Add a task in Week" })).toBeVisible();
    expect(screen.getByText(/Click an empty space/)).toBeVisible();
    expect(screen.getByText(/Press and hold/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByText("?keep=yes")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(search).toHaveValue("missing words");
  });

  it.each([["en", "zh"], ["zh", "en"]])("opens the %s Move a task video and switches to %s in the same topic", async (first, next) => {
    await i18n.changeLanguage(first);
    renderWithProviders(<HelpPage />, "/help?topic=move-item");
    expect(screen.getByRole("dialog").querySelector("video"))
      .toHaveAttribute("src", `/help-walkthroughs/move-item-${first}.mp4#t=0.001`);
    await act(async () => { await i18n.changeLanguage(next); });
    expect(screen.getByRole("dialog").querySelector("video"))
      .toHaveAttribute("src", `/help-walkthroughs/move-item-${next}.mp4#t=0.001`);
  });

  it.each(["quick-add-week-browser", "unknown"])("ignores topic %s and matches across device instructions", async topic => {
    renderWithProviders(<HelpPage />, "/help?topic=" + topic);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "empty  HOLD week" } });
    expect(screen.queryByText("Common Q&A")).toBeNull();
    expect(screen.queryByText("Install TaskTide")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Add a task in Week/ }));
    expect(screen.getByRole("dialog", { name: "Add a task in Week" })).toBeVisible();
  });

  it.each(["en", "zh"])("shows note markers and editing instructions in %s", async language => {
    await i18n.changeLanguage(language);
    renderWithProviders(<HelpPage />);
    fireEvent.click(screen.getByText(i18n.t("help.walkthroughs.style-note.title")));
    const dialog = screen.getByRole("dialog");
    for (const example of ["**", "~~", ":red[", "orange", "green", "blue", "purple", "gray", "- [ ]",
      language === "en" ? "double-click" : "双击", language === "en" ? "On a phone" : "在手机上"]) {
      expect(dialog).toHaveTextContent(example);
    }
  });

  it.each([["en", "Open notification settings"], ["zh", "打开通知设置"]])("links the tour to Settings in %s", async (language, name) => {
    await i18n.changeLanguage(language);
    renderWithProviders(<HelpPage />);
    const link = await screen.findByRole("link", { name });
    expect(link).toHaveAttribute("href", "/settings/notifications");
    expect(link).toHaveAttribute("data-onboarding", "notification-toggle-button");
    const last = getOnboardingSteps(i18n.t).at(-1)!;
    expect(document.querySelector(last.targets[0])).toBe(link);
  });

  it("keeps the draft when posting a question fails", async () => {
    const user = userEvent.setup();
    storageMocks.createHelpQuestion.mockRejectedValueOnce(new Error("save failed"));

    renderWithProviders(<HelpPage />);

    await screen.findByText("How do I move a task?");
    await user.type(screen.getByLabelText("Your question"), "This should stay in the box");
    await user.click(screen.getByRole("button", { name: "Send Question" }));

    await waitFor(() => {
      expect(screen.getByText("We couldn't post your question. Your draft is still here.")).toBeInTheDocument();
    });
    expect(screen.getByLabelText("Your question")).toHaveValue("This should stay in the box");
  });

  it("shows the admin-wide question board when the signed-in user is an admin", async () => {
    storageMocks.isAdminUser.mockReturnValue(true);

    renderWithProviders(<HelpPage />);

    expect(await screen.findByText("All User Questions")).toBeInTheDocument();
    expect(screen.getByText("Admin view: you can review questions from every signed-in user.")).toBeInTheDocument();
    expect(screen.getByText("How do I move a task?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("lets admins delete a help question", async () => {
    storageMocks.isAdminUser.mockReturnValue(true);
    const user = userEvent.setup();

    renderWithProviders(<HelpPage />);

    expect(await screen.findByText("How do I move a task?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));

    const confirmDialog = screen.getByRole("dialog", { name: "Confirm" });
    await readQuestion();
    await user.click(within(confirmDialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(storageMocks.deleteHelpQuestion).toHaveBeenCalledWith("q1");
      expect(screen.getByText("The question has been deleted.")).toBeInTheDocument();
    });
    expect(screen.queryByText("How do I move a task?")).not.toBeInTheDocument();
  });
});

it.each([
  ["en", 1024], ["en", 390], ["zh", 1024], ["zh", 390],
] as const)("explains Plan and names no removed page or button in %s at %i px", async (language, width) => {
  await i18n.changeLanguage(language);
  setScreenWidth(width);
  try {
    renderWithProviders(<HelpPage />);
    for (const key of ["whereDay", "whyMove", "oldTasks", "twoDevices"]) {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("help.faq." + key + ".question") }));
      expect(screen.getByText(i18n.t("help.faq." + key + ".answer"))).toBeVisible();
    }
    for (const id of ["tick-undo", "move-item", "choose-routines"]) expect(screen.getByText(i18n.t("help.walkthroughs." + id + ".title"))).toBeVisible();
    const texts = JSON.stringify(i18n.getResourceBundle(language, "translation").help);
    expect(texts).not.toMatch(/mark all done|main task view|主任务视图|Import Syllabus \(AI\)/i);
    expect(texts).not.toMatch(/\b([Oo]pen|[Ff]rom|[Oo]n|[Ii]n) Today\b|(在|打开|从|今日) ?(Today|Week|Month|页面|视图)/);
    expect(document.body.textContent).not.toMatch(/help\.[a-z]+\./);
  } finally {
    setScreenWidth(1024);
    await i18n.changeLanguage("en");
  }
});

it.each(["en", "zh"] as const)("shows the walkthrough and question titles with fallback in %s", async language => {
  await i18n.changeLanguage(language);
  try {
    renderWithProviders(<HelpPage />);
    await screen.findByText("How do I move a task?");
    const help = i18n.getResourceBundle("en", "translation").help;
    const t = i18n.getFixedT(language);
    for (const [id, item] of Object.entries(help.walkthroughs)) {
      if (!(item as { title?: string }).title) continue;
      const title = t("help.walkthroughs." + id + ".title");
      expect(title).not.toMatch(/\.gif$/);
      expect(screen.getByText(title)).toBeVisible();
    }
    for (const [id, item] of Object.entries(help.faq)) {
      if (!(item as { question?: string }).question) continue;
      expect(screen.getByRole("button", { name: t("help.faq." + id + ".question") })).toBeVisible();
    }
  } finally {
    await i18n.changeLanguage("en");
  }
});

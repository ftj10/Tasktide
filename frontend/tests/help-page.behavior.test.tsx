// INPUT: help page with mocked role-scoped question storage
// OUTPUT: behavior coverage for help-center interactions
// EFFECT: Verifies the help feature loads role-scoped questions and handles question submission outcomes
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

    expect(screen.getByRole("button", { name: /Add a task from Day on desktop/i })).toBeInTheDocument();
    expect(screen.getByText(/Plan is the home page\. Type a task in the box at the top and press Enter\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add a task in Week on mobile/i })).not.toBeInTheDocument();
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

  it.each([
    ["en", "What are overdue tasks and where do they appear?", "Does TaskTide automatically delete old tasks?", "A completed task is removed 30 days after you finished it. If you delete a task, you can choose Undo"],
    ["zh", "逾期任务是什么？它们显示在哪里？", "TaskTide 会自动删除旧任务吗？", "已完成的任务会在完成 30 天后移除。删除任务后，五秒内可以点提示中的「撤销」"],
  ])("opens the task retention FAQ in %s", async (language, overdue, retention, answer) => {
    await i18n.changeLanguage(language);
    renderWithProviders(<HelpPage />);

    expect(screen.getByRole("button", { name: overdue })).toBeVisible();
    const question = screen.getByRole("button", { name: retention });
    expect(question).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(question);
    expect(question).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(text => text.startsWith(answer))).toBeVisible();
  });

  it.each([
    ["en", "What text styles can I use in notes and titles?", "a style must start and end on the same line"],
    ["zh", "备注和标题支持哪些文字样式？", "每种样式必须在同一行开始并结束"],
  ])("opens the full note style reference in %s", async (language, question, rule) => {
    await i18n.changeLanguage(language);
    renderWithProviders(<HelpPage />);
    const related = language === "en"
      ? ["How do I make text bold or colored?", "Why can't I double-click to edit on my phone?", "Where did my checklist item go?"]
      : ["怎样让文字加粗或变色？", "为什么手机上不能双击编辑备注？", "我勾选的清单项去哪了？"];
    for (const name of related) expect(screen.getByRole("button", { name })).toBeVisible();
    expect(screen.getByText(language === "en" ? /double-click a Day or Reminders card/ : /双击日视图或提醒卡片编辑备注/)).toBeVisible();
    const button = screen.getByRole("button", { name: question });
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const answer = screen.getByText(text => text.includes(rule));
    for (const example of ["**", "~~", ":red[", "orange", "green", "blue", "purple", "gray",
      "](https://", "- [ ]", "Ctrl+B", "Cmd+I"]) expect(answer).toHaveTextContent(example);
  });

  it("opens a walkthrough modal when a help question is selected", async () => {
    const user = userEvent.setup();

    renderWithProviders(<HelpPage />);

    await user.click(screen.getByRole("button", { name: /Quick-add a task in Week on desktop/i }));

    expect(await screen.findByRole("dialog", { name: "Quick-add a task in Week on desktop" })).toBeInTheDocument();
    expect(screen.queryByText("how to quickly add task in weekpage browser.gif")).not.toBeInTheDocument();
    expect(screen.getByText(/Click an empty space under the day you want/i)).toBeInTheDocument();
    fireEvent.error(screen.getByRole("img", { name: "Quick-add a task in Week on desktop" }));
    expect(screen.getByText("GIF placeholder")).toBeInTheDocument();
    expect(screen.getByText("/help-walkthroughs/how to quickly add task in weekpage browser.gif")).toBeInTheDocument();
  });

  it("shows the updated mobile notification and install guidance in the FAQ", async () => {
    renderWithProviders(<HelpPage />);

    expect(await screen.findByText("How do I get Task Notifications on phone and computer?")).toBeInTheDocument();
    expect(screen.getByText("Can I use TaskTide offline?")).toBeInTheDocument();
    expect(screen.getByText("Why do I see an offline page message?")).toBeInTheDocument();
    expect(screen.getByText(/Offline you can see, add, edit and finish tasks and reminders, and delete tasks/i)).toBeInTheDocument();
    expect(screen.getByText(/shows a message instead of a blank screen/i)).toBeInTheDocument();
    expect(screen.getByText(/1\. Open Settings and find Notifications\./i)).toBeInTheDocument();
    expect(screen.getByText("Whose notifications does a shared device get?")).toBeInTheDocument();
    expect(screen.getByText(/Settings > Notifications > TaskTide/i)).toBeInTheDocument();
    expect(screen.getByText(/Settings > Apps > TaskTide or your browser > Notifications/i)).toBeInTheDocument();
    expect(screen.queryByText(/How do I install the mobile web app\?/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Do installed mobile web apps work the same on every browser\?/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/How does the layout change on mobile devices\?/i)).not.toBeInTheDocument();
  });

  it.each([["en", "Open notification settings"], ["zh", "打开通知设置"]])("links the tour to Settings in %s", async (language, name) => {
    await i18n.changeLanguage(language);
    renderWithProviders(<HelpPage />);
    const link = await screen.findByRole("link", { name });
    expect(link).toHaveAttribute("href", "/settings#notifications");
    expect(link).toHaveAttribute("data-onboarding", "notification-toggle-button");
  });

  it("shows mobile-only help items on mobile and hides desktop-only ones", async () => {
    setScreenWidth(390);

    renderWithProviders(<HelpPage />);

    expect(await screen.findByRole("button", { name: /Add a task in Week on mobile/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add a task from Day on desktop/i })).not.toBeInTheDocument();
    expect(screen.getByText(/How does the layout change on mobile devices\?/i)).toBeInTheDocument();
    expect(screen.queryByText(/Do browser reminder notifications keep growing in storage\?/i)).not.toBeInTheDocument();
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
    for (const key of ["whereDay", "whyMove", "oldTasks", "reminderDevices"]) {
      fireEvent.click(screen.getByRole("button", { name: i18n.t("help.faq." + key + ".question") }));
      expect(screen.getByText(i18n.t("help.faq." + key + ".answer"))).toBeVisible();
    }
    for (const id of ["quick-capture", "tick-undo", "move-item", "choose-routines"]) expect(screen.getByText(i18n.t("help.walkthroughs." + id + ".title"))).toBeVisible();
    const texts = JSON.stringify(i18n.getResourceBundle(language, "translation").help);
    expect(texts).not.toMatch(/mark all done|main task view|主任务视图|Import Syllabus \(AI\)/i);
    expect(texts).not.toMatch(/\b([Oo]pen|[Ff]rom|[Oo]n|[Ii]n) Today\b|(在|打开|从|今日) ?(Today|Week|Month|页面|视图)/);
    expect(document.body.textContent).not.toMatch(/help\.[a-z]+\./);
  } finally {
    setScreenWidth(1024);
    await i18n.changeLanguage("en");
  }
});

it.each(["en", "zh"] as const)("names every walkthrough, explains training and keeps one language in %s", async language => {
  await i18n.changeLanguage(language);
  try {
    renderWithProviders(<HelpPage />);
    const help = i18n.getResourceBundle(language, "translation").help;
    const titles = Object.values(help.walkthroughs).flatMap(item => (item as { title?: string }).title ?? []);
    expect(titles.length).toBeGreaterThan(20);
    for (const title of titles) expect(title).not.toMatch(/\.gif$/);
    for (const key of ["q47", "q48", "q49"]) expect(screen.getByRole("button", { name: help.faq[key].question })).toBeInTheDocument();
    if (language === "zh") expect(JSON.stringify(help)).not.toMatch(/Task Notifications|task alerts|check-ins|IPhone/);
  } finally {
    await i18n.changeLanguage("en");
  }
});

// INPUT: translation function for help and onboarding copy
// OUTPUT: shared onboarding and help-center content definitions
// EFFECT: Keeps activation messaging and walkthrough content aligned across the app shell and Help Center
import type { TFunction } from "i18next";

export const ONBOARDING_STORAGE_KEY = "tasktide:onboarding:v1.18.4";

export type OnboardingTooltipStep = {
  id: string;
  targets: string[];
  title: string;
  text: string;
  forceAction?: boolean;
  expectedAction?: string;
};

export type HelpWalkthroughStep = {
  mediaSrc: string;
  mediaAlt: string;
  title: string;
  text: string;
};

export type HelpAudience = "all" | "desktop" | "mobile";

export type HelpCenterItem = {
  id: string;
  audience: HelpAudience;
  question: string;
  steps: HelpWalkthroughStep[];
};

export function getOnboardingSteps(t: TFunction): OnboardingTooltipStep[] {
  return [
    {
      id: "add-task",
      targets: ["#plan-capture"],
      title: t("onboarding.steps.addTask.title"),
      text: t("onboarding.steps.addTask.text"),
    },
    {
      id: "task-list",
      targets: ["#heading-next"],
      title: t("onboarding.steps.taskList.title"),
      text: t("onboarding.steps.taskList.text"),
    },
    {
      id: "language-switch",
      targets: ["[data-onboarding='language-switch-button']", "#language-switch-settings", "#nav-settings-desktop", "#nav-settings-mobile"],
      title: t("onboarding.steps.languageSwitch.title"),
      text: t("onboarding.steps.languageSwitch.text"),
    },
    {
      id: "download-app",
      targets: ["[data-onboarding='download-app-button']", "#install-web-app-settings", "#nav-settings-desktop", "#nav-settings-mobile"],
      title: t("onboarding.steps.downloadApp.title"),
      text: t("onboarding.steps.downloadApp.text"),
    },
    {
      id: "open-calendar",
      targets: ["#nav-calendar-desktop", "#nav-calendar-mobile"],
      title: t("onboarding.steps.openCalendar.title"),
      text: t("onboarding.steps.openCalendar.text"),
      forceAction: true,
      expectedAction: "open-calendar",
    },
    {
      id: "open-help",
      targets: ["[data-onboarding='help-center-button']", "#nav-help-desktop", "#nav-help-mobile"],
      title: t("onboarding.steps.openHelp.title"),
      text: t("onboarding.steps.openHelp.text"),
      forceAction: true,
      expectedAction: "open-help-center",
    },
    {
      id: "notification-toggle",
      targets: ["[data-onboarding='notification-toggle-button']"],
      title: t("onboarding.steps.notificationToggle.title"),
      text: t("onboarding.steps.notificationToggle.text"),
    },
  ];
}

export function getHelpCenterData(t: TFunction): HelpCenterItem[] {
  const isChinese = t("help.walkthroughs.switchAccounts.question") === "切换账号";

  return [
    ...["quick-capture", "add-with-ai", "tick-undo", "restore-deleted", "move-item", "notify-me", "daily-messages", "travel-time", "add-step", "group-import", "choose-routines"].map(id => ({
      id, audience: "all" as const, question: t("help.walkthroughs." + id + ".title"),
      steps: [{
        mediaSrc: "/help-walkthroughs/" + id + ".gif",
        mediaAlt: t("help.walkthroughs." + id + ".title"),
        title: t("help.walkthroughs." + id + ".title"),
        text: t("help.walkthroughs." + id + ".text"),
      }],
    })),
    {
      id: "add-task-browser",
      audience: "desktop",
      question: t("help.walkthroughs.addTaskBrowser.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/how to add task in todaypage in browser.gif",
          mediaAlt: t("help.walkthroughs.addTaskBrowser.title"),
          title: t("help.walkthroughs.addTaskBrowser.title"),
          text: t("help.walkthroughs.addTaskBrowser.text"),
        },
      ],
    },
    {
      id: "quick-add-week-browser",
      audience: "desktop",
      question: t("help.walkthroughs.quickAddWeekBrowser.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/how to quickly add task in weekpage browser.gif",
          mediaAlt: t("help.walkthroughs.quickAddWeekBrowser.title"),
          title: t("help.walkthroughs.quickAddWeekBrowser.title"),
          text: t("help.walkthroughs.quickAddWeekBrowser.text"),
        },
      ],
    },
    {
      id: "style-note",
      audience: "all",
      question: t("help.walkthroughs.styleNote.question"),
      steps: [{
        mediaSrc: "/help-walkthroughs/how to style a note.gif",
        mediaAlt: t("help.walkthroughs.styleNote.title"),
        title: t("help.walkthroughs.styleNote.title"),
        text: t("help.walkthroughs.styleNote.text"),
      }],
    },
    {
      id: "edit-note-in-place",
      audience: "desktop",
      question: t("help.walkthroughs.editNoteInPlace.question"),
      steps: [{
        mediaSrc: "/help-walkthroughs/how to edit a note in place.gif",
        mediaAlt: t("help.walkthroughs.editNoteInPlace.title"),
        title: t("help.walkthroughs.editNoteInPlace.title"),
        text: t("help.walkthroughs.editNoteInPlace.text"),
      }],
    },
    {
      id: "copy-reminder",
      audience: "desktop",
      question: t("help.walkthroughs.copyReminder.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/how to copy a reminder title and note.gif",
          mediaAlt: t("help.walkthroughs.copyReminder.title"),
          title: t("help.walkthroughs.copyReminder.title"),
          text: t("help.walkthroughs.copyReminder.text"),
        },
      ],
    },
    {
      id: "mobile-bottom-navigation",
      audience: "mobile",
      question: t("help.walkthroughs.mobileBottomNavigation.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/how to use mobile bottom navigation.gif",
          mediaAlt: t("help.walkthroughs.mobileBottomNavigation.title"),
          title: t("help.walkthroughs.mobileBottomNavigation.title"),
          text: t("help.walkthroughs.mobileBottomNavigation.text"),
        },
      ],
    },
    {
      id: "add-task-week-mobile",
      audience: "mobile",
      question: t("help.walkthroughs.addTaskWeekMobile.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/how to add task in weekpage in mobile.gif",
          mediaAlt: t("help.walkthroughs.addTaskWeekMobile.title"),
          title: t("help.walkthroughs.addTaskWeekMobile.title"),
          text: t("help.walkthroughs.addTaskWeekMobile.text"),
        },
      ],
    },
    {
      id: "task-map",
      audience: "all",
      question: t("help.walkthroughs.taskMap.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/how to enable map function for each task(both mobile and desktop browser).gif",
          mediaAlt: t("help.walkthroughs.taskMap.title"),
          title: t("help.walkthroughs.taskMap.title"),
          text: t("help.walkthroughs.taskMap.text"),
        },
      ],
    },
    {
      id: "open-web-app-pc",
      audience: "desktop",
      question: t("help.walkthroughs.openWebAppPc.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/how to open a web app in pc.gif",
          mediaAlt: t("help.walkthroughs.openWebAppPc.title"),
          title: t("help.walkthroughs.openWebAppPc.title"),
          text: t("help.walkthroughs.openWebAppPc.text"),
        },
      ],
    },
    {
      id: "reset-notifications-pc",
      audience: "desktop",
      question: t("help.walkthroughs.resetNotificationsPc.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/how to reset:enable notification in pc.gif",
          mediaAlt: t("help.walkthroughs.resetNotificationsPc.title"),
          title: t("help.walkthroughs.resetNotificationsPc.title"),
          text: t("help.walkthroughs.resetNotificationsPc.text"),
        },
      ],
    },
    {
      id: "export-ics",
      audience: "all",
      question: t("help.walkthroughs.exportIcs.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/how to export tasks as ics calendar file.gif",
          mediaAlt: t("help.walkthroughs.exportIcs.title"),
          title: t("help.walkthroughs.exportIcs.title"),
          text: t("help.walkthroughs.exportIcs.text"),
        },
      ],
    },
    {
      id: "add-your-email",
      audience: "all",
      question: t("help.walkthroughs.addYourEmail.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/add your email.gif",
          mediaAlt: t("help.walkthroughs.addYourEmail.title"),
          title: t("help.walkthroughs.addYourEmail.title"),
          text: t("help.walkthroughs.addYourEmail.text"),
        },
      ],
    },
    {
      id: "switch-accounts",
      audience: "all",
      question: t("help.walkthroughs.switchAccounts.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/switch accounts.gif",
          mediaAlt: t("help.walkthroughs.switchAccounts.title"),
          title: t("help.walkthroughs.switchAccounts.title"),
          text: t("help.walkthroughs.switchAccounts.text"),
        },
        {
          mediaSrc: "/help-walkthroughs/switch accounts.gif",
          mediaAlt: t("help.walkthroughs.switchAccounts.title"),
          title: isChinese ? "自动账号连接" : "Automatic account linking",
          text: isChinese
            ? "功能说明：\n添加账号后，两个账号会自动互相保存。如果新账号已经保存了其他账号，这些连接也会自动加入。\n\n使用方法：\n1. 在「设置」中打开「切换账号」。\n2. 添加另一个账号并保持当前登录。\n3. 重新打开「切换账号」即可看到自动同步的账号。\n4. 点击任意已保存账号即可切换。"
            : "What it does:\nAfter you add an account, both accounts automatically save each other. If the new account already has other saved accounts, those connections are added too.\n\nHow to use:\n1. Open Switch Account in Settings.\n2. Add another account and stay signed in.\n3. Reopen Switch Account to see the synced accounts.\n4. Click any saved account to switch.",
        },
      ],
    },
    {
      id: "change-password",
      audience: "all",
      question: t("help.walkthroughs.changePassword.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/change password.gif",
          mediaAlt: t("help.walkthroughs.changePassword.title"),
          title: t("help.walkthroughs.changePassword.title"),
          text: t("help.walkthroughs.changePassword.text"),
        },
      ],
    },
    {
      id: "ai-key",
      audience: "all",
      question: t("help.walkthroughs.aiKey.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/ai key.gif",
          mediaAlt: t("help.walkthroughs.aiKey.title"),
          title: t("help.walkthroughs.aiKey.title"),
          text: t("help.walkthroughs.aiKey.text"),
        },
      ],
    },
    {
      id: "settings-import-export",
      audience: "all",
      question: t("help.walkthroughs.settingsImportExport.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/settings import export.gif",
          mediaAlt: t("help.walkthroughs.settingsImportExport.title"),
          title: t("help.walkthroughs.settingsImportExport.title"),
          text: t("help.walkthroughs.settingsImportExport.text"),
        },
      ],
    },
    {
      id: "forgot-password-flow",
      audience: "all",
      question: t("help.walkthroughs.forgotPasswordFlow.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/forgot password flow.gif",
          mediaAlt: t("help.walkthroughs.forgotPasswordFlow.title"),
          title: t("help.walkthroughs.forgotPasswordFlow.title"),
          text: t("help.walkthroughs.forgotPasswordFlow.text"),
        },
      ],
    },
    {
      id: "syllabus-auto-clarify",
      audience: "all",
      question: t("help.walkthroughs.syllabusAutoClarify.question"),
      steps: [
        {
          mediaSrc: "/help-walkthroughs/how to import syllabus with clarifications.gif",
          mediaAlt: t("help.walkthroughs.syllabusAutoClarify.title"),
          title: t("help.walkthroughs.syllabusAutoClarify.title"),
          text: t("help.walkthroughs.syllabusAutoClarify.text"),
        },
      ],
    },
  ];
}

// INPUT: translation resources and browser language detection
// OUTPUT: initialized i18n instance
// EFFECT: Supplies bilingual copy across the planner shell, dialogs, release notes, and help flows
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";

const resources = {
  en: {
    translation: {
      restore: {
        recent: "Recently deleted", admin: "Restore for a user", username: "Username", search: "Show deleted tasks",
        signIn: "Please sign in again.", failed: "Something went wrong. Please try again.", loading: "Loading...",
        deleted: "Deleted {{time}}", group: "All {{count}} tasks",
        connection: "This needs a connection.", retry: "Try again", less: "Less than a minute left",
        minutes_one: "{{count}} minute left", minutes_other: "{{count}} minutes left",
        restored_one: "Restored {{count}} task.", restored_other: "Restored {{count}} tasks.",
        expired_one: "{{count}} was deleted more than an hour ago.", expired_other: "{{count}} were deleted more than an hour ago.",
        late: "This was deleted more than an hour ago.", already: "This was already restored.",
        single: "Restore", named: "Restore {{title}}", show: "Show all {{count}}", all: "Restore all {{count}}",
        chosen_one: "Restore {{count}} task", chosen_other: "Restore {{count}} tasks",
        groupAction: "{{action}} ({{title}})", empty: "Nothing was deleted in the last hour.",
        older_one: "{{count}} older task.", older_other: "{{count}} older tasks.",
        adminHint_one: "Restore it under Restore for a user.", adminHint_other: "Restore them under Restore for a user.",
        userHint_one: "Ask the admin to bring it back within 30 days.", userHint_other: "Ask the admin to bring them back within 30 days.",
        ask: "Ask the admin", question: "Please bring back tasks I deleted. Their names, and when I deleted them: ",
        partial: "The rest were not restored.", forbidden: "You are no longer an admin.", unknown: "No such user.",
        emptyAdmin: "No deleted tasks in the last 30 days.", limit: "Only the newest 1000 are shown.",
      },
      app: {
        signedOut: "You have been signed out. Your changes are kept on this device.",
        signInAgain: "Sign in again",
        loading: "Loading your data...",
        taskChangesRefused: "Some task changes could not be saved.",
        offlinePageUnavailable: "This page isn't available offline. Go back online to load it."
      },
      common: {
        confirm: "Confirm",
        cancel: "Cancel",
        close: "Close",
        delete: "Delete",
        done: "Done",
        next: "Next",
        undo: "Undo",
        save: "Save",
        add: "Add",
        edit: "Edit",
        moveToToday: "Move to Today",
        moveOccurrenceToToday: "Move occurrence to Today",
        repeat: "Repeat",
        beginDate: "Begin date",
        endDate: "End date",
        date: "Date",
        weekday: "Weekday",
        emergency: "Emergency",
        startTimeOptional: "Start Time (Optional)",
        endTimeOptional: "End Time (Optional)",
        descriptionOptional: "Description (Optional)",
        locationOptional: "Location (Optional)",
        mapProvider: "Map Provider"
      },
      importParent: {
        question_one: "Put this item under a bigger one?",
        question_other: "Put these {{count}} items under one bigger item?",
        none: "No", existing: "An existing one", new: "A new one",
        parent: "Bigger item", title: "Name of the new item", hint: "For example: CPSC 340 assignments",
        repeats: "Repeating items, such as lectures, are not included.", import: "Import",
        accountChanged: "The account changed, so nothing was imported.",
      },
      plan: {
        due: "due {{date}}",
        dueToday: "due today",
        moveRefused: "This is due on {{date}}. Change the deadline first.",
        noPlannedDay: "No planned day",
        deadline: "Deadline (optional)",
        clearDeadline: "Clear deadline",
        afterDeadline: "The plan is after the deadline.",
        badDeadline: "Enter a valid date with a four-digit year.",
        deadlinePlacement: "The deadline decides where this appears on Plan.",
        keptNames: "Not changed, because the new date is after the deadline: {{names}}.",
        keptCount: "{{count}} tasks were not changed, because their new dates are after their deadlines.",
        supports: "Supports {{title}}",
        parent: "Supports (optional)", noParent: "None",
        parentHint: "Choose a bigger item from On the Horizon or Long-Term Direction that this helps with.",
        parentGone: "This item can't be chosen any more. Please choose again.",
        nextStep: "Next: {{title}}", noNextStep: "No next step yet", stepOverdue: "overdue", stepToday: "today",
        steps: "Steps ({{count}})", addStep: "Add a step to {{title}}", addStepHint: "Add a step",
        under: "{{section}} · under {{title}}",
        stepRefused: "\"{{title}}\" can't take new steps any more. Your text is still here.",
        stepAlone: "\"{{title}}\" can't take new steps any more. You can add this on its own:",
        title: "Plan",
        capture: "Quick capture", captureHint: "Add a task", skippedToday: "Skipped for today.", dates: "Schedule item", tomorrow: "Tomorrow", nextWeek: "Next week", pick: "Pick a date",
        sectionAdd: "Add to {{section}}", added: "Added to {{section}}.", moveTo: "Move to", move: "Move",
        moved: "Moved to {{destination}}.", skip: "Skip this one", skipped: "Skipped this occurrence.",
        clear: "Clear all", confirmClear_one: "Delete {{count}} old unfinished item?", confirmClear_other: "Delete {{count}} old unfinished items?",
        cleared_one: "Deleted {{count}} item.", cleared_other: "Deleted {{count}} items.",
        next: "Up Next",
        horizon: "On the Horizon",
        direction: "Long-Term Direction",
        today: "Today",
        scheduled: "{{count}} scheduled today", scheduledNext: "next {{time}} {{title}}",
        overdue: "Overdue",
        anytime: "Anytime",
        later: "Later this week",
        old: "Old unfinished",
        done: "Done today",
        achieve: "Mark as achieved",
        noDate: "No date",
        placement: "Where it shows on Plan",
        empty: "Nothing coming up.",
        details: "Details for {{title}}",
      },
      nav: {
        calendar: "Calendar",
        calendarViews: "Calendar views",
        dayShort: "Day",
        weekShort: "Week",
        monthShort: "Month",
        reminders: "Reminders",
        today: "Today",
        week: "Week",
        month: "Month",
        stats: "Stats",
        help: "Help",
        settings: "Settings",
        mobileNavigation: "Mobile navigation",
        logout: "Logout",
        switchLanguage: "Switch language",
        installApp: "Install app",
        greeting: "Hi, {{name}}!",
        installFallback: {
          title: "Install TaskTide",
          ios: "To add TaskTide to your Home Screen:\n1. Tap the Share button in Safari (the box with an upward arrow at the bottom of the screen).\n2. Scroll down and tap Add to Home Screen.\n3. Tap Add to confirm.\n\nThen open TaskTide from your Home Screen.",
          other: "Your browser does not support automatic install, or TaskTide is already installed.\n\nTo install manually:\n1. Open your browser menu (⋮ or ≡ at the top right).\n2. Look for Install TaskTide or Add to Home Screen.\n3. Confirm the install.\n\nIf the option does not appear, TaskTide may already be installed on this device."
        }
      },
      login: {
        title: {
          login: "Welcome Back",
          register: "Create an Account"
        },
        fields: {
          username: "Username",
          password: "Password"
        },
        actions: {
          login: "Login",
          register: "Register",
          waiting: "Please wait...",
          switchToLogin: "Already have an account? Log in",
          switchToRegister: "Don't have an account? Register"
        },
        status: {
          registrationSuccess: "Registration successful! Please log in."
        },
        errors: {
          usernameTaken: "Username taken",
          invalidCredentials: "Invalid credentials",
          requiredFields: "Username and password are required",
          usernameTooShort: "Username must be at least 3 characters",
          passwordTooShort: "Password must be at least 8 characters",
          failedToRegister: "Failed to register",
          failedToLogin: "Failed to log in",
          generic: "Something went wrong"
        },
        forgot: {
          link: "Forgot password?",
          email: "Email",
          send: "Send reset link",
          sent: "If that email is registered, a reset link has been sent.",
          emailNotConfigured: "Email not configured on this server."
        }
      },
      resetPassword: {
        title: "Reset Password",
        newPassword: "New password",
        confirmPassword: "Confirm new password",
        submit: "Submit",
        success: "Password reset! You can now log in.",
        loginLink: "Log in",
        mismatch: "New passwords do not match.",
        failed: "Password reset failed"
      },
      adminEmail: {
        title: "Admin Email Broadcast",
        accessDenied: "Access denied",
        subject: "Subject",
        html: "HTML body",
        send: "Send",
        sent: "Sent to {{count}} subscribers",
        failed: "Email broadcast failed"
      },
      settings: {
        title: "Settings",
        notifications: {
          title: "Notifications",
          device: "On this device",
          morningTime: "Morning message", morningTimeHint: "Today's tasks and deadlines ahead. Without it, nothing reminds you of a deadline early.",
          eveningTime: "Evening message", eveningTimeHint: "What is still open today. If everything is done, there is no message.",
          timeOf: "{{name}}: time",
          turnOff: "Turn off notifications",
          checking: "Checking notifications…",
          on: "This device gets notifications.",
          off: "This device gets no notifications.",
          denied: "Your browser blocks notifications for TaskTide. Allow them in the browser or phone settings, then try again.",
          unsupported: "This browser cannot get notifications. On iPhone and iPad, add TaskTide to the Home Screen first.",
          unconfirmed: "Could not reach TaskTide. Try again when you are online.",
          enableError: "Could not turn on notifications. Check your browser settings and try again.",
          disableError: "Could not turn off notifications. Try again."
        },
        account: {
          title: "Account",
          username: "Username: {{username}}",
          unknownUser: "Current user",
          switchAccount: "Switch Account",
          changePassword: "Change Password",
          currentPassword: "Current password",
          newPassword: "New password",
          confirmPassword: "Confirm new password",
          updatePassword: "Update password",
          passwordMismatch: "New passwords do not match.",
          passwordUpdated: "Password updated. Other devices have to sign in again, and links to other accounts were removed.",
          passwordUpdatedLegacy: "Password updated",
          passwordUpdateFailed: "Password update failed",
          noSavedAccounts: "No saved accounts. Use \"Add another account\" below to add one.",
          addAccount: "Add Account",
          passwordFor: "Password for {{username}}",
          switchToSelected: "Switch to {{username}}",
          switchFailed: "Account switch failed",
          sessionExpired: "Session expired for {{username}} — please re-add this account",
          addAnotherAccount: "Add another account",
          addAndStay: "Add & Stay",
          addFailed: "Failed to add account",
          addUsernameLabel: "Username",
          avatar: {
            upload: "Upload Photo",
            remove: "Remove Photo",
            uploading: "Uploading…",
            updated: "Profile photo updated",
            removed: "Profile photo removed",
            tooLarge: "Image is too large. Max ~200KB.",
            invalidFormat: "Please upload a JPG, PNG, or WebP image."
          },
          role: {
            admin: "Admin",
            user: "User"
          }
        },
        admin: {
          emailBroadcast: {
            title: "Email Broadcast",
            subject: "Subject",
            body: "Message (HTML)",
            bodyPlaceholder: "<p>Your message here</p>",
            send: "Send to All Subscribers",
            sending: "Sending…",
            sent: "Broadcast sent successfully",
            error: "Failed to send broadcast"
          }
        },
        language: {
          title: "Language",
          current: "Current language: {{language}}"
        },
        email: {
          title: "Email Notifications",
          description: "Get occasional messages from the admin. A saved email also lets you reset your password.",
          address: "Email address",
          receive: "Receive email notifications",
          saved: "Email preferences saved",
          passwordRequired: "Enter your current password to change the email address.",
          passwordInvalid: "The current password is not correct.",
          saveFailed: "Email preferences could not be saved"
        },
        install: {
          title: "Install App",
          action: "Install TaskTide"
        },
        import: {
          title: "Import Tasks"
        },
        export: {
          title: "Export Tasks"
        }
      },
      notifications: {
        daily: {
          morning_one: "{{count}} task today", morning_other: "{{count}} tasks today",
          evening_one: "{{count}} task still open today", evening_other: "{{count}} tasks still open today",
          due: "{{title}} (due today)", tomorrow: "Due tomorrow: {{names}}", ahead: "Due in {{count}} days: {{names}}",
          allDay: "All day: {{names}}", overdue: "{{count}} overdue", more: " and {{count}} more",
          comma: ", ", separator: " · ", untitled: "Untitled task",
        },
        zoneTitle: "Time zone",
        zoneNow: "Now: {{zone}}",
        repeatTravel: "Repeating tasks when I travel",
        onceTravel: "One-time tasks always follow you, unless the task says otherwise.",
        olderTravel: "Older repeating tasks count as made in {{zone}}.",
        zoneOffline: "Connect to the internet to change this setting.",
        zoneUnknown: "Your device’s time zone is unavailable.",
        zoneFailed: "Couldn’t save. Your previous choice is still in use.",
        zoneChanged: "You are in another time zone now: {{zone}}. Tasks that follow you show the time here.",
        taskStartingSoonTitle: "Task Starting Soon: {{title}}",
        deadlineHint: "Named in your morning message.",
        deadlineChoice: { 1: "1 day before", 3: "3 days before", 7: "1 week before", "-1": "Don't remind me" },
        notify: "Notify me", settings: "As in Settings ({{value}})", series: "Same as the other days ({{value}})",
        defaultLead: "Before a start, for tasks without their own choice",
        none: "Don't notify me", atStart: "At the start", other: "Other", before: "Minutes before",
        minutes_one: "{{count}} minute before", minutes_other: "{{count}} minutes before",
        hours_one: "{{count}} hour before", hours_other: "{{count}} hours before", day: "1 day before",
        invalid: "Enter a whole number from 0 to 1440.",
        taskTomorrow: "Starts tomorrow at {{time}}",
        taskStartingSoonBody: "Starts at {{time}}"
      },
      today: {
        missed: "Missed",
        done: "Done",
        allDay: "All-Day Tasks",
        scheduled: "Scheduled Tasks",
        overdue: "Overdue",
        noTasks: "No tasks scheduled for this date.",
        addTask: "Add Task",
        goToToday: "Go to Today",
        importIcs: "Import ICS",
        importIcsInput: "Import ICS file",
        importSuccess: "Imported {{count}} tasks from {{name}}.",
        importSuccessWithSkipped: "Imported {{count}} tasks from {{name}} and skipped {{skipped}} unsupported entries.",
        importUnknownZones_one: "{{count}} event has a time zone that TaskTide does not know. Please check its time.",
        importUnknownZones_other: "{{count}} events have a time zone that TaskTide does not know. Please check their times.",
        importEmpty: "No importable events were found in {{name}}.",
        importError: "We couldn't import {{name}}.",
        importPartly: "Some events in {{name}} were deleted in the meantime, so they were not imported. Choose the file again to bring them back.",
        importNotLoaded: "Your tasks could not be loaded, so nothing was imported. Try again.",
        activeCount: "Active {{count}}",
        completedCount: "Completed {{count}}",
        productivityTitle: "Productivity Stats",
        productivityPitch: "See your recent completion pattern at a glance. Last 7 days: {{completed}} / {{total}} completed ({{percent}}%).",
        productivityToday: "Selected Day",
        productivityLast7Days: "Last 7 Days",
        productivityLast30Days: "Last 30 Days",
        viewProductivityDetails: "View Stats and Visualization",
        hideProductivityDetails: "Hide Stats and Visualization",
        statsValue: "{{completed}} / {{total}} completed ({{percent}}%)",
        productivityTrendTitle: "7-Day Completion Trend",
        productivityTrendHint: "Bar height shows workload. Green shows completed tasks and gray shows what stayed open.",
        productivityLegendCompleted: "Completed",
        productivityLegendRemaining: "Remaining",
        taskMeta: "{{type}} • Priority {{priority}}",
        locationLabel: "Location: {{location}}",
        modify: "Modify",
        toToday: "To Today",
        toTomorrow: "To Tomorrow",
        map: "Map",
        previousDay: "Previous day",
        nextDay: "Next day",
        exportIcs: "Export ICS",
        exportDialogTitle: "Export to Calendar",
        exportFilterLabel: "Include",
        exportAll: "All tasks",
        exportIncomplete: "Incomplete tasks only",
        exportDateRange: "Tasks in date range",
        exportStartDate: "Start date",
        exportEndDate: "End date",
        exportDownload: "Download .ics",
        exportDateRangeError: "Start date must be on or before end date.",
        taskTypes: {
          once: "Once",
          daily: "Daily",
          weekly: "Weekly",
          monthly: "Monthly",
          yearly: "Yearly"
        }
      },
      week: {
        title: "Week View",
        listView: "List View",
        timeGridView: "Time Grid",
        todayButton: "Today",
        mobileCreateHint: "On phones, press-hold a time range in Time Grid to create a task there, including ranges that cross into the next day."
      },
      month: {
        jumpToCurrentMonth: "Jump to Current Month",
        moreTasks: "+{{count}} more",
        mobileSwipeHint: "Swipe up or down to change month",
        mobileGestureDescription: "Swipe up for previous month or down for next month.",
        desktopHint: "Arrow navigation on desktop",
        scanHint: "Scan workload by day",
        weekdays: {
          sun: "Sun",
          mon: "Mon",
          tue: "Tue",
          wed: "Wed",
          thu: "Thu",
          fri: "Fri",
          sat: "Sat"
        }
      },
      reminder: {
        notSaved: "“{{title}}” could not be saved. Copy it to keep it.",
        copy: "Copy title and note",
        copied: "Copied!",
        title: "Active Reminders",
        addReminder: "Add Reminder",
        empty: "You have no active reminders!",
        priority: "Priority: {{value}}",
        modify: "Modify",
        createTitle: "Create Reminder",
        editTitle: "Edit Reminder",
        reminderTitle: "Title",
        notesOptional: "Notes (Optional)",
        emergencyField: "Emergency (1=Highest, 5=Lowest)"
      },
      note: {
        label: "Note",
        changedElsewhere: "This item was changed on another device. Your edit wasn't saved.",
        copyDraft: "Copy my text",
        copyFailed: "Copy failed. Select your text and copy it manually.",
        unsaved: "Unsaved note",
        itemRemoved: "Item removed", undo: "Undo",
        hint: "**bold**  *italic*  ~~strike~~  :red[color]  - list  - [ ] checkbox · red, orange, green, blue, purple, gray",
      },
      toast: {
        taskCreated: "Task created",
        taskAlreadyDeleted: "This task was deleted.",
        taskUpdated: "Task updated",
        taskDeleted: "Task deleted",
        taskDone: "Task marked as done",
        reminderCreated: "Reminder created",
        reminderUpdated: "Reminder updated",
        reminderDone: "Reminder completed",
        syllabusDeleted: "All syllabus tasks deleted.",
        syllabusDeleteFailed: "We couldn't confirm that the syllabus tasks were deleted. Check your connection and try again."
      },
      release: {
        toolbar: "Updates",
        dialogTitle: "What's New",
        historyTitle: "Release History",
        viewHistory: "View History",
        latestBadge: "Latest",
        releasedOn: "Released {{date}}",
        sections: {
          features: "New Features",
          improvements: "Improvements",
          fixes: "Bug Fixes"
        }
      },
      help: {
        title: "Help Center",
        subtitleUser: "Learn how to use the planner, check common answers, and send a question to the admin review board.",
        subtitleAdmin: "Learn how to use the planner, check common answers, and review every submitted help question.",
        previous: "Back",
        walkthroughStep: "Step {{current}} / {{total}}",
        submitSuccess: "Your question has been saved.",
        submitError: "We couldn't post your question. Your draft is still here.",
        walkthroughs: {
          "add-with-ai": { title: "Add or change several tasks with your own AI", text: "What it does:\nTurns something you write or say into new tasks or changes to your plan, with the help of any AI you already use.\n\nHow to use:\n1. On Plan, choose Add or change with AI, then Anything else.\n2. Say what you want in your own words. To change, finish or delete tasks you already have, tick Let the AI see my open tasks. Then choose Next.\n3. Choose Copy, paste the text into your AI, and copy its whole answer.\n4. Come back, choose I have the answer, paste it and choose Check the answer.\n5. Look through the list. Changes show the old value, then the new one. Untick what you don't want, and open a new or changed task to edit it. Then confirm.\n6. If tasks would be deleted, a second window names them and asks again.\n\nIf you stored your own Claude API key in Settings, choose Ask Claude in step 2 instead of Next. The list then opens by itself, without steps 3 and 4.\n\nNo task is changed before you confirm. Confirmed changes also help train TaskTide's own AI: a line above the button says so, and Turn off is right beside it. To start from a reminder, choose Add to Plan on it." },
          "quick-capture": { title: "Add a task on Plan", text: "What it does:\nAdds a task in a few seconds.\n\nHow to use:\n1. Open Plan.\n2. To give the task a date, choose Today, Tomorrow, Next week or Pick a date.\n3. Type the task in the box at the top, then press Enter or choose Add.\n4. To add it to a section instead, use the + beside the section's name." },
          "choose-routines": { title: "Choose which repeating tasks need ticking", text: "What it does:\nLets you choose which tasks need a tick each time.\n\nHow to use:\n1. Open Settings and find Tasks I need to tick.\n2. Choose Review repeating tasks. Leave classes off and switch on things you need to finish, like paying rent.\n3. Choose Confirm." },
          "tick-undo": { title: "Finish a task and undo it", text: "What it does:\nFinishes a task with one click.\n\nHow to use:\n1. On Plan or in Day, click the box beside the task.\n2. To bring it back, choose Undo in the message within five seconds.\n3. Later the same day, open Done today on Plan and untick the task there.\n\nA long-term goal without a date has no box. Open it on Plan and choose Mark as achieved." },
          "add-step": { title: "Add a step to a bigger goal", text: "What it does:\nLinks a small task to a bigger one, such as an application to a degree.\n\nHow to use:\n1. On Plan, open On the Horizon or Long-Term Direction.\n2. Open the bigger task with the arrow on its right.\n3. In Add a step, choose a date if it has one and type the step.\n4. Press Enter or choose Add. When you fold the bigger task, it shows its next step.\n\nTo link a task you already have, choose Edit and pick the bigger task under Supports." },
          "group-import": { title: "Group imported assignments", text: "What it does:\nPuts the assignments and exams from one import under one bigger task.\n\nHow to use:\n1. In Day or Settings, choose Import ICS or Import Syllabus.\n2. When asked about a bigger item, choose A new one and type a name, such as CPSC 340 assignments. You can also pick one you already have.\n3. Finish the import. On Plan, open that task to see everything under it.\n\nClasses and other repeating tasks are not included." },
          "restore-deleted": { title: "Bring back a deleted task", text: "What it does:\nRestores tasks you deleted by mistake.\n\nHow to use:\n1. Right after deleting, choose Undo in the message.\n2. If the message is gone, open Settings and choose Recently deleted. It lists what you deleted in the last hour and the time left.\n3. Choose Restore beside a task, or Restore all to bring back everything you deleted together.\n\nAfter an hour, choose Ask the admin there. Add the names of the tasks and send the question. The admin can bring them back for 30 days." },
          "travel-time": {
            title: "Choose what your tasks do when you travel",
            text: "What it does:\nA one-time task with a start time follows you. A 2 PM call planned in Vancouver shows 5 PM in Toronto in summer, because it is the same moment. A repeating task keeps its clock time, so medicine at 8 AM stays at 8 AM.\n\nFor one task:\n1. Open it and choose Edit.\n2. Under When I travel, choose Follow my time zone or Keep the same clock time.\n3. Click Save.\n\nFor all repeating tasks:\n1. Open Settings and find Time zone.\n2. Choose Follow my time zone. You can change it back at any time."
          },
          "notify-me": {
            title: "Choose when a task notifies you",
            text: "What it does:\nTells you before a task starts, as early as you want. The usual time is 15 minutes before.\n\nFor one task:\n1. Open it and choose Edit.\n2. Under Notify me, choose a time or Don't notify me. Choose Other to type the minutes yourself. You only see Notify me if the task has a start time.\n3. Click Save.\n\nFor all tasks without their own choice:\n1. Open Settings and find Notifications.\n2. Change the time under Before a start.\n\nNotifications must be on for each device where you want them."
          },
          "daily-messages": {
            title: "Choose your morning and evening messages",
            text: "What it does:\nThe morning message names today's tasks and deadlines ahead. The evening message names what is still open today. If there is nothing to say, no message comes.\n\nHow to use:\n1. Open Settings and find Notifications.\n2. Choose the time beside Morning message or Evening message, or switch the message off.\n\nFor a deadline:\n1. Open the task and choose Edit.\n2. Under Deadline reminder, choose 1 day, 3 days or 1 week before, or Don't remind me."
          },
          "move-item": { title: "Move a task to another day or section", text: "What it does:\nMoves a task to another day or section.\n\nHow to use:\n1. On Plan, open the task with the arrow on its right.\n2. Choose Move to.\n3. Pick a day. To remove the date, pick Anytime, On the Horizon or Long-Term Direction. If the task has a deadline, pick No planned day instead.\n4. Choose Undo in the message if you change your mind.\n\nA repeating task has Skip this one instead. It removes only that day." },
          styleNote: {
            question: "Style a note",
            title: "Style a note",
            text: "What it does:\nMake key details stand out on a card.\n\nHow to use:\n1. Open Modify on a task or reminder card, or Edit on Plan.\n2. Type **Bring ID** in the note and start a new line with - [ ] Pack a pencil.\n3. Save to see the bold text and checkbox.",
          },
          editNoteInPlace: {
            question: "Edit a note in place",
            title: "Edit a note in place",
            text: "What it does:\nChange a note while reviewing your day.\n\nHow to use:\n1. Double-click the note on a Day or Reminders card, or in the details of a task on Plan.\n2. Edit the text, including any style markers.\n3. Click elsewhere on the page to save or press Esc to cancel. Switching windows keeps your draft open. For a repeating task, choose This day only or Entire series.",
          },
          title: "Quick Walkthroughs",
          open: "Open",
          mediaPlaceholderTitle: "GIF placeholder",
          mediaPlaceholderBody: "Add your walkthrough GIF at this path to replace the placeholder.",
          addTaskBrowser: {
            question: "Add a task from Day on desktop",
            title: "Add a task from Day on desktop",
            text: "1. Open Calendar and choose Day.\n2. Click Add Task.\n3. Enter a task name.\n4. Set the date, start time, and end time if needed.\n5. Click Add."
          },
          quickAddWeekBrowser: {
            question: "Quick-add a task in Week on desktop",
            title: "Quick-add a task in Week on desktop",
            text: "1. Open Calendar and choose Week.\n2. Click an empty space under the day you want.\n3. Click Add Task. The form opens with that day filled in.\n4. Enter the task name, and a start and end time if needed.\n5. Click Add."
          },
          copyReminder: {
            question: "How do I copy a reminder?",
            title: "Copy a reminder’s title and note",
            text: "What it does:\nCopies the title and note together.\n\nHow to use:\n1. Open Reminders.\n2. Click the copy icon beside Modify. A green check confirms the copy.\n3. Paste into your message or list."
          },
          mobileBottomNavigation: {
            question: "Move around TaskTide on mobile",
            title: "Move around TaskTide on mobile",
            text: "What it does:\nThe bar at the bottom opens every main page: Plan, Calendar, Reminders, Stats, Help and Settings.\n\nHow to use:\n1. Tap a name to open that page.\n2. In Calendar, use Day, Week and Month at the top to switch views.\n3. Open Settings to switch language, install TaskTide or log out."
          },
          addTaskWeekMobile: {
            question: "Add a task in Week on mobile",
            title: "Add a task in Week on mobile",
            text: "1. Open Calendar, choose Week, then Time Grid.\n2. Press and hold the time slot you want on the target day.\n3. Enter the task name in the form that appears.\n4. Adjust the time or date if needed.\n5. Tap Add."
          },
          taskMap: {
            question: "Open the map from a task",
            title: "Open the map from a task",
            text: "1. Open a task to edit it and type an address or place name in Location.\n2. Under Map Provider, choose Google, Apple or Baidu, then save.\n3. In Day, choose Map on the task's card. On Plan, open the task with the arrow on its right and choose the location."
          },
          openWebAppPc: {
            question: "Open the planner as a desktop web app",
            title: "Open the planner as a desktop web app",
            text: "Chrome or Edge:\n1. Open Settings and, under Install App, click Install TaskTide.\n2. When the browser prompt appears, click Install.\n3. TaskTide opens as a standalone window and appears in your taskbar or Start menu.\n\nOther browsers:\n1. Open the browser menu (⋮ or ≡ at the top right).\n2. Look for Install TaskTide or Add to apps.\n3. Click it and confirm."
          },
          resetNotificationsPc: {
            question: "Turn notifications on or off",
            title: "Turn notifications on or off",
            text: "To turn on:\n1. Open Settings and find Notifications.\n2. Turn on On this device.\n3. If your browser asks for permission, click Allow.\n\nTo turn off:\n1. Turn off On this device. It stays off until you turn it on again.\n\nIf notifications are blocked:\n1. Click the lock icon or info icon in your browser's address bar.\n2. Find Notifications and change it to Allow.\n3. Go back to Settings in TaskTide and turn on On this device."
          },
          exportIcs: {
            question: "Export tasks as a calendar file (.ics)",
            title: "Export tasks as a calendar file (.ics)",
            text: "1. Open Settings.\n2. Click Export ICS.\n3. Choose which tasks to include: all tasks, incomplete tasks only, or a specific date range.\n4. Click Download .ics.\n5. Open the downloaded file in Apple Calendar, Google Calendar, Outlook, or any app that supports ICS files."
          },
          addYourEmail: {
            question: "Add your email",
            title: "Add your email",
            text: "What it does:\nLets TaskTide's admin send you news by email. You also need a saved email to reset a forgotten password.\n\nHow to use:\n1. Open Settings and find Email Notifications.\n2. Enter your email address.\n3. If you changed the address, enter your current password.\n4. Turn on Receive email notifications if you want the news.\n5. Click Save."
          },
          switchAccounts: {
            question: "Switch accounts",
            title: "Switch accounts",
            text: "What it does:\nSwitch Account lets you save multiple accounts and switch between them with one click — no password needed after the first login.\n\nHow to use:\n1. Open Settings.\n2. Click Switch Account (or Add Account).\n3. To add a new account: expand \"Add another account\", enter credentials, click Add & Stay.\n4. To switch: click any saved account chip. You are switched instantly.\n5. To remove an account from this device, click the bin on its chip. An account that is linked to yours can come back the next time you open TaskTide."
          },
          changePassword: {
            question: "Change password",
            title: "Change password",
            text: "What it does:\nChange Password updates your sign-in password after you confirm the current one. Your other devices are signed out, and linked accounts are unlinked. This device stays signed in.\n\nHow to use:\n1. Open Settings.\n2. Expand Change Password.\n3. Enter your current password.\n4. Enter and confirm the new password.\n5. Click Update password."
          },
          aiKey: {
            question: "Store your own Claude API key",
            title: "Store your own Claude API key",
            text: "What it does:\nWith your own key, TaskTide can ask Claude for you, so you don't have to copy and paste. You don't need one: copying and pasting stays free.\n\nHow to use:\n1. Open Settings and find Your AI key.\n2. Follow the link and create a key at Anthropic. Set a spending limit there.\n3. Paste the key and click Save. TaskTide checks it with one very short message.\n4. On Plan, choose Add or change with AI, then Anything else. Write what you want and choose Ask Claude.\n5. In Settings you can test, replace or delete the key at any time."
          },
          settingsImportExport: {
            question: "Export or import tasks from Settings",
            title: "Export or import tasks from Settings",
            text: "What it does:\nSettings keeps calendar import and export tools in one place.\n\nHow to use:\n1. Open Settings.\n2. Use Import ICS for calendar files.\n3. Use Export ICS to download tasks for a calendar app.\n4. Use Import Syllabus to turn a course outline into tasks."
          },
          forgotPasswordFlow: {
            question: "Forgot password flow",
            title: "Forgot password flow",
            text: "What it does:\nForgot password sends a reset link to the email saved in your account.\n\nHow to use:\n1. Open the login screen.\n2. Click Forgot password?.\n3. Enter your email address.\n4. Open the reset link from your email.\n5. Create a new password."
          },
          syllabusAutoClarify: {
            question: "Import a syllabus with AI clarifications",
            title: "Import a syllabus with AI clarifications",
            text: "What it does:\nTurns a course outline into tasks and asks when something is unclear.\n\nHow to use:\n1. On Plan, choose Add or change with AI, then the course syllabus. In Day, choose Import Syllabus.\n2. Paste the text or add a file, then choose Next and Analyze with your Claude key. This needs your own key from Settings. Without one, choose Copy prompt to my AI.\n3. Enter your section and your weekly classes if you know them, so that other sections' classes are left out. Fill in anything else you want and choose Next.\n4. You see exactly what is sent and which key pays. Choose Send to Claude.\n5. If questions appear, answer what you can and choose Analyze. You can leave the box empty.\n6. Look through the tasks, then add them to your planner. If something could not be read, its name is shown above the list."
          }
        },
        taskNotifications: {
          title: "Task Notifications",
          body: "TaskTide can tell you when a task is about to start and remind you of your tasks each day, even when it is closed. You choose this for each device in Settings.",
          open: "Open notification settings"
        },
        guides: {
          title: "How To Use This Website",
          step0: "TaskTide keeps everything you need to do in one place, from today's errands to goals years away. Plan is the home page. Type a task in the box at the top and press Enter. A task does not need a date, but you can choose Today, Tomorrow, Next week or another date first. If you have a lot in your head, choose Add or change with AI and say it all at once.",
          step1: "Plan has three sections. Up Next shows today, overdue tasks, tasks without a date and the next few days. On the Horizon holds tasks 7 to 90 days away. Long-Term Direction holds anything later, such as a life goal. Click a section's name to open or fold it, and use its + to add a task there. If a goal is big, add smaller steps to it: the goal then shows the next step and when it is. New repeating tasks, such as a class, just show on the calendar unless you turn on “I need to tick this off”. Plan sums up today’s tasks that need no ticking in one line.",
          step2: "When you finish something, tick its box. The task leaves the list, and you can choose Undo for five seconds. Until midnight it is also under Done today, where you can reopen it. The arrow on a task opens its note, Edit and Move to. In Edit you can also set a deadline, the last day it can be done. If you delete something by mistake, choose Undo, or open Recently deleted in Settings within an hour.",
          step3: "If you want to plan your week by the hour, open Calendar and switch between Day, Week and Month at the top. In Week on a computer, click a day and then Add Task. On a phone, choose Time Grid and press and hold a time. Choose a date in Week or Month to open that day. To import a calendar file or a course syllabus, use the buttons in Day. A syllabus can also be added from Plan. You can put all its assignments and exams under one bigger task, so Plan stays short. If you travel, one-time tasks show the right local time by themselves.",
          step4: "Use Reminders for notes that should stay in view until you finish them. The copy button beside Modify copies the title and note, and Add to Plan turns the reminder into tasks. Notes and titles can have bold text and colors. On desktop, double-click a Day or Reminders card to edit its note.",
          step5Desktop: "Use the left sidebar to move between Plan, Calendar, Reminders, Stats, Help and Settings. Calendar opens the view you used last on this device.",
          step5Mobile: "Use the bar at the bottom to move between Plan, Calendar, Reminders, Stats, Help and Settings. Calendar opens the view you used last on this device.",
          step6Desktop: "Open Settings to switch language, install TaskTide, import or export tasks, change your password, switch accounts or add an email address. To get notifications, turn on On this device under Notifications. A morning message then names today's tasks, and an evening message names what is still open.",
          step6Mobile: "Open Settings to switch language, install TaskTide, import or export tasks, change your password, switch accounts or add an email address. To get notifications, turn on On this device under Notifications. A morning message then names today's tasks, and an evening message names what is still open.",
          step7Desktop: "If your connection drops, keep going. Once you have used TaskTide online on this device, Plan, Day and Reminders open without a connection, and your changes to tasks and reminders are saved when you reconnect. Other pages, such as Week, open offline after you have opened them once online. Open Updates to see what is new.",
          step7Mobile: "If your connection drops, keep going. Once you have used TaskTide online on this device, Plan, Day and Reminders open without a connection, and your changes to tasks and reminders are saved when you reconnect. Other pages, such as Week, open offline after you have opened them once online. Open Updates to see what is new."
        },
        faq: {
          "whereDay": { question: "Where did Today go?", answer: "Plan is now the home page, and Up Next starts with today's tasks. The old Today page is now called Day. To open it, choose Calendar, then Day. Calendar opens the view you used last on this device." },
          "whyMove": { question: "Why did an item move by itself?", answer: "Tasks with a date move closer by themselves as time passes. A task in On the Horizon moves to Up Next when it is six days away. A task with neither a date nor a deadline stays where you put it." },
          "oldTasks": { question: "Where are my very old tasks?", answer: "One-time tasks more than 30 days overdue are under Old unfinished, near the bottom of Up Next on Plan. You can tick, move or delete them one by one. Clear all deletes all of them. It asks first, and you can choose Undo in the message within five seconds." },
          noteStyles: {
            question: "What text styles can I use in notes and titles?",
            answer: "In titles and notes, try **bold**, *italic*, ~~strike~~ or :red[text]. Replace red with orange, green, blue, purple or gray. Keep both markers together on one line: a style must start and end on the same line.\nIn notes only, use [course site](https://example.org) or a bare https://example.org link. Start a line with - Read or * Read for a bullet, or - [ ] Pack ID for a checkbox. Ticking it removes the line. Choose Undo within five seconds to bring it back.\nIn the desktop card editor, select text and press Ctrl+B or Cmd+B for bold, Ctrl+I or Cmd+I for italic. Other formatting appears exactly as typed.",
          },
          noteBoldColor: {
            question: "How do I make text bold or colored?",
            answer: "Type **exam** or :blue[exam], then save. See “What text styles can I use in notes and titles?” for every marker.",
          },
          notePhone: {
            question: "Why can't I double-click to edit on my phone?",
            answer: "Tap Modify on a card, or Edit on Plan, to change a note on a touchscreen. Double-click editing is available with a desktop mouse or trackpad.",
          },
          noteRemoved: {
            question: "Where did my checklist item go?",
            answer: "Click the box itself, or focus it and press Space, to remove that line. On desktop, double-click the item text to edit it. Choose Undo in the message within five seconds to restore it.",
          },
          title: "Common Q&A",
          q1: {
            question: "How does repeat work for tasks?",
            answer: "Choose a begin date, then choose how often the task repeats. You can keep it once, or repeat it daily, weekly, monthly, or yearly. You can also set how often, such as every 2 weeks, and a last day. New repeating tasks, including imported classes, start without a checkbox. Turn on “I need to tick this off” if you need one."
          },
          q2: {
            question: "How do reminders differ from tasks?",
            answer: "Tasks can have a date, a time and repeats, and appear on Plan and in Calendar. Reminders are simple notes that stay visible until you mark them done. Completing a reminder removes it from the active list and shows a completion message."
          },
          reminderDevices: {
            question: "I changed a reminder on two devices. Which change stays?",
            answer: "The later one, for the whole reminder. A change made without a connection counts from the time you made it, not from the time it was sent. So if you edit a reminder offline and later mark it done on another device, it stays done."
          },
          copyReminder: {
            question: "What does the copy button on a reminder copy?",
            answer: "It copies the title, a blank line, then the note exactly as written, including any style marks. If the note is blank, it copies only the title."
          },
          q3: {
            question: "Why does a task need a valid end time?",
            answer: "If you use an end time, it must be the same as or later than the start time."
          },
          q4: {
            question: "Who can see the submitted questions?",
            answer: "Normal users only see their own questions. Admin accounts can see all questions and delete them if needed."
          },
          q5: {
            question: "How does clicking in Week view work?",
            answer: "Click a date at the top to open that day. On a computer, click an empty space under a day and then Add Task to add a task there. On a phone, switch to Time Grid first, then press and hold the time range you want."
          },
          q6: {
            question: "How does the layout change on mobile devices?",
            answer: "The app uses a bottom navigation bar with evenly spaced tabs, touch-friendly pages, horizontal Week scrolling where needed, and full-screen forms on mobile."
          },
          q7: {
            question: "What happens if a save request fails?",
            answer: "Changes to tasks and reminders stay visible and are saved when you are online again. If a reminder can't be saved at all, for example because the storage of your browser is full, TaskTide says so and lets you copy the text. If a help question fails to send, your draft stays in the box."
          },
          q8: {
            question: "Can I change the language before logging in?",
            answer: "Yes. Use the 中文 or English button on the login page."
          },
          q9: {
            question: "What happens when I edit one repeating task occurrence?",
            answer: "The app asks whether you want to change only that day or the whole repeating series."
          },
          q10: {
            question: "Do browser Task Notifications keep growing in storage?",
            answer: "No. Old notification records are cleaned up automatically."
          },
          q12: {
            question: "How do I get Task Notifications on phone and computer?",
            answer: "Desktop:\n1. Open Settings and find Notifications.\n2. Turn on On this device.\n3. Allow notifications if your browser asks.\n\niPhone or iPad:\n1. Add TaskTide to Home Screen.\n2. Open TaskTide from your Home Screen.\n3. Open Settings and turn on On this device under Notifications.\n4. If needed, check Settings > Notifications > TaskTide.\n5. Make sure notifications are on.\n\nAndroid:\n1. Install TaskTide if your browser supports it.\n2. Open TaskTide.\n3. Open Settings and turn on On this device under Notifications.\n4. If needed, check Settings > Apps > TaskTide or your browser > Notifications.\n5. Make sure notifications are on.\n\nAfter setup, task start reminders and daily task check-ins can arrive even when TaskTide is closed. Do this on every device where you want them."
          },
          timeZone: {
            question: "Which times change when I travel?",
            answer: "One-time tasks with a start time show the time where you are now, so you never have to calculate it. The moment stays the same, and so does its notification. Repeating tasks do this only if you choose Follow my time zone, in the task or for all of them in Settings. TaskTide takes the time zone from your phone or computer. If it is wrong there, it is wrong here too.\n\nThese keep their clock time:\n- All other repeating tasks.\n- Tasks without a start time.\n- Tasks set to Keep the same clock time. Exams and other one-time events from a syllabus start with this choice.\n- One-time tasks you made before this was added. Change their day or time once and they follow you too.\n\nIf a repeating task moves past midnight, it appears on the day it has where you are. When you edit it, you see the time in its own time zone, with the time here below.\n\nAfter a flight, open TaskTide once so your notifications show the new local time."
          },
          noNotice: {
            question: "Why did I get no notification before a task?",
            answer: "Check these points:\n- The task needs a start time.\n- Under Notify me in the task, Don't notify me must not be chosen. If it says As in Settings, look under Notifications in Settings.\n- A finished task sends nothing. A repeating task that needs no ticking does notify you.\n- If you add a task later than its notification would have come, there is none. For example, a task at 2:00 PM with 15 minutes before, added at 1:50 PM.\n- Notifications must be on for this device."
          },
          noDaily: {
            question: "Why did I get no morning or evening message?",
            answer: "Usually there was nothing to say:\n- The morning message needs a task or an all-day event today, or a deadline to name. Overdue tasks alone don't bring one.\n- The evening message only comes if one of today's tasks is still open.\n- Repeating tasks that need no ticking are not counted.\n\nAlso check Notifications in Settings: the message must be switched on, and notifications must be on for this device."
          },
          signedOut: {
            question: "Why does it say I have been signed out?",
            answer: "You may have changed or reset your password on another device, or your sign-in has expired. Your tasks stay on the screen, and changes that were not sent yet are kept on this device. Choose Sign in again and use the same account, and they are sent. Another account can't see them."
          },
          linkedAfterPassword: {
            question: "Where are my linked accounts after I changed my password?",
            answer: "A new password unlinks your account from the others, so nobody who knew the old one can go on using them. Add them again under Add Account in Settings. If you think someone knows your password, change the passwords of all linked accounts first, and link them after that."
          },
          aiKeySafe: {
            question: "Is my API key safe in TaskTide, and who can use it?",
            answer: "TaskTide stores the key encrypted and never shows it again, only its last four characters. Anyone who is signed in to your account, or to an account linked with it, can use the key through TaskTide but cannot read it. Set a spending limit at Anthropic to be safe."
          },
          aiKeyCost: {
            question: "I pay for Claude already. Why do I need a key?",
            answer: "A Claude plan and an API key are two different things. Anthropic charges for the key by use, unless your plan includes API credits. Checking a key when you click Save or Test costs far less than a cent. One Ask Claude usually costs a few cents, more with a long task list. Opening the same answer again costs nothing."
          },
          sharedDevice: {
            question: "Whose notifications does a shared device get?",
            answer: "Only those of the account that is signed in. When you log out, that device gets no more notifications for you. If you turned notifications off on a device, they stay off there for every account."
          },
          q13: {
            question: "How do I install the mobile web app?",
            answer: "iPhone or iPad:\n1. Open TaskTide in Safari.\n2. Tap Share.\n3. Tap Add to Home Screen.\n4. Confirm the TaskTide app name.\n5. Open TaskTide from your Home Screen.\n\nAndroid:\n1. Open TaskTide in Chrome, Edge, or another supported browser.\n2. Open the browser menu.\n3. Tap Install app or Add to Home screen.\n4. Confirm TaskTide.\n5. Open TaskTide from your Home Screen or app list."
          },
          q14: {
            question: "Do installed mobile web apps work the same on every browser?",
            answer: "No.\n\niPhone and iPad:\n- Use Safari for the best install support.\n\nAndroid:\n- Chrome and Edge usually work best.\n- Other browsers can vary by device and version.\n\nIf install or notification options do not appear, try Safari on iPhone/iPad or Chrome/Edge on Android."
          },
          q16: {
            question: "Can I use TaskTide offline?",
            answer: "Yes, once you have opened TaskTide online on this device while signed in. You don't have to install it. Offline you can see, add, edit and finish tasks and reminders, and delete tasks. The changes are saved when you are online again. Imports and settings need a connection."
          },
          q17: {
            question: "Can I skip or repeat the app tour?",
            answer: "Choose Skip to end it. Two steps, Calendar and Help, have no Skip: open the page they point to and the tour goes on. The tour runs once for new users on each browser and can't be repeated. Everything it shows is also explained in this Help Center."
          },
          q11: {
            question: "What does the ICS importer support?",
            answer: "In Day, or in Settings, use Import ICS to turn calendar events into tasks. It supports titles, notes, locations, timed events, multi-day events, and common repeat rules. If the file has one-time events, you can put them all under one bigger task. Importing the same file again keeps the deadlines and bigger tasks you chose, unless you pick another one.\n\nAn event from another time zone shows the right time where you are. An event without a time zone keeps the time in the file. Importing the file again keeps your choice under When I travel. If TaskTide doesn't know a time zone, it says so after the import. Please check those times."
          },
          q18: {
            question: "How do I export my tasks to a calendar app?",
            answer: "In Settings, click Export ICS. Choose whether to include all tasks, incomplete tasks only, or tasks within a date range, then click Download .ics. Open the downloaded file in Apple Calendar, Google Calendar, Outlook, or any app that supports the ICS format. Tasks that follow your time zone show the right time there too."
          },
          q19: {
            question: "What does the Stats page show?",
            answer: "Stats shows your task activity for the past 30 days. You can see how many tasks you completed, created, and left overdue, your overall completion rate, and how these compare with the previous 30 days. The page also shows daily trend bars, behaviour insights, and your most and least productive days of the week. Tasks that need no ticking are left out. Any ticks you made before changing the setting still count."
          },
          q20: {
            question: "How does syllabus import work?",
            answer: "Open Import Syllabus in Day, or start from Add or change with AI on Plan. Paste the text or add a PDF, CSV or DOCX file. Then choose one of two ways:\n- Copy prompt to my AI: TaskTide writes a text that you paste into any AI. You paste its answer back. TaskTide sends nothing.\n- Analyze with your Claude key: your syllabus, your wishes and your answers are sent to Claude after you agree. This needs your own Claude API key, and Anthropic charges you for up to two requests. If you close the window before adding the tasks, they are offered again for 24 hours at no extra cost.\nBoth ways first ask about your section, your weekly classes, days to prepare and what to skip. All of it is optional. At the end you see every task. Edit or remove what doesn't fit, then add the rest to your planner."
          },
          q21: {
            question: "Where can I see what changed recently?",
            answer: "Open Updates to read the latest TaskTide changes. The Help Center also stays aligned with new workflows, so you can return here when a new feature changes how you plan, manage, or complete tasks."
          },
          q22: {
            question: "Why do I see an offline page message?",
            answer: "Some pages load only when you open them. If you are offline and the page has not loaded on this device before, TaskTide shows a message instead of a blank screen. Go back online, open the page once, and it will be ready for future visits."
          },
          q23: {
            question: "Where is language switch?",
            answer: "Open Settings, then use the Language section to switch between English and 中文."
          },
          q24: {
            question: "Where is install button?",
            answer: "Open Settings, then use Install App to install TaskTide or see manual install steps for your device."
          },
          q25: {
            question: "How do I reset my password?",
            answer: "On the login screen, click Forgot password?, enter your email, then open the reset link from your email and choose a new password."
          },
          q26: {
            question: "What are email notifications?",
            answer: "They are messages from TaskTide's admin, such as news about the app. TaskTide does not email you about single tasks. Add your email in Settings, turn on Receive email notifications, and save. A saved email is also needed to reset a forgotten password."
          },
          q27: {
            question: "How do I add or change my profile photo?",
            answer: "Go to Settings → Account. Tap the camera icon on your avatar circle to upload a photo. Tap Remove Photo to revert to your initials. Your photo appears next to your name throughout the app."
          },
          q28: {
            question: "What are overdue tasks and where do they appear?",
            answer: "If a one-time task needs a tick, it becomes overdue the day after its last scheduled day. Find it under Overdue on Plan or at the top of today in Day. After 30 days, Plan moves it to Old unfinished. Plan also shows the latest missed day of a repeating task for up to 30 days, with at most one row per repeating task."
          },
          q29: {
            question: "Does TaskTide automatically delete old tasks?",
            answer: "A completed task is removed 30 days after you finished it. If you delete a task, you can choose Undo in the message within five seconds, or restore it within an hour under Recently deleted in Settings. It is removed for good 30 days after you deleted it. A one-time task without a checkbox is removed 30 days after its last scheduled day. Unfinished tasks that need ticking stay. Repeating tasks stay until deleted, but ticks, skips and edits for individual days are cleared after 30 days."
          },
          q30: {
            question: "Why does my class have no checkbox?",
            answer: "New repeating tasks, including imported classes, start without one. Open Tasks I need to tick in Settings and turn on the class if you want to tick it after each lesson."
          },
          q31: {
            question: "Why is a repeating task under Overdue?",
            answer: "It needs a tick and you missed its latest scheduled day within the last 30 days. Plan shows one row. Tick it to finish that day, or choose Skip this one. On its next scheduled day, today’s task takes its place."
          },
          q32: {
            question: "What do the red outline and the gray tasks mean in the calendar?",
            answer: "A red outline marks a task missed in the last 30 days. Gray with a check means you finished it: a one-time task you finish is hidden until its last day has passed. Gray without a check means it needed no tick, or it is a one-time task left unfinished for more than 30 days."
          },
          q33: {
            question: "Why did a past appointment disappear?",
            answer: "A one-time appointment without a checkbox is removed 30 days after its last day. For a repeating appointment the calendar hides dates more than 30 days ago. Future dates stay on the calendar."
          },
          q34: {
            question: "Where did my imported assignment go?",
            answer: "If you put your assignments under a bigger task, open that task on Plan to see all of them. An assignment also gets its own row in Up Next when it is six days away, with the bigger task's name beside it. Every assignment with a date is also in Calendar."
          },
          q35: {
            question: "What happens to the steps when I finish or delete the bigger task?",
            answer: "The steps stay on Plan as normal tasks. If you reopen the bigger task, they go back under it. Deleting a whole syllabus is different: it removes everything from that import, including a bigger task the import created. Undo in the message brings all of it back."
          },
          q36: {
            question: "What is the difference between a date and a deadline?",
            answer: "The date is the day you plan to do a task. The deadline is the last day it can be done. You can set one, both or neither. A task with only a deadline is placed on Plan by its deadline and does not appear in Calendar. Repeating tasks have no deadline."
          },
          q37: {
            question: "Why can't I move a task past its deadline?",
            answer: "TaskTide never changes a deadline by itself. Choose Edit in the message, change or clear the deadline, then move the task. For the same reason, importing a calendar again leaves a task alone if its new day is after your deadline. The message says which tasks, or how many."
          },
          q39: {
            question: "I deleted something by accident. How do I get it back?",
            answer: "Choose Undo in the message. If the message is gone, open Settings and choose Recently deleted. For one hour you can restore a single task or everything you deleted together. It comes back as it was, with its notes and ticks. This needs a connection. A single day of a repeating task is not listed there: only Undo brings it back."
          },
          q40: {
            question: "I deleted a task more than an hour ago. Is it gone?",
            answer: "Not yet. It is kept for 30 days, but only an admin can bring it back. Open Recently deleted in Settings and choose Ask the admin. Your question is already started: add the names of the tasks and send it. The admin gets no notification, so an answer can take a while."
          },
          q41: {
            question: "Why does a deleted task show more than an hour after I deleted it?",
            answer: "You probably deleted it without a connection. The hour starts when TaskTide receives the deletion, so you never have less than an hour."
          },
          q42: {
            question: "Can TaskTide or the AI see my tasks when I add or change with AI?",
            answer: "Without your own API key, TaskTide sends nothing to an AI: you copy the text and paste it yourself. With a key, the text goes to Anthropic only when you choose Ask Claude, and Show what is sent opens it first. It contains your words. Only if you tick “Let the AI see my open tasks”, it also contains the titles, dates, repetition and links of your open tasks and of what you finished in the last 7 days. If a repeating task follows another time zone, it also contains that zone and yours. Your notes, locations and times are never in it."
          },
          q43: {
            question: "Why can't I tick a line of the AI's answer?",
            answer: "Something in it doesn't fit, such as a time without a date, or two changes to the same thing. The reason is below the line. You can open a new or changed task and choose Edit to correct it, and it is ticked for you. When two lines change the same thing, untick the first to use the second."
          },
          q44: {
            question: "Why does it say that the answer doesn't belong to my list?",
            answer: "The AI answered an older text, or one from another account. You can still add its new tasks. Changes and links to tasks you already have are left out, because TaskTide can't be sure which ones were meant. Copy the text again to get a fresh answer."
          },
          q45: {
            question: "Can I undo what I confirmed with AI?",
            answer: "Deleted tasks, yes: choose Undo deleting in the message, or restore them in Settings within 1 hour. Other changes can't be undone together, so check the old and new values before you confirm. You can always change a task again yourself."
          },
          q46: {
            question: "Why does it say that a task has changed since I copied the list?",
            answer: "You or another device changed the task after you copied the text, so the AI didn't know the newest version. The line is not ticked, and it shows what would change now. Tick it if you still want the change."
          },
          q47: {
            question: "I closed the syllabus import while Claude was reading. Is it lost?",
            answer: "If you only opened another page in TaskTide, the reading goes on. Open the syllabus import again and choose Resume. If Claude had a question or could not finish, you get your text back. TaskTide keeps this for 24 hours, in this browser and only for your account. Tasks found with your Claude key also stay when you close the window, until you add them, choose Start Fresh or get a new result. While they wait, the text of another import is not kept. Anything else is gone when you close the window."
          },
          q48: {
            question: "What is saved to train TaskTide's own AI?",
            answer: "When you confirm changes from Add or change with AI, TaskTide saves what you wrote, the task list you shared, the AI's answer and the changes you confirmed. It is used only to train TaskTide's own AI, and other users can't see it. A line above the button tells you before anything is saved, and you can choose Turn off right there. In Settings, under Help train TaskTide's own AI, you can turn it on or off and delete everything saved so far. It makes no difference to your tasks."
          },
          q49: {
            question: "Does an imported syllabus include the classes of other sections?",
            answer: "It should not, if you enter your section or your weekly classes when you import. If you leave both empty, the AI may ask or may add every section. Check the list before you add it, and remove what isn't yours."
          },
          q38: {
            question: "What does “No next step yet” mean?",
            answer: "It is a long-term goal without a date and without any steps. Choose the + beside the line to add a first step. You can also leave it as it is."
          }
        },
        ask: {
          title: "Ask A Question",
          field: "Your question",
          submit: "Send Question"
        },
        community: {
          titleUser: "My Questions",
          titleAdmin: "All User Questions",
          scopeUser: "Only you and admin accounts can see the questions in this list.",
          scopeAdmin: "Admin view: you can review questions from every signed-in user.",
          deleteSuccess: "The question has been deleted.",
          deleteError: "We couldn't delete that question.",
          empty: "No questions yet.",
          meta: "Asked by {{username}} on {{createdAt}}"
        }
      },
      aiKey: {
        title: "Your AI key",
        intro: "With your own Claude API key, TaskTide asks the AI for you. Without one, copying and pasting works as before.",
        hint: "A Claude plan is not an API key. Anthropic charges you for every use. Best create a key only for TaskTide, for one workspace, with a spending limit.",
        create: "Create a key at Anthropic",
        linked: "Your linked accounts can open this account, so they can also use this key.",
        field: "Claude API key",
        checking: "Checking…",
        stored: "Claude · key ending in {{last4}} · saved on {{date}}",
        test: "Test",
        replace: "Replace",
        saved: "Key saved.",
        works: "Works",
        deleted: "Key deleted.",
        ask: "Delete your key from TaskTide?",
        askDetails: "The key itself still exists at Anthropic. Delete it there too if you no longer need it.",
        open: "Open your keys at Anthropic",
        keep: "Keep",
        no_credit: "Your key is right, but your Anthropic account has no credit left or has reached its limit.",
        wrong_key: "Claude does not accept this key.",
        workspace: "This key works in several workspaces. Create one for a single workspace.",
        no_model: "This key may not use the model that TaskTide needs.",
        format: "This does not look like a Claude API key. It begins with sk-ant-.",
        admin: "This key manages a whole company account. Create a normal API key instead.",
        enter_again: "Your stored key can no longer be opened. Enter it again.",
        often: "You have checked very often. Try again in an hour.",
        running: "Another request is still running.",
        changed: "Your key or account has changed. Check it and try again.",
        failed: "Could not check it. Try again.",
        deleteError: "Could not delete it. Try again.",
      },
      training: {
        title: "Help train TaskTide's own AI",
        loadError: "Could not load the training setting.",
        saveError: "Could not save the training setting.",
        remove: "Delete stored examples",
        ask: "Also delete the examples stored so far?",
        keep: "Keep",
        deleted: "Stored examples deleted.",
        deleteError: "Could not delete stored examples.",
        details: "We store what you wrote, the task list you shared, the AI’s answer and what you confirmed only to train TaskTide’s own AI, and nobody else in the app can see them.",
        notice: "What you wrote, the AI's answer and these changes help train TaskTide's own AI.",
        noticeList: "What you wrote, the task list you shared, the AI's answer and these changes help train TaskTide's own AI.",
        off: "Turn off",
        source: "Which AI answered?",
        chatgpt: "ChatGPT",
        claude: "Claude",
        gemini: "Gemini",
        copilot: "Copilot",
        deepseek: "DeepSeek",
        other: "Other",
        disabled: "Nothing from this review is stored. You can delete earlier examples in Settings.",
        failed: "Nothing from this review is stored. We could not save this setting for next time.",
      },
      textChanges: {
        open: "Add or change with AI", syllabus: "Course syllabus", anything: "Anything else",
        title: { write: "Say what you want", prompt: "Copy this to your AI", paste: "Paste the answer", review: "Check the changes" },
        words: "What do you want to add or change?",
        wordsHint: "Write or dictate it in your own words, for example: add gym every Monday at 6 pm and move my bank call to tomorrow.",
        withTasks: "Let the AI see my open tasks",
        withTasksHint: "The AI can suggest changes. It sees titles, days, repetition, links and what you finished in the last 7 days. If a repeating task follows another time zone, it also sees that zone and yours. Notes, locations and times stay private.",
        listLoading: "Loading your tasks…",
        listMissing: "Your tasks couldn't be loaded completely, so the AI can't see them now.",
        ask: "Ask Claude",
        copyInstead: "Copy instead",
        tryAgain: "Try again",
        sends: "Your words go to Anthropic with your key ending in {{last4}}. Anthropic charges you for it.",
        sendsTasks: "Your words, your open tasks and the ones finished in the last 7 days go to Anthropic with your key ending in {{last4}}. Notes are not sent. Anthropic charges you for it.",
        showSent: "Show what is sent",
        hideSent: "Hide what is sent",
        waiting: "Claude is working on it. This can take up to two minutes.",
        cancelled: "Cancelled. Your words are still here. Anthropic may still charge for what Claude already did.",
        ownKey: "With your own API key, TaskTide can ask Claude for you.",
        toSettings: "Open Settings",
        askError: {
          wrong_key: "Claude does not accept your key any more.",
          enter_again: "Your stored key can no longer be opened. Enter it again.",
          workspace: "Your key works in several workspaces. Use one for a single workspace.",
          no_credit: "Your Anthropic account has no credit left or has reached its limit.",
          busy: "Claude is busy. Try again in a minute.",
          often: "You have asked very often today. Copying still works.",
          running: "Another request is still running.",
          no_model: "Your key may not use the model that TaskTide needs.",
          declined: "Claude did not want to answer this.",
          too_long: "That was too much at once. Leave out your tasks or ask for fewer changes.",
          changed: "Your key or account has changed. Check it and ask again.",
          no_answer: "No answer. Your words are still here.",
        },
        privacy: "Nothing is sent now. You paste the text into your AI yourself.",
        promptHint: "Paste it into any AI assistant, such as ChatGPT or Claude. Then copy its whole answer and come back here. Your words are kept on this device for seven days.",
        copy: "Copy", copied: "Copied", copyFailed: "Copying didn't work. Select the text below and copy it yourself.",
        havePrompt: "I have the answer", answer: "The AI's answer", check: "Check the answer",
        back: "Back", startOver: "Start over", askStartOver: "Delete your words and start over?",
        askReplace: "Replace what you started?", askReplaceHint: "You already wrote: {{words}}", replace: "Replace", keep: "Keep what I started",
        error: {
          notJson: "TaskTide can't read this answer. Copy the whole answer, or ask the AI to send only the JSON again.",
          cutOff: "This answer was cut off. Ask the AI for a shorter one, or for fewer tasks at a time.",
          empty: "This answer contains no changes.",
          tooLong: "This answer is too long. Ask the AI for fewer tasks at a time.",
          ownPrompt: "This is the text for the AI, not its answer. Paste it into your AI first, then copy what it answers.",
          tooMany: "This answer has more than {{count}} changes. Ask the AI for fewer at a time.",
        },
        noList: "The AI couldn't see your tasks. Only new tasks can be added.",
        change: "Change {{count}}", delete: "Delete {{count}}", changes: "Changes ({{count}})", deletions: "Delete ({{count}})",
        action: { edit: "Change", editDay: "Only {{day}}", skipDay: "Skip {{day}}", finish: "Finish", reopen: "Open again", delete: "Delete" },
        series: "Repeating task", none: "none", yes: "yes", no: "no", append: "Add to note: {{text}}",
        difference: "{{field}}: {{before}} → {{after}}", zoneTime: "{{times}}, {{zone}} (here {{here}}{{shift}})", stale: "This task has changed since you copied the list.",
        apply_one: "Apply {{count}} change", apply_other: "Apply {{count}} changes",
        askDelete_one: "Delete this task?", askDelete_other: "Delete these {{count}} tasks?",
        restore: "You can restore them for 1 hour.", also_one: "The other change is applied too.", also_other: "The other {{count}} changes are applied too.",
        deleteApply: "Delete and apply", undoDelete: "Undo deleting",
        savedAdd: "Added {{count}}", savedChange: "Changed {{count}}", savedDelete: "Deleted {{count}}",
        otherList: "This answer doesn't belong to the list you copied last. Only new tasks can be added. Changes and links to existing tasks are left out.",
        add_one: "Add {{count}}", add_other: "Add {{count}}", nothing: "Nothing is ticked.",
        lostDays_one: "Changes and ticks on 1 single day are lost.", lostDays_other: "Changes and ticks on {{count}} single days are lost.",
        attention: "Please check ({{count}})", ready: "New tasks ({{count}})", showAll: "Show all {{count}}",
        untitled: "No title", include: "Add {{title}}", duplicate: "You may already have this task.",
        until: "until {{date}}", priority: "Priority {{value}}", notTicked: "Only shown, not ticked off",
        listChanged: "Your tasks have changed in the meantime. Please check the list again.",
        accountChanged: "The account changed, so nothing was saved.",
        saveFailed: "The tasks couldn't be saved. The browser's storage may be full. Please try again.",
        confirm_one: "Add {{count}} task", confirm_other: "Add {{count}} tasks",
        added_one: "Added {{count}} task.", added_other: "Added {{count}} tasks.",
        addToPlan: "Add to Plan",
        syllabusUnavailable: "The syllabus import couldn't be opened. Check your connection and try again.",
        field: {
          time: "Time", mapProvider: "Map Provider", title: "Title", date: "Date", endDate: "End date", startTime: "Start time", endTime: "End time", location: "Location", note: "Note",
          deadlineNotice: "Deadline reminder",
          priority: "Priority", deadline: "Deadline", needsTicking: "Ticking off", repeat: "Repeat", parent: "Bigger task", section: "Section", notify: "Notify me", travel: "When I travel",
          interval: "Repeat every", weekdays: "Weekdays", monthDays: "Days of the month", until: "Repeat until",
        },
        problem: {
          gone: "This task is gone.", notLoaded: "This task isn't loaded right now.", unknownTask: "This task isn't on the copied list.",
          badSet: "List the fields to change in set.", unchanged: "This makes no change.", invalidDay: "Choose a day this task takes place on. Only repeating tasks can have a day changed or skipped.",
          noCheckbox: "This task has no checkbox.", finished: "This task is already finished.", open: "This task isn't finished.",
          finishedCheckbox: "Open this task again before changing its checkbox.",
          expiredEvent: "TaskTide removes events 30 days after their last day, so this one would disappear.",
          finishedRepeat: "Open this task again before making it repeat.", endSeries: "Include a date when you stop a task repeating.",
          deleting: "Untick the deletion to use this change.", conflict: "This conflicts with an earlier change. Untick that change first.",
          title: "The title is missing.", beginDate: "The date is missing or not valid.", endDate: "The end date is missing or not valid.",
          time: "A time is not valid.", timeWithoutDay: "A time needs a date.", until: "The repetition needs an end date that is not before its start.",
          value: "{{field}} can't be \"{{value}}\".", tooLong: "{{field}} is too long.", unknownField: "TaskTide doesn't know \"{{value}}\".",
          needsDeadline: "{{field}} needs a deadline.",
          unknownAction: "TaskTide can't do this: {{value}}", needsDay: "{{field}} needs a date.", needsTime: "\"{{field}}\" needs a start time.",
          notWithRepeat: "A repeating task can't have this: {{field}}.", sectionWithDay: "A task with a date or deadline can't also have a section.",
          parentNotLoaded: "The bigger task isn't loaded right now.", parentMissing: "The bigger task can't be found.", parentOtherList: "Its bigger task comes from another list. Choose it again.",
          parentNotIncluded: "Its bigger task \"{{value}}\" isn't being added.", parentCannot: "\"{{value}}\" can't take steps. Choose an open item from On the Horizon or Long-Term Direction.",
          circle: "These tasks support each other.",
        },
      },
      routineReview: {
        card: "Tasks I need to tick",
        description: "Choose which repeating tasks need a tick when you finish them.",
        listSeparator: ", ",
        monthDay: "{{day}}",
        monthDays_one: "day {{days}}",
        monthDays_other: "days {{days}}",
        empty: "No repeating tasks to show.",
        review: "Review repeating tasks",
        title: "Which repeating tasks do you need to tick off?",
        instructions: "Leave a switch off for things that just happen, like a class. Turn it on for things you have to do, like paying rent. If you miss it, it shows under Overdue.",
        later: "You can change this later in Settings.",
        calendar: "Just show it on my calendar",
        undecided: "Not chosen yet",
        notNow: "Not now",
        saved: "Your choices are saved.",
      },
      dialog: {
        deleteMessage: "Delete \"{{title}}\"?",
        deleteSteps_one: "If you delete only this item, its {{count}} step is kept.", deleteSteps_other: "If you delete only this item, its {{count}} steps are kept.",
        deleteSyllabusHint: "This task was imported from a syllabus.",
        deleteSyllabusAction: "Delete all {{count}} syllabus tasks",
        addTaskTitle: "Add task",
        editTaskTitle: "Edit task",
        taskName: "Task name",
        endDateError: "End date must be the same as or later than begin date.",
        travel: "When I travel",
        repeatKeep: "As in Settings (keep the same clock time)",
        repeatFollow: "As in Settings (follow my time zone)",
        hereTime: "{{zone}}. Here it is {{time}}{{shift}}.",
        nextDayShift: " on the next day",
        previousDayShift: " on the day before",
        followZone: "Follow my time zone",
        keepTime: "Keep the same clock time",
        endTimeError: "End time must be equal to or later than start time.",
        repeatTitle: "Repeat options",
        trackCompletion: "I need to tick this off",
        scheduleOnly: "Only shown on your calendar. Never overdue.",
        scheduleRetention: "Removed 30 days after its last day.",
        editRepeat: "Edit",
        repeatEvery: "Repeat every",
        repeatIntervalValue: "Every {{value}} {{unit}}",
        onDays: "On days",
        onMonthDays: "On days of month",
        until: "Until",
        forever: "Forever",
        endDate: "End date",
        editSeriesTitle: "Update repeating task",
        editSeriesMessage: "Choose whether these changes should affect only this day or the entire repeating series.",
        editSeriesHint: "Repeat and begin-date changes apply when you update the entire series.",
        deleteSeriesTitle: "Delete repeating task",
        deleteSeriesMessage: "Choose whether to delete only this day or the entire repeating series.",
        deleteSeriesHint: "Deleting only this day hides that one occurrence and keeps the rest of the series available.",
        editingOccurrence: "Editing occurrence on {{date}}",
        editEntireSeries: "Editing repeating task",
        thisDayOnly: "This day only",
        entireSeries: "Entire series",
        repeatOptions: {
          none: "None (Once)",
          daily: "Daily",
          weekly: "Weekly",
          monthly: "Monthly",
          yearly: "Yearly"
        },
        repeatUnits: {
          daily: "day(s)",
          weekly: "week(s)",
          monthly: "month(s)",
          yearly: "year(s)"
        },
        highest: "{{value}} (Highest)",
        lowest: "{{value}} (Lowest)",
        weekdays: {
          monday: "Monday",
          tuesday: "Tuesday",
          wednesday: "Wednesday",
          thursday: "Thursday",
          friday: "Friday",
          saturday: "Saturday",
          sunday: "Sunday"
        },
        mapProviders: {
          google: "Google Maps",
          apple: "Apple Maps",
          baidu: "Baidu Maps"
        }
      },
      stats: {
        title: "Analytics",
        subtitle: "Your task activity over the past 30 days",
        emptyTitle: "Not enough activity yet",
        emptySubtitle: "Complete more tasks and your 30-day statistics will appear here.",
        completed: "Completed",
        created: "Created",
        completionRate: "Completion Rate",
        overdue: "Overdue",
        outOf: "of {{total}} scheduled",
        tasksAdded: "tasks added",
        ofScheduledTasks: "of scheduled tasks",
        incompletePastDays: "incomplete on past days",
        currentPeriod: "Last 30 Days",
        previousPeriod: "Previous 30 Days",
        comparisonTitle: "Compared With Previous 30 Days",
        vsLabel: "vs",
        same: "Similar",
        better: "+{{value}} more",
        worse: "−{{value}} fewer",
        betterRate: "+{{value}}%",
        worseRate: "−{{value}}%",
        trendTitle: "30-Day Completion Trend",
        trendSubtitle: "Each bar shows tasks completed (green) vs remaining (gray) that day",
        legendCompleted: "Completed",
        legendRemaining: "Remaining",
        insightsTitle: "Behaviour Insights",
        insightMoreCompleted: "You completed {{percent}}% more tasks than the previous 30 days.",
        insightFewerCompleted: "You completed {{percent}}% fewer tasks than the previous 30 days.",
        insightOverdueDown: "Overdue tasks decreased compared with the previous period.",
        insightOverdueUp: "Overdue tasks increased compared with the previous period.",
        insightBacklogGrowing: "You created more tasks than you completed, so your task backlog may be growing.",
        insightBacklogShrinking: "You completed more tasks than you created — great progress on your backlog.",
        insightMostProductiveDay: "Your most productive day was {{day}}.",
        insightLeastProductiveDay: "Your least productive day was {{day}}.",
        detailsTitle: "Details",
        bestDay: "Most Productive Day",
        worstDay: "Least Productive Day",
        avgDaily: "Avg. Completed Per Day",
        tasksPerDay: "tasks/day",
        backlogChange: "Backlog Change",
        backlogGrowing: "+{{count}} (growing)",
        backlogShrinking: "−{{count}} (shrinking)",
        backlogNeutral: "Neutral",
        currentPeriodRange: "Current: {{start}} – {{end}}",
        previousPeriodRange: "Previous: {{start}} – {{end}}",
        streak: {
          title: "Activity Streak",
          current: "Current Streak",
          longest: "Longest Streak",
          days_one: "{{count}} day",
          days_other: "{{count}} days",
          none: "No streak yet — complete a task today to start one!"
        },
        categoryBreakdown: {
          title: "Category Breakdown",
          subtitle: "Last 30 days · by task type",
          typeONCE: "One-time",
          typeRECURRING: "Recurring",
          typePERMANENT: "Habit",
          typeTEMPORARY: "Temporary",
          tasks: "{{count}} tasks",
          noData: "Complete tasks to see category data."
        },
        priorityBreakdown: {
          title: "Priority Breakdown",
          subtitle: "Last 30 days · by priority level",
          p1: "P1 · Urgent",
          p2: "P2 · High",
          p3: "P3 · Normal",
          p4: "P4 · Low",
          p5: "P5 · No priority",
          noData: "Complete tasks to see priority data."
        }
      },
      syllabus: {
        importButton: "Import Syllabus",
        step1Title: "Upload or Paste Syllabus",
        step2Title: "Tasks Found",
        pasteLabel: "Paste syllabus text",
        uploadLabel: "Upload PDF, CSV, or DOCX",
        analyze: "Analyze",
        item: "Item {{number}}",
        waiting: "Claude is working on it…",
        cancelled: "Cancelled",
        tooLong: "That was too much at once. Leave out a file or part of the text.",
        leftOut: "Could not be read: {{names}}",
        sectionQuestion: "Which section are you in?",
        needKey: "You need your own Claude API key. You can add it in Settings.",
        unavailable: "Not available right now. You can still copy the prompt.",
        first: "First request · Questions",
        second: "Second request · Tasks",
        charge: "Anthropic will charge your key ending in {{last4}} for this request.",
        skipQuestions: "Go on without questions",
        showFound: "Show found tasks",
        askAgain: "Ask again",
        reviewHeader: "{{count}} tasks found — review and confirm.",
        noDraftsFound: "No tasks could be extracted from this syllabus.",
        confidenceLow: "Low confidence",
        editItem: "Edit",
        deleteItem: "Remove",
        restoreItem: "Restore",
        back: "Back",
        confirmImport_one: "Add {{count}} to Planner",
        confirmImport_other: "Add {{count}} to Planner",
        importing: "Importing…",
        importSuccess_one: "{{count}} task imported",
        importSuccess_other: "{{count}} tasks imported",
        confirmError: "Import failed. Please try again.",
        resumePrompt: "You have an unfinished import.",
        resume: "Resume",
        startFresh: "Start Fresh",
        consentTitle: "Review before sending to Claude",
        consentBody: "Anthropic will charge your Claude key ending in {{last4}} for up to two requests, one for questions and one for tasks. Anthropic receives only the texts below, including your classes, preferences and any answers you add. TaskTide does not store the file.",
        consentConfirm: "Send to Claude",
        consentCancel: "Cancel",
        clarifyTitle: "Clarify Ambiguities",
        clarifyQuestionsHeader: "Questions about your syllabus",
        clarifyAnswerLabel: "Your answers (optional)",
        clarifySkipHint: "Answer any questions above to improve accuracy, or skip.",
        clarifyAnalyze: "Analyze",
        next: "Next",
        fileTypeError: "Unsupported file type. For Excel files, please export to CSV first.",
        methodTitle: "How would you like to import tasks?",
        methodManual: "Copy prompt to my AI",
        methodManualDesc: "Generate a prompt you paste into any AI. Nothing leaves your browser.",
        methodAuto: "Analyze with your Claude key",
        methodAutoDesc: "Your syllabus text is sent to Claude for analysis.",
        methodAutoQuality: "High Quality",
        preferencesTitle: "Study Preferences",
        section: "Your section",
        sectionHint: "101 or L03",
        weekly: "Your lectures, labs and tutorials each week",
        weeklyHint: "Lecture Tue and Thu 9:30, lab Wed 14:00",
        preferencesLabel: "Any hints for the AI? (optional)",
        preferencesPlaceholder: "e.g. remind me 3 days before each exam",
        preferencesHint: "These instructions are added to the AI prompt.",
        preferencesExamDaysLabel: "Add a 'study' task how many days before each exam or final?",
        preferencesExamDaysHint: "e.g. enter 3 → AI adds \"Study for Midterm\" 3 days before the exam",
        preferencesAssignDaysLabel: "Add a 'prep' task how many days before each assignment or quiz?",
        preferencesAssignDaysHint: "e.g. enter 1 → AI adds \"Finish Assignment\" 1 day before it's due",
        preferencesSkipLabel: "Don't import these (select any to skip)",
        preferencesSkipHint: "Nothing selected = import everything",
        preferencesSkipLectures: "Lectures",
        preferencesSkipOfficeHours: "Office Hours",
        preferencesSkipReadings: "Readings",
        preferencesSkipLabs: "Labs",
        preferencesSkipTutorials: "Tutorials",
        preferencesFreeTextLabel: "Anything else you want the AI to know? (optional)",
        preferencesDaysPlaceholder: "days",
        promptTitle: "Your AI Prompt",
        promptPrivacy: "Nothing is sent anywhere — paste this prompt into any AI you choose.",
        promptCopy: "Copy Prompt",
        promptCopied: "Copied!",
        promptNext: "I've pasted it — Next",
        pasteJsonTitle: "Paste AI Response",
        pasteJsonLabel: "Paste the JSON array from the AI",
        pasteJsonNext: "Import Tasks",
        pasteJsonError: "Could not read the task list. Check that the answer includes a JSON array of tasks."
      },
      onboarding: {
        title: "Quick tour",
        skip: "Skip",
        done: "Done",
        steps: {
          addTask: {
            title: "Add a task",
            text: "Type a task here and press Enter. It does not need a date."
          },
          taskList: {
            title: "Your tasks",
            text: "Up Next shows today first, then the days that follow. Tick a task when it is done."
          },
          languageSwitch: {
            title: "Switch language",
            text: "Change the app language between English and Chinese."
          },
          downloadApp: {
            title: "Download app",
            text: "Install TaskTide for quicker access from your home screen."
          },
          openCalendar: {
            title: "Open Calendar",
            text: "Tap Calendar to see your tasks by day, week or month."
          },
          openHelp: {
            title: "Open Help Center",
            text: "Tap Help to find guides, walkthroughs, and answers."
          },
          notificationToggle: {
            title: "Task notifications",
            text: "Open Settings to turn on notifications for this device."
          }
        }
      }
    }
  },
  zh: {
    translation: {
      restore: {
        recent: "最近删除", admin: "为用户恢复任务", username: "用户名", search: "查看已删除任务",
        signIn: "请重新登录。", failed: "出了点问题，请重试。", loading: "正在加载...",
        deleted: "删除于 {{time}}", group: "全部 {{count}} 个任务",
        connection: "此操作需要联网。", retry: "重试", less: "剩余不到一分钟", minutes: "剩余 {{count}} 分钟",
        restored: "已恢复 {{count}} 个任务。", expired: "另有 {{count}} 个任务已删除超过一小时，未能恢复。",
        late: "此任务已删除超过一小时。", already: "此任务已恢复。",
        single: "恢复", named: "恢复 {{title}}", show: "显示全部 {{count}} 个", all: "恢复全部 {{count}} 个",
        chosen: "恢复 {{count}} 个任务", groupAction: "{{action}}（{{title}}）", empty: "最近一小时内没有删除任务。",
        older: "还有 {{count}} 个更早删除的任务。", adminHint: "请在「为用户恢复任务」中恢复。", userHint: "请在删除后 30 天内联系管理员恢复。",
        ask: "询问管理员", question: "请帮我恢复已删除的任务。任务名称和删除时间：",
        partial: "其余任务未能恢复。", forbidden: "您已没有管理员权限。", unknown: "找不到这个用户。",
        emptyAdmin: "最近 30 天内没有删除任务。", limit: "仅显示最新的 1000 个任务。",
      },
      app: {
        signedOut: "你已退出登录。你的改动保存在这台设备上。",
        signInAgain: "重新登录",
        loading: "正在加载数据...",
        taskChangesRefused: "部分任务更改未能保存。",
        offlinePageUnavailable: "此页面在离线状态下无法访问，请联网后重试。"
      },
      common: {
        confirm: "确认",
        cancel: "取消",
        close: "关闭",
        delete: "删除",
        done: "完成",
        next: "下一步",
        undo: "撤销",
        save: "保存",
        add: "添加",
        edit: "编辑",
        moveToToday: "移到今天",
        moveOccurrenceToToday: "将本次移到今天",
        repeat: "重复",
        beginDate: "开始日期",
        endDate: "结束日期",
        date: "日期",
        weekday: "星期",
        emergency: "紧急程度",
        startTimeOptional: "开始时间（可选）",
        endTimeOptional: "结束时间（可选）",
        descriptionOptional: "描述（可选）",
        locationOptional: "地点（可选）",
        mapProvider: "地图提供商"
      },
      importParent: {
        question_other: "把这 {{count}} 个任务放到一个大任务下吗？",
        none: "不用", existing: "选一个已有的", new: "新建一个",
        parent: "大任务", title: "新任务的名称", hint: "例如：CPSC 340 作业",
        repeats: "上课等重复任务不包括在内。", import: "导入",
        accountChanged: "账号已切换，没有导入任何任务。",
      },
      plan: {
        due: "{{date}}截止",
        dueToday: "今天截止",
        moveRefused: "此任务于{{date}}截止，请先修改截止日期。",
        noPlannedDay: "不安排日期",
        deadline: "截止日期（可选）",
        clearDeadline: "清除截止日期",
        afterDeadline: "计划日期晚于截止日期。",
        badDeadline: "请输入有效日期，年份为四位数。",
        deadlinePlacement: "它在「计划」中的位置由截止日期决定。",
        keptNames: "以下任务保持不变，因为新日期晚于截止日期：{{names}}。",
        keptCount: "{{count}} 个任务保持不变，因为新日期晚于截止日期。",
        supports: "属于「{{title}}」",
        parent: "属于哪个大任务（可选）", noParent: "无",
        parentHint: "从「近期计划」或「长期方向」中选择它所属的大任务。",
        parentGone: "该任务已不能选择，请重新选择。",
        nextStep: "下一步：{{title}}", noNextStep: "还没有下一步", stepOverdue: "已逾期", stepToday: "今天",
        steps: "步骤（{{count}}）", addStep: "为「{{title}}」添加步骤", addStepHint: "添加步骤",
        under: "{{section}} · 在「{{title}}」下",
        stepRefused: "「{{title}}」已不能添加步骤。你输入的文字还在。",
        stepAlone: "「{{title}}」已不能添加步骤。你可以把它单独添加：",
        title: "计划",
        capture: "快速添加", captureHint: "添加任务", skippedToday: "今天已跳过。", dates: "安排日期", tomorrow: "明天", nextWeek: "下周", pick: "选择日期",
        sectionAdd: "添加到{{section}}", added: "已添加到{{section}}。", moveTo: "移到", move: "移动",
        moved: "已移到{{destination}}。", skip: "跳过这一次", skipped: "已跳过这一次。",
        clear: "全部清除", confirmClear: "删除 {{count}} 项很久前未完成的任务？", cleared: "已删除 {{count}} 项任务。",
        next: "接下来",
        horizon: "近期计划",
        direction: "长期方向",
        today: "今天",
        scheduled: "今天有 {{count}} 项日程", scheduledNext: "下一项 {{time}} {{title}}",
        overdue: "已逾期",
        anytime: "不限日期",
        later: "未来几天",
        old: "很久前未完成",
        done: "今天已完成",
        achieve: "标记为已实现",
        noDate: "没有日期",
        placement: "在计划中的位置",
        empty: "接下来没有待办事项。",
        details: "{{title}}的详情",
      },
      nav: {
        calendar: "日历",
        calendarViews: "日历视图",
        dayShort: "日",
        weekShort: "周",
        monthShort: "月",
        reminders: "提醒",
        today: "今天",
        week: "周视图",
        month: "月视图",
        stats: "统计",
        help: "帮助",
        settings: "设置",
        mobileNavigation: "移动端导航",
        logout: "退出登录",
        switchLanguage: "切换语言",
        installApp: "安装应用",
        greeting: "你好，{{name}}！",
        installFallback: {
          title: "安装 TaskTide",
          ios: "将 TaskTide 添加到主屏幕：\n1. 在 Safari 中点击屏幕底部的「分享」按钮（带向上箭头的方框）。\n2. 向下滑动，点击「添加到主屏幕」。\n3. 点击「添加」确认。\n\n之后从主屏幕打开 TaskTide 即可。",
          other: "您的浏览器不支持自动安装，或者 TaskTide 已安装。\n\n如需手动安装：\n1. 打开浏览器菜单（右上角的 ⋮ 或 ≡）。\n2. 找到「安装 TaskTide」或「添加到主屏幕」。\n3. 确认安装。\n\n如果该选项未出现，TaskTide 可能已安装在此设备上。"
        }
      },
      login: {
        title: {
          login: "欢迎回来",
          register: "创建账号"
        },
        fields: {
          username: "用户名",
          password: "密码"
        },
        actions: {
          login: "登录",
          register: "注册",
          waiting: "请稍候...",
          switchToLogin: "已有账号？去登录",
          switchToRegister: "还没有账号？去注册"
        },
        status: {
          registrationSuccess: "注册成功，请登录。"
        },
        errors: {
          usernameTaken: "用户名已被使用",
          invalidCredentials: "用户名或密码错误",
          requiredFields: "请输入用户名和密码",
          usernameTooShort: "用户名至少需要 3 个字符",
          passwordTooShort: "密码至少需要 8 个字符",
          failedToRegister: "注册失败",
          failedToLogin: "登录失败",
          generic: "发生了一些问题"
        },
        forgot: {
          link: "忘记密码？",
          email: "邮箱",
          send: "发送重置链接",
          sent: "如果该邮箱已注册，重置链接已发送。",
          emailNotConfigured: "此服务器未配置邮件。"
        }
      },
      resetPassword: {
        title: "重置密码",
        newPassword: "新密码",
        confirmPassword: "确认新密码",
        submit: "提交",
        success: "密码已重置！现在可以登录。",
        loginLink: "登录",
        mismatch: "两次输入的新密码不一致。",
        failed: "密码重置失败"
      },
      adminEmail: {
        title: "管理员邮件广播",
        accessDenied: "拒绝访问",
        subject: "主题",
        html: "HTML 正文",
        send: "发送",
        sent: "已发送给 {{count}} 位订阅用户",
        failed: "邮件广播失败"
      },
      settings: {
        title: "设置",
        notifications: {
          title: "通知",
          device: "在这台设备上",
          morningTime: "早上的消息", morningTimeHint: "今天的任务和临近的截止日期。关闭后，不会提前提醒截止日期。",
          eveningTime: "傍晚的消息", eveningTimeHint: "今天还没完成的任务。都做完了就不发送。",
          timeOf: "{{name}}：时间",
          turnOff: "关闭通知",
          checking: "正在检查通知设置…",
          on: "这台设备会收到通知。",
          off: "这台设备不会收到通知。",
          denied: "浏览器已阻止 TaskTide 发送通知。请在浏览器或手机设置中允许通知，然后重试。",
          unsupported: "这个浏览器无法接收通知。在 iPhone 或 iPad 上，请先将 TaskTide 添加到主屏幕。",
          unconfirmed: "无法连接到 TaskTide。请联网后重试。",
          enableError: "未能开启通知。请检查浏览器设置，然后重试。",
          disableError: "未能关闭通知。请重试。"
        },
        account: {
          title: "账号",
          username: "用户名：{{username}}",
          unknownUser: "当前用户",
          switchAccount: "切换账号",
          changePassword: "修改密码",
          currentPassword: "当前密码",
          newPassword: "新密码",
          confirmPassword: "确认新密码",
          updatePassword: "更新密码",
          passwordMismatch: "两次输入的新密码不一致。",
          passwordUpdated: "密码已更新。其他设备需要重新登录，与其他账号的关联已解除。",
          passwordUpdatedLegacy: "密码已更新",
          passwordUpdateFailed: "密码更新失败",
          noSavedAccounts: "没有已保存账号。在下方「添加其他账号」中添加一个。",
          addAccount: "添加账号",
          passwordFor: "{{username}} 的密码",
          switchToSelected: "切换到 {{username}}",
          switchFailed: "切换账号失败",
          sessionExpired: "{{username}} 的会话已过期，请重新添加此账号",
          addAnotherAccount: "添加其他账号",
          addAndStay: "添加并留在当前账号",
          addFailed: "添加账号失败",
          addUsernameLabel: "用户名",
          avatar: {
            upload: "上传头像",
            remove: "移除头像",
            uploading: "上传中…",
            updated: "头像已更新",
            removed: "头像已移除",
            tooLarge: "图片过大，最大约 200KB。",
            invalidFormat: "请上传 JPG、PNG 或 WebP 图片。"
          },
          role: {
            admin: "管理员",
            user: "普通用户"
          }
        },
        admin: {
          emailBroadcast: {
            title: "邮件群发",
            subject: "主题",
            body: "内容（HTML）",
            bodyPlaceholder: "<p>在此输入内容</p>",
            send: "发送给所有订阅用户",
            sending: "发送中…",
            sent: "群发成功",
            error: "群发失败"
          }
        },
        language: {
          title: "语言",
          current: "当前语言：{{language}}"
        },
        email: {
          title: "邮件通知",
          description: "管理员会偶尔发来消息。保存邮箱后，忘记密码时也可以用它重置。",
          address: "邮箱地址",
          receive: "接收邮件通知",
          saved: "邮件偏好已保存",
          passwordRequired: "更改邮箱地址需要输入当前密码。",
          passwordInvalid: "当前密码不正确。",
          saveFailed: "无法保存邮件偏好"
        },
        install: {
          title: "安装应用",
          action: "安装 TaskTide"
        },
        import: {
          title: "导入任务"
        },
        export: {
          title: "导出任务"
        }
      },
      notifications: {
        daily: {
          morning: "今天有 {{count}} 项任务", evening: "今天还有 {{count}} 项任务未完成",
          due: "{{title}}（今天截止）", tomorrow: "明天截止：{{names}}", ahead: "{{count}} 天后截止：{{names}}",
          allDay: "全天：{{names}}", overdue: "{{count}} 项已逾期", more: "，还有 {{count}} 项",
          comma: "、", separator: "；", untitled: "未命名任务",
        },
        zoneTitle: "时区",
        zoneNow: "现在:{{zone}}",
        repeatTravel: "旅行时的重复任务",
        onceTravel: "一次性任务会跟随你,除非在任务中另有选择。",
        olderTravel: "以前的重复任务按 {{zone}} 计算。",
        zoneOffline: "请联网后再更改此设置。",
        zoneUnknown: "无法获取设备时区。",
        zoneFailed: "保存失败，仍使用之前的选择。",
        zoneChanged: "你现在在另一个时区:{{zone}}。跟随你的任务会显示这里的时间。",
        taskStartingSoonTitle: "任务即将开始：{{title}}",
        deadlineHint: "会在早上的消息中提到。",
        deadlineChoice: { 1: "提前 1 天", 3: "提前 3 天", 7: "提前 1 周", "-1": "不提醒" },
        notify: "通知我", settings: "按设置（{{value}}）", series: "与其他日子相同（{{value}}）",
        defaultLead: "任务开始前（适用于没有单独设置的任务）",
        none: "不通知", atStart: "开始时", other: "其他", before: "提前几分钟",
        minutes: "提前 {{count}} 分钟", hours: "提前 {{count}} 小时", day: "提前 1 天",
        invalid: "请输入 0 到 1440 之间的整数。",
        taskTomorrow: "明天 {{time}} 开始",
        taskStartingSoonBody: "开始时间：{{time}}"
      },
      today: {
        missed: "未完成",
        done: "已完成",
        allDay: "全天任务",
        scheduled: "日程安排",
        overdue: "已逾期",
        noTasks: "当日没有安排任务。",
        addTask: "添加任务",
        goToToday: "回到今天",
        importIcs: "导入 ICS",
        importIcsInput: "导入 ICS 文件",
        importSuccess: "已从 {{name}} 导入 {{count}} 个任务。",
        importSuccessWithSkipped: "已从 {{name}} 导入 {{count}} 个任务，并跳过 {{skipped}} 个暂不支持的条目。",
        importUnknownZones_one: "有 {{count}} 个事件的时区 TaskTide 不认识，请检查它的时间。",
        importUnknownZones_other: "有 {{count}} 个事件的时区 TaskTide 不认识，请检查它们的时间。",
        importEmpty: "{{name}} 中没有可导入的事件。",
        importError: "无法导入 {{name}}。",
        importPartly: "{{name}} 中的部分事件刚刚被删除，因此没有导入。再次选择该文件即可恢复。",
        importNotLoaded: "无法加载你的任务，因此没有导入任何内容。请重试。",
        activeCount: "进行中 {{count}}",
        completedCount: "已完成 {{count}}",
        productivityTitle: "效率统计",
        productivityPitch: "先快速看一下最近的完成节奏。最近 7 天完成 {{completed}} / {{total}}（{{percent}}%）。",
        productivityToday: "所选日期",
        productivityLast7Days: "最近 7 天",
        productivityLast30Days: "最近 30 天",
        viewProductivityDetails: "查看统计与图表",
        hideProductivityDetails: "收起统计与图表",
        statsValue: "完成 {{completed}} / {{total}}（{{percent}}%）",
        productivityTrendTitle: "近 7 天完成趋势",
        productivityTrendHint: "柱形高度表示当天任务量，绿色表示已完成，灰色表示仍未完成。",
        productivityLegendCompleted: "已完成",
        productivityLegendRemaining: "未完成",
        taskMeta: "{{type}} • 优先级 {{priority}}",
        locationLabel: "地点：{{location}}",
        modify: "修改",
        toToday: "移到今天",
        toTomorrow: "移到明天",
        map: "地图",
        previousDay: "前一天",
        nextDay: "后一天",
        exportIcs: "导出 ICS",
        exportDialogTitle: "导出到日历",
        exportFilterLabel: "包含",
        exportAll: "所有任务",
        exportIncomplete: "仅未完成任务",
        exportDateRange: "指定日期范围内的任务",
        exportStartDate: "开始日期",
        exportEndDate: "结束日期",
        exportDownload: "下载 .ics",
        exportDateRangeError: "开始日期不能晚于结束日期。",
        taskTypes: {
          once: "一次",
          daily: "每天",
          weekly: "每周",
          monthly: "每月",
          yearly: "每年"
        }
      },
      week: {
        title: "周视图",
        listView: "列表视图",
        timeGridView: "时间网格",
        todayButton: "今天",
        mobileCreateHint: "在手机上可直接在时间网格中长按一段时间范围，在该时段创建任务，也支持跨到下一天的范围。"
      },
      month: {
        jumpToCurrentMonth: "跳到当前月份",
        moreTasks: "+{{count}} 个更多",
        mobileSwipeHint: "上下滑动切换月份",
        mobileGestureDescription: "向上滑到上个月，向下滑到下个月。",
        desktopHint: "桌面端使用箭头切换",
        scanHint: "按天查看任务密度",
        weekdays: {
          sun: "日",
          mon: "一",
          tue: "二",
          wed: "三",
          thu: "四",
          fri: "五",
          sat: "六"
        }
      },
      reminder: {
        notSaved: "无法保存“{{title}}”。请复制内容以免丢失。",
        copy: "复制标题和备注",
        copied: "已复制！",
        title: "进行中的提醒",
        addReminder: "添加提醒",
        empty: "目前没有进行中的提醒！",
        priority: "优先级：{{value}}",
        modify: "修改",
        createTitle: "创建提醒",
        editTitle: "编辑提醒",
        reminderTitle: "标题",
        notesOptional: "备注（可选）",
        emergencyField: "紧急程度（1=最高，5=最低）"
      },
      note: {
        label: "备注",
        changedElsewhere: "此项目已在其他设备上更改，你的编辑未保存。",
        copyDraft: "复制我的文字",
        copyFailed: "复制失败。请选择下方文字并手动复制。",
        unsaved: "未保存的备注",
        itemRemoved: "已移除", undo: "撤销",
        hint: "**粗体**  *斜体*  ~~删除线~~  :red[颜色]  - 列表  - [ ] 复选框 · red、orange、green、blue、purple、gray",
      },
      toast: {
        taskCreated: "任务已创建",
        taskAlreadyDeleted: "这项任务已被删除。",
        taskUpdated: "任务已更新",
        taskDeleted: "任务已删除",
        taskDone: "任务已完成",
        reminderCreated: "提醒已创建",
        reminderUpdated: "提醒已更新",
        reminderDone: "提醒已完成",
        syllabusDeleted: "所有课程任务已删除。",
        syllabusDeleteFailed: "无法确认课程任务是否已删除。请检查网络后重试。"
      },
      release: {
        toolbar: "更新",
        dialogTitle: "最新更新",
        historyTitle: "更新历史",
        viewHistory: "查看历史",
        latestBadge: "最新",
        releasedOn: "发布时间 {{date}}",
        sections: {
          features: "新功能",
          improvements: "改进",
          fixes: "问题修复"
        }
      },
      help: {
        title: "帮助中心",
        subtitleUser: "了解如何使用这个计划工具、查看常见问答，并把问题提交到管理员审核列表。",
        subtitleAdmin: "了解如何使用这个计划工具、查看常见问答，并查看所有用户提交的问题。",
        previous: "上一步",
        walkthroughStep: "步骤 {{current}} / {{total}}",
        submitSuccess: "你的问题已保存。",
        submitError: "问题发布失败，草稿会保留在输入框中。",
        walkthroughs: {
          "add-with-ai": { title: "用自己的 AI 一次添加或修改多个任务", text: "功能说明：\n借助任意一个你在用的 AI，把写下或说出的想法变成新任务，或用来调整计划。\n\n使用方法：\n1. 在「计划」中点「用 AI 添加或修改」，再选「其他内容」。\n2. 用自己的话写下想法。如果要修改、完成或删除已有的任务，请勾选「让 AI 看到我未完成的任务」，再点「下一步」。\n3. 点「复制」，把文字粘贴给你的 AI，再复制它的完整回答。\n4. 回到这里，点「我有回答了」，粘贴后点「检查回答」。\n5. 检查列表。修改会先显示旧内容，再显示新内容。不需要的可以取消勾选，点开新任务或有修改的任务可以编辑，最后确认。\n6. 如果会删除任务，第二个窗口会列出它们并再次询问。\n\n如果你在「设置」中保存了自己的 Claude API 密钥，第 2 步可以直接点「问 Claude」，不用点「下一步」。列表会自动打开，跳过第 3 步和第 4 步。\n\n确认之前不会改动任何任务。确认的更改也会用来训练 TaskTide 自己的 AI：按钮上方会有提示，不想参与时点旁边的「不参与训练」。想从提醒开始，可以点提醒上的「添加到计划」。" },
          "quick-capture": { title: "在计划中添加任务", text: "功能说明：\n几秒钟就能记下一项任务。\n\n使用方法：\n1. 打开「计划」。\n2. 需要日期时，先选「今天」「明天」「下周」或「选择日期」。\n3. 在顶部的输入框输入任务，按回车或点「添加」。\n4. 想直接加到某个部分，请用该部分名称旁的 +。" },
          "choose-routines": { title: "选择哪些重复任务需要勾选", text: "功能说明：\n选择每次做完后需要勾选的任务。\n\n使用方法：\n1. 打开「设置」，找到「需要勾选的任务」。\n2. 点「查看重复任务」。上课可以保持关闭，交房租等必须完成的事请打开开关。\n3. 点「确认」。" },
          "tick-undo": { title: "完成任务和撤销", text: "功能说明：\n点一下即可完成任务。\n\n使用方法：\n1. 在「计划」或日视图中，点击任务旁的方框。\n2. 想恢复时，五秒内点提示中的「撤销」。\n3. 当天晚些时候想恢复，可在「计划」中打开「今天已完成」，再取消勾选。\n\n没有日期的长期目标没有方框。请在「计划」中展开它，点「标记为已实现」。" },
          "add-step": { title: "为大任务添加步骤", text: "功能说明：\n把小任务关联到大任务，比如把「申请学校」放到「读硕士」下面。\n\n使用方法：\n1. 在「计划」中展开「近期计划」或「长期方向」。\n2. 点大任务右侧的箭头，展开它。\n3. 在「添加步骤」中输入步骤。需要日期时，先选日期。\n4. 按回车或点「添加」。收起大任务后，会显示它的下一步。\n\n已有的任务也可以关联：点「编辑」，在「属于哪个大任务」中选择。" },
          "group-import": { title: "把导入的作业放在一起", text: "功能说明：\n把一次导入的作业和考试放到同一个大任务下。\n\n使用方法：\n1. 在日视图或「设置」中，点「导入 ICS」或「导入课程大纲」。\n2. 询问大任务时，选「新建一个」并输入名称，例如「CPSC 340 作业」。也可以选一个已有的。\n3. 完成导入。在「计划」中展开这个大任务，就能看到其中的全部内容。\n\n上课等重复任务不包括在内。" },
          "restore-deleted": { title: "找回已删除的任务", text: "功能说明：\n恢复不小心删除的任务。\n\n使用方法：\n1. 刚删除时，点提示中的「撤销」。\n2. 提示消失后，打开「设置」中的「最近删除」。这里会列出一小时内删除的任务和剩余时间。\n3. 点任务旁的「恢复」。要找回一起删除的全部任务，请点「恢复全部」。\n\n超过一小时后，点那里的「询问管理员」，写上任务名称并发送。管理员在 30 天内都可以帮您恢复。" },
          "travel-time": {
            title: "选择旅行时任务的时间怎么变",
            text: "作用：\n有开始时间的一次性任务会跟随你。在温哥华安排的下午 2 点通话，夏天在多伦多会显示为下午 5 点，因为是同一时刻。重复任务会保持原来的钟点，所以早上 8 点吃药还是早上 8 点。\n\n只改一个任务：\n1. 打开任务，选择「编辑」。\n2. 在「旅行时」中选择「跟随我的时区」或「保持原来的钟点」。\n3. 点击「保存」。\n\n改所有重复任务：\n1. 打开「设置」，找到「时区」。\n2. 选择「跟随我的时区」。你随时可以改回来。"
          },
          "notify-me": {
            title: "选择任务何时通知你",
            text: "作用：\n在任务开始前通知你，提前多久由你决定。默认提前 15 分钟。\n\n只改一个任务：\n1. 打开任务，选择「编辑」。\n2. 在「通知我」中选择时间，或选择「不通知」。想自己输入分钟数，请选「其他」。任务有开始时间才会显示「通知我」。\n3. 点击「保存」。\n\n改所有没有单独设置的任务：\n1. 打开「设置」，找到「通知」。\n2. 在「任务开始前」中修改时间。\n\n想在哪些设备上收到通知，就要在哪些设备上开启。"
          },
          "daily-messages": {
            title: "设置早上和傍晚的消息",
            text: "作用：\n早上的消息会列出今天的任务和临近的截止日期，傍晚的消息会列出今天还没完成的任务。没有内容时不会发送。\n\n使用方法：\n1. 打开「设置」，找到「通知」。\n2. 在「早上的消息」或「傍晚的消息」旁选择时间，也可以把它关掉。\n\n设置截止日期提醒：\n1. 打开任务，选择「编辑」。\n2. 在「截止日期提醒」中选择提前 1 天、3 天或 1 周，或选择「不提醒」。"
          },
          "move-item": { title: "把任务移到别的日期或部分", text: "功能说明：\n把任务移到别的日期或部分。\n\n使用方法：\n1. 在「计划」中，点任务右侧的箭头打开详情。\n2. 选择「移到」。\n3. 选择日期。想去掉日期，请选「不限日期」「近期计划」或「长期方向」。有截止日期的任务请选「不安排日期」。\n4. 改变主意时，点提示中的「撤销」。\n\n重复任务显示的是「跳过这一次」，只会去掉那一天。" },
          styleNote: {
            question: "设置备注样式",
            title: "设置备注样式",
            text: "功能说明：\n在卡片上突出备注中的重点。\n\n使用方法：\n1. 在任务或提醒卡片上点「修改」，在「计划」中点「编辑」。\n2. 在备注中输入 **带证件**，另起一行输入 - [ ] 带铅笔。\n3. 保存即可看到粗体文字和复选框。",
          },
          editNoteInPlace: {
            question: "在卡片上编辑备注",
            title: "在卡片上编辑备注",
            text: "功能说明：\n查看当天安排时可直接修改备注。\n\n使用方法：\n1. 双击日视图或提醒卡片上的备注，也可以双击「计划」中任务详情里的备注。\n2. 修改文字和样式标记。\n3. 点击页面上的其他位置保存，或按 Esc 取消。切换窗口会保留正在编辑的内容。重复任务可选择「只改这一天」或「整个系列」。",
          },
          title: "快捷演示",
          open: "打开",
          mediaPlaceholderTitle: "GIF 占位区域",
          mediaPlaceholderBody: "把你的演示 GIF 放到这个路径后，就会替换当前占位区域。",
          addTaskBrowser: {
            question: "在电脑上从日视图添加任务",
            title: "在电脑上从日视图添加任务",
            text: "1. 打开「日历」，选择「日」。\n2. 点击「添加任务」。\n3. 输入任务名称。\n4. 按需设置日期、开始时间和结束时间。\n5. 点击「添加」。"
          },
          quickAddWeekBrowser: {
            question: "在电脑上从周视图快速添加任务",
            title: "在电脑上从周视图快速添加任务",
            text: "1. 打开「日历」，选择「周」。\n2. 点击想要日期下方的空白处。\n3. 点击「添加任务」。打开的表单会自动填入那一天。\n4. 输入任务名称，按需填写开始和结束时间。\n5. 点击「添加」。"
          },
          copyReminder: {
            question: "如何复制提醒？",
            title: "复制提醒的标题和备注",
            text: "功能说明：\n一起复制标题和备注。\n\n使用方法：\n1. 打开「提醒」。\n2. 点击「修改」左侧的复制图标。绿色对勾表示复制成功。\n3. 粘贴到消息或清单中。"
          },
          mobileBottomNavigation: {
            question: "在手机端切换 TaskTide 页面",
            title: "在手机端切换 TaskTide 页面",
            text: "功能说明：\n底部的导航栏可以打开所有主要页面：计划、日历、提醒、统计、帮助和设置。\n\n使用方法：\n1. 点击名称打开对应页面。\n2. 在「日历」中，用顶部的「日」「周」「月」切换视图。\n3. 切换语言、安装 TaskTide 或退出登录，请打开「设置」。"
          },
          addTaskWeekMobile: {
            question: "在手机上从周视图添加任务",
            title: "在手机上从周视图添加任务",
            text: "1. 打开「日历」，选择「周」，再选「时间网格」。\n2. 长按目标日期下方想要的时间格。\n3. 在弹出的表单中输入任务名称。\n4. 按需调整时间或日期。\n5. 点击「添加」。"
          },
          taskMap: {
            question: "从任务中打开地图",
            title: "从任务中打开地图",
            text: "1. 打开任务进行编辑，在「地点」中输入地址或地点名称。\n2. 在「地图提供商」中选择 Google、Apple 或百度，然后保存。\n3. 在日视图中，点任务卡片上的「地图」。在「计划」中，点任务右侧的箭头，再点地点。"
          },
          openWebAppPc: {
            question: "在桌面端把计划器作为网页应用打开",
            title: "在桌面端把计划器作为网页应用打开",
            text: "Chrome 或 Edge：\n1. 打开「设置」，在「安装应用」中点「安装 TaskTide」。\n2. 浏览器弹出提示时，点击「安装」。\n3. TaskTide 以独立窗口打开，并出现在任务栏或开始菜单中。\n\n其他浏览器：\n1. 打开浏览器菜单（右上角的 ⋮ 或 ≡）。\n2. 找到「安装 TaskTide」或「添加到应用」。\n3. 点击并确认。"
          },
          resetNotificationsPc: {
            question: "开启或关闭通知",
            title: "开启或关闭通知",
            text: "开启通知：\n1. 打开「设置」，找到「通知」。\n2. 打开「在这台设备上」。\n3. 浏览器请求权限时，点击「允许」。\n\n关闭通知：\n1. 关闭「在这台设备上」。在你重新打开之前，它会一直保持关闭。\n\n如果通知被阻止：\n1. 点击浏览器地址栏中的锁形或信息图标。\n2. 找到「通知」并将其改为「允许」。\n3. 回到 TaskTide 的「设置」，打开「在这台设备上」。"
          },
          exportIcs: {
            question: "将任务导出为日历文件（.ics）",
            title: "将任务导出为日历文件（.ics）",
            text: "1. 打开「设置」。\n2. 点击「导出 ICS」。\n3. 选择要包含的任务：全部任务、仅未完成任务，或指定日期范围。\n4. 点击「下载 .ics」。\n5. 用 Apple 日历、Google 日历、Outlook 或任何支持 ICS 格式的应用打开下载的文件。"
          },
          addYourEmail: {
            question: "添加邮箱",
            title: "添加邮箱",
            text: "功能说明：\n管理员可以通过邮件向你发送消息。忘记密码时，也需要用保存的邮箱来重置。\n\n使用方法：\n1. 打开「设置」，找到「邮件通知」。\n2. 输入邮箱地址。\n3. 如果改了邮箱地址，请输入当前密码。\n4. 想收到消息时，开启「接收邮件通知」。\n5. 点击「保存」。"
          },
          switchAccounts: {
            question: "切换账号",
            title: "切换账号",
            text: "功能说明：\n「切换账号」支持保存多个账号，首次登录后即可一键切换，无需再次输入密码。\n\n使用方法：\n1. 打开「设置」。\n2. 点击「切换账号」或「添加账号」。\n3. 添加新账号：展开「添加其他账号」，输入账号密码，点击「添加并留在当前账号」。\n4. 切换账号：点击已保存账号的标签即可立即切换。\n5. 从这台设备移除账号：点击标签上的垃圾桶。已和你的账号相互关联的账号，下次打开 TaskTide 时可能会再次出现。"
          },
          changePassword: {
            question: "修改密码",
            title: "修改密码",
            text: "功能说明：\n「修改密码」会在确认当前密码后更新你的登录密码。其他设备会退出登录，关联的账号会解除关联。这台设备保持登录。\n\n使用方法：\n1. 打开「设置」。\n2. 展开「修改密码」。\n3. 输入当前密码。\n4. 输入并确认新密码。\n5. 点击「更新密码」。"
          },
          aiKey: {
            question: "保存自己的 Claude API 密钥",
            title: "保存自己的 Claude API 密钥",
            text: "功能说明：\n有了自己的密钥，TaskTide 可以替你问 Claude，不用再复制和粘贴。没有密钥也可以：复制和粘贴一直免费。\n\n使用方法：\n1. 打开「设置」，找到「你的 AI 密钥」。\n2. 点击链接，在 Anthropic 创建一个密钥，并在那里设置消费上限。\n3. 粘贴密钥，点击「保存」。TaskTide 会用一条很短的消息检查它。\n4. 在「计划」中点「用 AI 添加或修改」，再选「其他内容」。写下想法，点「问 Claude」。\n5. 随时可以在「设置」中测试、更换或删除密钥。"
          },
          settingsImportExport: {
            question: "从设置导入或导出任务",
            title: "从设置导入或导出任务",
            text: "功能说明：\n「设置」集中提供日历导入和导出工具。\n\n使用方法：\n1. 打开「设置」。\n2. 使用「导入 ICS」导入日历文件。\n3. 使用「导出 ICS」下载任务，再导入日历应用。\n4. 使用「导入课程大纲」把课程大纲变成任务。"
          },
          forgotPasswordFlow: {
            question: "忘记密码流程",
            title: "忘记密码流程",
            text: "功能说明：\n忘记密码时，会把重置链接发送到你账号中保存的邮箱。\n\n使用方法：\n1. 打开登录页面。\n2. 点击「忘记密码？」。\n3. 输入邮箱地址。\n4. 打开邮件中的重置链接。\n5. 设置新密码。"
          },
          syllabusAutoClarify: {
            question: "通过 AI 澄清信息后导入课程大纲",
            title: "通过 AI 澄清信息后导入课程大纲",
            text: "功能说明：\n把课程大纲变成任务，有不清楚的地方会先问你。\n\n使用方法：\n1. 在「计划」中点「用 AI 添加或修改」，再选课程大纲。在日视图中，点「导入课程大纲」。\n2. 粘贴文字或添加文件，点「下一步」，再选「用你自己的 Claude 密钥分析」。这需要先在「设置」中添加自己的密钥。没有密钥时，请选「复制提示词到我的 AI」。\n3. 知道的话，请填写你的班号和每周的课，这样就不会导入其他班的课。其他内容按需填写，再点「下一步」。\n4. 这里会显示要发送的全部文字，以及用哪个密钥付费。点「发送给 Claude」。\n5. 如果出现问题，回答你知道的，再点「分析」。也可以留空。\n6. 检查任务，再加入计划。如果有内容无法读取，列表上方会显示它的名称。"
          }
        },
        taskNotifications: {
          title: "任务通知",
          body: "TaskTide 可以在任务即将开始时通知你，并每天提醒你有哪些任务，即使它已关闭也能收到。每台设备都可以在「设置」中单独选择。",
          open: "打开通知设置"
        },
        guides: {
          title: "网站使用说明",
          step0: "TaskTide 把要做的事都放在一处，从今天的杂事到几年后的目标都可以。「计划」是首页。在顶部的输入框输入任务，按回车即可添加。任务不一定要有日期，也可以先选今天、明天、下周或其他日期。想法很多时，可以点「用 AI 添加或修改」，一次全部说出来。",
          step1: "「计划」分为三个部分。「接下来」显示今天的任务、逾期的任务、没有日期的任务和未来几天的任务。「近期计划」是 7 到 90 天后的任务。「长期方向」是更远的事，比如人生目标。点击名称可以展开或收起，点旁边的 + 可以直接添加到那个部分。目标比较大时，可以为它添加小步骤，它会显示下一步是什么、还有多久。新建的重复任务（例如课程）默认只显示在日历上。如果需要勾选，请打开「我需要勾选完成」。「计划」用一行汇总今天不用勾选的安排。",
          step2: "做完一件事，就勾选它的方框。任务会离开列表，五秒内可以撤销。当天之内，也可以在「今天已完成」中重新打开它。点任务右侧的箭头，可以查看备注、编辑，或移到别的日期。编辑时还可以设置截止日期，也就是最晚要完成的那一天。不小心删错了，可以点「撤销」，或在一小时内到「设置」的「最近删除」中恢复。",
          step3: "想按时间安排一周，请打开「日历」，用顶部的「日」「周」「月」切换。在电脑的周视图中，先点某一天，再点「添加任务」；在手机上，选择「时间网格」，再长按想要的时间。在周视图或月视图中选择日期，可以打开那一天。导入日历文件或课程大纲，请用日视图中的按钮。课程大纲也可以在「计划」中导入。可以把其中的作业和考试都放到一个大任务下，让「计划」保持简洁。到其他时区后，一次性任务会自动显示正确的当地时间。",
          step4: "「提醒」适合记录需要一直看得到、直到完成的事。点击「修改」左侧的复制按钮，可以复制标题和备注；点「添加到计划」可以把它变成任务。备注和标题都可以加粗和变色。在电脑上，双击日视图或提醒卡片编辑备注。",
          step5Desktop: "用左侧边栏切换计划、日历、提醒、统计、帮助和设置。「日历」会打开这台设备上次使用的视图。",
          step5Mobile: "用底部的导航栏切换计划、日历、提醒、统计、帮助和设置。「日历」会打开这台设备上次使用的视图。",
          step6Desktop: "在「设置」中可以切换语言、安装 TaskTide、导入或导出任务、修改密码、切换账号，或添加邮箱。想收到通知，请在「通知」中打开「在这台设备上」。之后早上的消息会列出今天的任务，傍晚的消息会列出还没完成的任务。",
          step6Mobile: "在「设置」中可以切换语言、安装 TaskTide、导入或导出任务、修改密码、切换账号，或添加邮箱。想收到通知，请在「通知」中打开「在这台设备上」。之后早上的消息会列出今天的任务，傍晚的消息会列出还没完成的任务。",
          step7Desktop: "断网时可以继续使用。只要在这台设备上联网用过 TaskTide，「计划」、日视图和「提醒」离线也能打开，任务和提醒的更改会在重新联网后保存。周视图等其他页面，联网打开过一次后离线也能用。打开「更新」可以查看最近的变化。",
          step7Mobile: "断网时可以继续使用。只要在这台设备上联网用过 TaskTide，「计划」、日视图和「提醒」离线也能打开，任务和提醒的更改会在重新联网后保存。周视图等其他页面，联网打开过一次后离线也能用。打开「更新」可以查看最近的变化。"
        },
        faq: {
          "whereDay": { question: "原来的今天页面去哪了？", answer: "首页现在是「计划」，「接下来」最先显示今天的任务。原来的今天页面现在叫日视图：打开「日历」，选择「日」。「日历」会打开这台设备上次使用的视图。" },
          "whyMove": { question: "为什么任务自己换了位置？", answer: "有日期的任务会随着时间自动靠近。「近期计划」中的任务，离日期还有六天时会移到「接下来」。既没有日期也没有截止日期的任务会留在你放的位置。" },
          "oldTasks": { question: "很久以前的任务在哪里？", answer: "逾期超过 30 天的一次性任务在「计划」的「很久前未完成」中，位于「接下来」靠下的位置。可以逐项勾选、移动或删除。「全部清除」会删除其中所有任务，删除前会先询问，五秒内还可以点提示中的「撤销」。" },
          noteStyles: {
            question: "备注和标题支持哪些文字样式？",
            answer: "标题和备注均支持 **粗体**、*斜体*、~~删除线~~ 和 :red[文字]。颜色名可用 red、orange、green、blue、purple、gray。每种样式必须在同一行开始并结束。\n仅备注支持 [课程网站](https://example.org) 或直接输入 https://example.org。行首输入 - 阅读 或 * 阅读 可创建项目符号，输入 - [ ] 带证件 可创建复选框。勾选后会移除整行，五秒内可点「撤销」恢复。\n在电脑卡片编辑器中选中文字，按 Ctrl+B 或 Cmd+B 加粗，按 Ctrl+I 或 Cmd+I 设为斜体。其他格式按原样显示。",
          },
          noteBoldColor: {
            question: "怎样让文字加粗或变色？",
            answer: "输入 **考试** 或 :blue[考试]，然后保存。全部标记见「备注和标题支持哪些文字样式？」。",
          },
          notePhone: {
            question: "为什么手机上不能双击编辑备注？",
            answer: "在触屏上，点卡片上的「修改」或「计划」中的「编辑」即可编辑备注。使用电脑鼠标或触控板时可以双击编辑。",
          },
          noteRemoved: {
            question: "我勾选的清单项去哪了？",
            answer: "点击方框，或在方框获得焦点时按空格键，即可移除整行。在电脑上双击该项文字可编辑备注。五秒内点击提示中的「撤销」即可恢复。",
          },
          title: "常见问答",
          q1: {
            question: "任务的重复设置怎么用？",
            answer: "先选开始日期，再选择重复方式。你可以设为一次、每天、每周、每月或每年，也可以设置间隔（例如每 2 周）和最后一天。新建的重复任务，包括导入的课程，默认不用勾选。需要时可打开「我需要勾选完成」。"
          },
          q2: {
            question: "提醒和任务有什么不同？",
            answer: "任务可以设置日期、时间和重复，会显示在「计划」和「日历」中。提醒是会一直显示的简短备忘。完成提醒后，它会从进行中列表移除，并显示完成提示。"
          },
          reminderDevices: {
            question: "我在两台设备上改了同一条提醒，会保留哪一个？",
            answer: "保留较晚的那次更改，并以整条提醒为准。离线时的更改按你修改的时间计算，而不是发送的时间。例如，你先离线编辑了一条提醒，之后在另一台设备上把它标为完成，它就会保持完成。"
          },
          copyReminder: {
            question: "提醒上的复制按钮会复制什么？",
            answer: "先复制标题，空一行后按原样复制备注，包括所有样式标记。如果备注为空或只有空白字符，就只复制标题。"
          },
          q3: {
            question: "为什么结束时间必须有效？",
            answer: "如果设置结束时间，它必须和开始时间一样晚或更晚。"
          },
          q4: {
            question: "谁可以看到提交的问题？",
            answer: "普通用户只会看到自己的问题。管理员可以看到所有问题，也可以删除问题。"
          },
          q5: {
            question: "在周视图中点击会怎样？",
            answer: "点击顶部的日期可以打开那一天。在电脑上，先点某一天下方的空白处，再点「添加任务」。在手机上，先切换到「时间网格」，再长按想要的时间范围来添加任务。"
          },
          q6: {
            question: "移动设备上的布局会怎样变化？",
            answer: "手机端会使用标签平均分布的底部导航、触控更方便的页面、必要时可横向滚动的周视图，以及全屏表单。"
          },
          q7: {
            question: "如果保存请求失败会怎样？",
            answer: "任务和提醒的更改会继续显示，重新联网后保存。如果提醒完全无法保存（例如浏览器的存储空间已满），TaskTide 会告诉你，并让你复制内容。如果帮助问题发送失败，草稿会保留在输入框中。"
          },
          q8: {
            question: "我可以在登录前切换语言吗？",
            answer: "可以。点登录页上的「English」或「中文」按钮即可。"
          },
          q9: {
            question: "修改重复任务的一天时会发生什么？",
            answer: "应用会问你是只改这一天，还是改整个重复系列。"
          },
          q10: {
            question: "浏览器的任务通知会一直占用越来越多的存储吗？",
            answer: "不会。旧的通知记录会自动清理。"
          },
          q12: {
            question: "怎样才能在手机和电脑上都收到任务通知？",
            answer: "桌面端：\n1. 打开「设置」，找到「通知」。\n2. 打开「在这台设备上」。\n3. 如果浏览器询问，请允许通知。\n\niPhone 或 iPad：\n1. 先把 TaskTide 加入主屏幕。\n2. 从主屏幕打开 TaskTide。\n3. 打开「设置」，在「通知」中打开「在这台设备上」。\n4. 如果需要，到 设置 > 通知 > TaskTide 检查。\n5. 确认通知已开启。\n\nAndroid：\n1. 如果浏览器支持，先安装 TaskTide。\n2. 打开 TaskTide。\n3. 打开「设置」，在「通知」中打开「在这台设备上」。\n4. 如果需要，到 设置 > 应用 > TaskTide 或你的浏览器 > 通知 检查。\n5. 确认通知已开启。\n\n完成后，即使 TaskTide 关闭，也能收到任务开始提醒和每日任务提醒。想在哪些设备上收到通知，就在哪些设备上各设置一次。"
          },
          timeZone: {
            question: "旅行时哪些任务的时间会变？",
            answer: "有开始时间的一次性任务会显示你所在地的时间，你不用自己换算。任务的实际时刻不变，通知也会在同一时刻发送。重复任务只有在选择「跟随我的时区」后才会这样，可以在任务中选，也可以在「设置」中为所有重复任务选。TaskTide 使用手机或电脑的时区。如果那里设置错了，这里也会错。\n\n以下任务保持原来的钟点：\n- 其他重复任务。\n- 没有开始时间的任务。\n- 选择了「保持原来的钟点」的任务。从课程大纲导入的考试等一次性事件默认使用这个选项。\n- 在有这个功能之前创建的一次性任务。改一次日期或时间后，它们也会跟随你。\n\n如果重复任务因此跨过午夜，它会显示在你所在地的那一天。编辑时显示的是任务自己时区的时间，下面会写出这里的时间。\n\n坐飞机到达后，请打开一次 TaskTide，这样通知中会显示新的当地时间。"
          },
          noNotice: {
            question: "为什么任务开始前没有收到通知？",
            answer: "请检查以下几点：\n- 任务要有开始时间。\n- 任务的「通知我」不能是「不通知」。如果显示「按设置」，请查看「设置」中的「通知」。\n- 已完成的任务不会发通知。不需要勾选的重复任务会通知你。\n- 添加任务时，如果通知时间已经过了，就不会再发。例如下午 1:50 才添加一个 2:00 开始、提前 15 分钟通知的任务。\n- 这台设备要开启通知。"
          },
          noDaily: {
            question: "为什么没有收到早上或傍晚的消息？",
            answer: "通常是因为没有需要通知的内容：\n- 今天有任务、有全天活动，或有需要提醒的截止日期时，才会发早上的消息。只有逾期任务时不会发送。\n- 今天还有任务没完成时，才会发傍晚的消息。\n- 不需要勾选的重复任务不计算在内。\n\n另外请查看「设置」中的「通知」：这条消息要打开，这台设备也要开启通知。"
          },
          signedOut: {
            question: "为什么提示我已退出登录？",
            answer: "可能是你在另一台设备上修改或重置了密码，也可能是登录已过期。你的任务仍然显示在这台设备上，还没有发送的改动也会保留。点击「重新登录」，用同一个账号登录，这些改动就会发送。其他账号看不到这些内容。"
          },
          linkedAfterPassword: {
            question: "修改密码后，关联的账号去哪了？",
            answer: "新密码会解除你的账号与其他账号的关联，避免知道旧密码的人继续使用。可以在「设置」的「添加账号」中重新添加。如果你怀疑有人知道你的密码，请先修改所有关联账号的密码，再重新关联。"
          },
          aiKeySafe: {
            question: "API 密钥放在 TaskTide 安全吗？谁能使用它？",
            answer: "TaskTide 会加密保存密钥，之后只显示最后四位。登录你的账号或关联账号的人可以通过 TaskTide 使用密钥，但看不到它。为了安全，请在 Anthropic 设置消费上限。"
          },
          aiKeyCost: {
            question: "我已经付费使用 Claude，为什么还需要密钥？",
            answer: "Claude 套餐和 API 密钥是两回事。除非你的套餐包含 API 额度，否则 Anthropic 会按使用量对密钥收费。点击「保存」或「测试」时的检查费用远低于一美分。问一次 Claude 通常要几美分，任务列表很长时会更多。再次打开同一个回答不收费。"
          },
          sharedDevice: {
            question: "多人共用的设备会收到谁的通知？",
            answer: "只会收到当前登录账号的通知。退出登录后，这台设备不会再收到你的通知。如果在某台设备上关闭了通知，所有账号在那里都会保持关闭。"
          },
          q13: {
            question: "怎么安装移动端网页应用？",
            answer: "iPhone 或 iPad：\n1. 用 Safari 打开 TaskTide。\n2. 点分享。\n3. 点“添加到主屏幕”。\n4. 确认 TaskTide 应用名称。\n5. 从主屏幕打开 TaskTide。\n\nAndroid：\n1. 用 Chrome、Edge 或其他支持的浏览器打开 TaskTide。\n2. 打开浏览器菜单。\n3. 点“安装应用”或“添加到主屏幕”。\n4. 确认 TaskTide。\n5. 从主屏幕或应用列表打开 TaskTide。"
          },
          q14: {
            question: "不同浏览器安装后的移动网页应用效果一样吗？",
            answer: "不完全一样。\n\niPhone 和 iPad：\n- Safari 的支持最好。\n\nAndroid：\n- Chrome 和 Edge 通常最完整。\n- 其他浏览器会因设备和版本不同而有差异。\n\n如果没有看到安装或通知选项，iPhone/iPad 请优先试 Safari，Android 请优先试 Chrome 或 Edge。"
          },
          q16: {
            question: "可以离线使用 TaskTide 吗？",
            answer: "可以。只要在这台设备上登录并联网打开过一次即可，不必安装。离线时可以查看、添加、编辑和完成任务与提醒，也可以删除任务，重新联网后会保存更改。导入和设置需要联网。"
          },
          q17: {
            question: "可以跳过或重看应用引导吗？",
            answer: "点「跳过」即可结束。「日历」和「帮助」两步没有「跳过」，打开所指的页面就会继续。引导只在每个浏览器上为新用户显示一次，不能重看。其中的内容在帮助中心里都有说明。"
          },
          q11: {
            question: "ICS 导入功能支持什么？",
            answer: "在日视图或「设置」中点「导入 ICS」，可以把日历事件变成任务。支持标题、备注、地点、定时事件、跨天事件和常见重复规则。文件中有一次性事件时，可以把它们都放到一个大任务下。再次导入同一个文件会保留你设置的截止日期和大任务，除非你另选一个。\n\n来自其他时区的事件会显示你所在地的正确时间。没有时区的事件保持文件中的时间。再次导入时，你在「旅行时」中的选择会保留。如果 TaskTide 不认识某个时区，导入后会提示你，请检查那些时间。"
          },
          q18: {
            question: "如何把任务导出到日历应用？",
            answer: "在「设置」点击「导出 ICS」，选择导出所有任务、仅未完成任务或指定日期范围内的任务，然后点击「下载 .ics」。用 Apple 日历、Google 日历、Outlook 或任何支持 ICS 格式的应用打开下载的文件即可。跟随时区的任务在那里也会显示正确的时间。"
          },
          q19: {
            question: "统计页面显示什么？",
            answer: "统计页面展示你过去 30 天的任务活动情况，包括已完成、已创建和逾期的任务数量，以及整体完成率，并与前 30 天进行对比。页面还包含每日趋势柱状图、行为洞察，以及一周中效率最高和最低的日期。不用勾选的任务不计入统计，但更改设置前已经勾选的记录仍然计入。"
          },
          q20: {
            question: "课程大纲导入功能是如何工作的？",
            answer: "在日视图中点「导入课程大纲」，或在「计划」中从「用 AI 添加或修改」开始。粘贴文字，或添加 PDF、CSV、DOCX 文件。然后选择一种方式：\n- 复制提示词到我的 AI：TaskTide 会写好一段文字，你粘贴给任意 AI，再把回答粘贴回来。TaskTide 不会发送任何内容。\n- 用你自己的 Claude 密钥分析：在你同意后，课程大纲、你的要求和你的回答会发送给 Claude。这需要你自己的 Claude API 密钥，Anthropic 最多收取两次请求的费用。如果在加入任务之前关闭了窗口，24 小时内可以继续，不会再次收费。\n两种方式都会先问你的班号、每周的课、需要提前几天准备，以及要跳过什么，全部可以不填。最后会列出每个任务。修改或去掉不合适的，再把其余的加入计划。"
          },
          q21: {
            question: "在哪里查看最近更新？",
            answer: "打开「更新」可以阅读 TaskTide 最近的变化。帮助中心也会随着新流程更新，所以当新功能改变规划、管理或完成任务的方式时，可以回到这里重新查看说明。"
          },
          q22: {
            question: "为什么会看到离线页面提示？",
            answer: "有些页面会在你第一次打开时才加载。如果你离线时打开一个还没在这台设备上加载过的页面，TaskTide 会显示提示，而不是空白页面。重新联网后先打开一次该页面，以后访问会更顺畅。"
          },
          q23: {
            question: "语言切换在哪里？",
            answer: "打开「设置」，在「语言」区域可在 English 和 中文 之间切换。"
          },
          q24: {
            question: "安装按钮在哪里？",
            answer: "打开「设置」，使用「安装应用」安装 TaskTide，或查看适合当前设备的手动安装步骤。"
          },
          q25: {
            question: "如何重置密码？",
            answer: "在登录页面点击「忘记密码？」，输入邮箱，然后打开邮件中的重置链接并设置新密码。"
          },
          q26: {
            question: "邮件通知是什么？",
            answer: "这是管理员发送的消息，例如应用的新变化。TaskTide 不会为某个任务单独发邮件。在「设置」中添加邮箱，开启「接收邮件通知」，然后保存。忘记密码时，也需要用保存的邮箱来重置。"
          },
          q27: {
            question: "如何添加或更换头像？",
            answer: "进入「设置」→「账号」，点击头像圆圈上的相机图标即可上传图片。点击「移除头像」可恢复显示首字母。头像将在整个应用中显示在您的名字旁边。"
          },
          q28: {
            question: "逾期任务是什么？它们显示在哪里？",
            answer: "需要勾选的一次性任务到了最后一天仍未完成，次日就会逾期。它会显示在「计划」的「已逾期」中，也会显示在日视图中今天的顶部。超过 30 天后，「计划」会将它列在「很久前未完成」中。「计划」还会显示过去 30 天内最近一次错过的重复任务，每项最多显示一行。"
          },
          q29: {
            question: "TaskTide 会自动删除旧任务吗？",
            answer: "已完成的任务会在完成 30 天后移除。删除任务后，五秒内可以点提示中的「撤销」，一小时内也可以在「设置」的「最近删除」中恢复；删除 30 天后会彻底移除。不用勾选的一次性任务在最后一天过后保留 30 天。需要勾选但未完成的任务会保留。重复任务会保留到您删除为止，但各天的勾选、跳过和修改记录只保留 30 天。"
          },
          q30: {
            question: "为什么我的课没有勾选框？",
            answer: "新建的重复任务和导入的课程默认不用勾选。如果想在每次下课后勾选，请打开「设置」中的「需要勾选的任务」，打开这门课的开关。"
          },
          q31: {
            question: "为什么重复任务会显示在「已逾期」中？",
            answer: "这项任务需要勾选，而您错过了最近一次安排，距今不超过 30 天。「计划」只显示一行。勾选可完成那一天，也可以跳过那一次。下次要做时，会显示当天的任务。"
          },
          q32: {
            question: "日历里的红色边框和灰色任务是什么意思？",
            answer: "红框表示最近 30 天错过的任务。灰色带勾表示已经完成；一次性任务完成后会先隐藏，过了最后一天才显示。灰色不带勾表示不用勾选，或者一次性任务已经逾期超过 30 天。"
          },
          q33: {
            question: "为什么以前的预约不见了？",
            answer: "不用勾选的一次性预约会在最后一天过后 30 天移除。重复预约只隐藏超过 30 天的旧日期，以后的安排仍在日历上。"
          },
          q34: {
            question: "导入的作业去哪了？",
            answer: "如果把作业放到了大任务下，请在「计划」中展开那个大任务，就能看到全部作业。离日期还有六天时，作业也会在「接下来」中单独显示一行，并标明属于哪个大任务。有日期的作业在「日历」中也能看到。"
          },
          q35: {
            question: "完成或删除大任务后，它的步骤会怎样？",
            answer: "步骤会作为普通任务留在「计划」中。重新打开大任务后，它们会回到它下面。删除整个课程大纲则不同：那次导入的所有内容都会删除，包括导入时新建的大任务。点提示中的「撤销」可以全部恢复。"
          },
          q36: {
            question: "日期和截止日期有什么区别？",
            answer: "日期是你打算做这件事的那一天，截止日期是最晚要完成的那一天。可以只设一个、两个都设，或者都不设。只有截止日期的任务，会按截止日期排在「计划」中，不会出现在「日历」里。重复任务没有截止日期。"
          },
          q37: {
            question: "为什么不能把任务移到截止日期之后？",
            answer: "TaskTide 不会自动更改截止日期。请点提示中的「编辑」，修改或清除截止日期后再移动。同样，再次导入日历时，如果某个任务的新日期晚于你设的截止日期，它会保持原样，提示会说明是哪些任务或有几个。"
          },
          q39: {
            question: "不小心删除了任务，怎么找回？",
            answer: "点提示中的「撤销」。如果提示已经消失，请打开「设置」中的「最近删除」。一小时内，可以恢复单个任务，也可以恢复一起删除的全部任务。任务会恢复原样，备注和勾选记录都在。恢复需要联网。重复任务的某一天不会列在那里，只能用「撤销」恢复。"
          },
          q40: {
            question: "任务删除已超过一小时，还能找回吗？",
            answer: "可以。任务会保留 30 天，但只有管理员能恢复。请打开「设置」中的「最近删除」，点「询问管理员」。问题的开头已经写好，补上任务名称后发送即可。管理员不会收到通知，所以可能需要等一段时间。"
          },
          q41: {
            question: "为什么任务删除超过一小时后，仍在「最近删除」中？",
            answer: "您可能是在没有网络时删除的。TaskTide 收到删除操作后才开始计时，所以您至少有一小时可以恢复。"
          },
          q42: {
            question: "用 AI 添加或修改任务时，TaskTide 或 AI 能看到我的任务吗？",
            answer: "没有自己的 API 密钥时，TaskTide 不会把任何内容发给 AI，文字由你自己复制和粘贴。有密钥时，只有点「问 Claude」才会把文字发送给 Anthropic，发送前可以点「查看发送的内容」。其中有你写的内容。只有勾选「让 AI 看到我未完成的任务」后，才会包含未完成的任务和最近 7 天完成的任务，内容是标题、日期、重复方式和所属的大任务。如果有重复任务跟随另一个时区，还会包含那个时区和你的时区。备注、地点和具体时间始终不会包含在内。"
          },
          q43: {
            question: "为什么 AI 回答中的某一行不能勾选？",
            answer: "这一行有内容不合适，例如有时间却没有日期，或两行修改了同一项内容。原因写在这一行下面。如果是新任务或有修改的任务，可以点开它，选择「编辑」并改正，之后会自动勾选。如果两行修改了同一项内容，取消勾选第一行后，就能使用第二行。"
          },
          q44: {
            question: "为什么提示回答与我的任务列表不符？",
            answer: "AI 回答的是较早复制的文字，或来自另一个账号的文字。其中的新任务仍可添加，但不会修改或关联已有的任务，因为 TaskTide 无法确定指的是哪一个。重新复制文字，就能得到新的回答。"
          },
          q45: {
            question: "用 AI 确认的更改可以撤销吗？",
            answer: "删除的任务可以：在提示中点「撤销删除」，或在 1 小时内到「设置」中恢复。其他更改不能一起撤销，所以确认前请先看清新旧内容。之后你也可以自己再修改任务。"
          },
          q46: {
            question: "为什么提示我复制列表后任务有了变化？",
            answer: "你复制文字后，任务在这里或其他设备上被改过，AI 不知道最新的内容。这一行默认不勾选，并显示现在会改动什么。如果仍然需要这项更改，可以勾选它。"
          },
          q47: {
            question: "Claude 分析课程大纲时我离开了，内容会丢失吗？",
            answer: "如果只是打开了 TaskTide 的其他页面，分析会继续。再次打开课程大纲导入，点「继续」即可。如果 Claude 有问题要问，或没能完成，会把你的文字还给你。这些内容在此浏览器中保留 24 小时，而且只有你的账号能看到。用你的 Claude 密钥找到的任务，在你关闭窗口后也会保留，直到你加入这些任务、点「重新开始」或得到新的结果。在此期间，另一次导入的文字不会保留。其他内容会在你关闭窗口时消失。"
          },
          q48: {
            question: "为了训练 TaskTide 自己的 AI，会保存什么？",
            answer: "当你确认「用 AI 添加或修改」的更改时，TaskTide 会保存你写的内容、你提供的任务列表、AI 的回答和你确认的更改。它们只用于训练 TaskTide 自己的 AI，其他用户看不到。保存之前，按钮上方会有一行提示，不想参与时点「不参与训练」。在「设置」的「帮助训练 TaskTide 自己的 AI」中，可以打开或关闭，也可以删除已保存的全部内容。这不会影响你的任务。"
          },
          q49: {
            question: "导入课程大纲时，会加入其他班的课吗？",
            answer: "如果导入时填写了你的班号或每周的课，就不应该加入。两项都不填时，AI 可能会问你，也可能把所有班的课都加进来。加入计划前请检查列表，去掉不属于你的课。"
          },
          q38: {
            question: "「还没有下一步」是什么意思？",
            answer: "这是一个没有日期、也没有步骤的长期目标。点这行字旁边的 + 就能添加第一步，也可以保持不变。"
          }
        },
        ask: {
          title: "提交问题",
          field: "你的问题",
          submit: "发送问题"
        },
        community: {
          titleUser: "我的问题",
          titleAdmin: "所有用户问题",
          scopeUser: "这个列表中的问题只有你和管理员账号可以看到。",
          scopeAdmin: "管理员视图：你可以查看所有已登录用户提交的问题。",
          deleteSuccess: "该问题已删除。",
          deleteError: "无法删除该问题。",
          empty: "还没有问题。",
          meta: "{{username}} 提问于 {{createdAt}}"
        }
      },
      aiKey: {
        title: "你的 AI 密钥",
        intro: "有了你自己的 Claude API 密钥，TaskTide 可以替你问 AI。没有密钥时，复制和粘贴照常可用。",
        hint: "Claude 套餐不等于 API 密钥。每次使用由 Anthropic 向你收费。最好为 TaskTide 单独创建一个密钥，只用于一个工作区，并设置消费上限。",
        create: "去 Anthropic 创建密钥",
        linked: "你关联的账号可以打开这个账号，所以它们也能使用这个密钥。",
        field: "Claude API 密钥",
        checking: "正在检查…",
        stored: "Claude · 密钥末四位 {{last4}} · 保存于 {{date}}",
        test: "测试",
        replace: "更换",
        saved: "密钥已保存。",
        works: "可以使用。",
        deleted: "密钥已删除。",
        ask: "从 TaskTide 删除你的密钥？",
        askDetails: "密钥在 Anthropic 那边仍然存在。如果不再需要，也请到那里删除。",
        open: "打开 Anthropic 的密钥页面",
        keep: "保留",
        no_credit: "密钥正确，但你的 Anthropic 账号余额不足或已达到上限。",
        wrong_key: "Claude 不接受这个密钥。",
        workspace: "这个密钥用于多个工作区。请创建一个只用于单个工作区的密钥。",
        no_model: "这个密钥不能使用 TaskTide 需要的模型。",
        format: "这看起来不像 Claude API 密钥。它以 sk-ant- 开头。",
        admin: "这个密钥用于管理整个公司账号。请创建普通的 API 密钥。",
        enter_again: "已保存的密钥无法再打开。请重新输入。",
        often: "检查次数太多了。请一小时后再试。",
        running: "另一个请求还在进行中。",
        changed: "你的密钥或账号已改变。请检查后再试。",
        failed: "无法检查。请再试一次。",
        deleteError: "无法删除。请再试一次。",
      },
      training: {
        title: "帮助训练 TaskTide 自己的 AI",
        loadError: "无法加载训练设置。",
        saveError: "无法保存训练设置。",
        remove: "删除已保存的示例",
        ask: "也要删除之前保存的示例吗？",
        keep: "保留",
        deleted: "已删除保存的示例。",
        deleteError: "无法删除已保存的示例。",
        details: "你写的内容、分享的任务列表、AI 的回答和你确认的更改只会保存用于训练 TaskTide 自己的 AI，应用中的其他人无法查看。",
        notice: "你写的内容、AI 的回答和这些更改会用来训练 TaskTide 自己的 AI。",
        noticeList: "你写的内容、你提供的任务列表、AI 的回答和这些更改会用来训练 TaskTide 自己的 AI。",
        off: "不参与训练",
        source: "哪个 AI 回答了你？",
        chatgpt: "ChatGPT",
        claude: "Claude",
        gemini: "Gemini",
        copilot: "Copilot",
        deepseek: "DeepSeek",
        other: "其他",
        disabled: "本次确认的内容不会保存为训练示例。你可以在设置中删除以前的示例。",
        failed: "本次确认的内容不会保存为训练示例。未能为下次保存此设置。",
      },
      textChanges: {
        open: "用 AI 添加或修改", syllabus: "课程大纲", anything: "其他内容",
        title: { write: "说出你的想法", prompt: "复制给你的 AI", paste: "粘贴回答", review: "检查更改" },
        words: "你想添加或修改什么？",
        wordsHint: "用自己的话写或说出来，例如：添加每周一晚上 6 点健身，把给银行打电话改到明天。",
        withTasks: "让 AI 看到我未完成的任务",
        withTasksHint: "AI 可以建议修改任务。它会看到标题、日期、重复方式、关联和最近 7 天完成的任务，如果有重复任务跟随另一个时区，它还会看到那个时区和你的时区。它看不到备注、地点或具体时间。",
        listLoading: "正在加载任务…",
        listMissing: "任务没有完整加载，AI 暂时看不到它们。",
        ask: "问 Claude",
        copyInstead: "改用复制",
        tryAgain: "再试一次",
        sends: "你写的内容会用你的密钥（末四位 {{last4}}）发送给 Anthropic，由 Anthropic 向你收费。",
        sendsTasks: "你写的内容、未完成的任务和最近 7 天完成的任务会用你的密钥（末四位 {{last4}}）发送给 Anthropic。备注不会发送。由 Anthropic 向你收费。",
        showSent: "查看发送的内容",
        hideSent: "收起发送的内容",
        waiting: "Claude 正在处理，最多可能需要两分钟。",
        cancelled: "已取消。你写的内容还在。Claude 已经完成的部分，Anthropic 可能仍会收费。",
        ownKey: "有了自己的 API 密钥，TaskTide 可以替你问 Claude。",
        toSettings: "打开设置",
        askError: {
          wrong_key: "Claude 不再接受你的密钥。",
          enter_again: "已保存的密钥无法再打开。请重新输入。",
          workspace: "你的密钥用于多个工作区。请使用只用于单个工作区的密钥。",
          no_credit: "你的 Anthropic 账号余额不足或已达到上限。",
          busy: "Claude 现在很忙。请一分钟后再试。",
          often: "你今天问得太多了。仍然可以使用复制。",
          running: "另一个请求还在进行中。",
          no_model: "你的密钥不能使用 TaskTide 需要的模型。",
          declined: "Claude 不愿意回答这个内容。",
          too_long: "一次的内容太多了。请不要附上任务，或减少要改动的内容。",
          changed: "你的密钥或账号已改变。请检查后再问一次。",
          no_answer: "没有收到回答。你写的内容还在。",
        },
        privacy: "现在不会发送任何内容，文字由你自己粘贴给 AI。",
        promptHint: "把它粘贴到任意 AI 助手，例如 ChatGPT 或 Claude。然后复制完整的回答，回到这里。你写的内容会在此设备上保留七天。",
        copy: "复制", copied: "已复制", copyFailed: "复制失败。请选中下面的文字，手动复制。",
        havePrompt: "我有回答了", answer: "AI 的回答", check: "检查回答",
        back: "返回", startOver: "重新开始", askStartOver: "删除你写的内容并重新开始？",
        askReplace: "替换之前写的内容？", askReplaceHint: "你之前写了：{{words}}", replace: "替换", keep: "保留之前的内容",
        error: {
          notJson: "TaskTide 无法读取这个回答。请复制完整的回答，或让 AI 只重新发送 JSON。",
          cutOff: "这个回答不完整。请让 AI 回答得短一些，或一次少写几个任务。",
          empty: "这个回答中没有更改。",
          tooLong: "这个回答太长。请让 AI 一次少写几个任务。",
          ownPrompt: "这是给 AI 的文字，不是它的回答。请先粘贴给 AI，再复制它的回答。",
          tooMany: "这个回答超过 {{count}} 项更改。请让 AI 一次少写一些。",
        },
        noList: "AI 看不到你的任务，只能添加新任务。",
        change: "修改 {{count}} 项", delete: "删除 {{count}} 项", changes: "修改（{{count}}）", deletions: "删除（{{count}}）",
        action: { edit: "修改", editDay: "仅限{{day}}", skipDay: "跳过{{day}}", finish: "完成", reopen: "重新打开", delete: "删除" },
        series: "重复任务", none: "无", yes: "是", no: "否", append: "追加备注：{{text}}",
        difference: "{{field}}：{{before}} → {{after}}", zoneTime: "{{times}}，{{zone}}（这里是{{shift}}{{here}}）", stale: "你复制列表后，这个任务有了变化。",
        apply: "应用 {{count}} 项更改", askDelete: "删除这 {{count}} 个任务吗？",
        restore: "1 小时内可以恢复。", also: "另外 {{count}} 项更改也会一起应用。",
        deleteApply: "删除并应用", undoDelete: "撤销删除",
        savedAdd: "已添加 {{count}} 项", savedChange: "已修改 {{count}} 项", savedDelete: "已删除 {{count}} 项",
        otherList: "这个回答与你最近复制的任务列表不符。只能添加新任务，已忽略对已有任务的修改和关联。",
        add: "添加 {{count}} 项", nothing: "没有勾选任何内容。",
        attention: "请检查（{{count}}）", ready: "新任务（{{count}}）", showAll: "显示全部 {{count}} 项",
        untitled: "没有标题", include: "添加「{{title}}」", duplicate: "你可能已经有这个任务了。",
        until: "到 {{date}} 为止", priority: "优先级 {{value}}", notTicked: "仅显示，不用勾选",
        listChanged: "任务在此期间有变化，请重新检查列表。",
        accountChanged: "账号已切换，没有保存任何更改。",
        saveFailed: "任务没有保存，浏览器的存储空间可能已满。请重试。",
        confirm: "添加 {{count}} 个任务",
        added: "已添加 {{count}} 个任务。",
        addToPlan: "添加到计划",
        syllabusUnavailable: "无法打开课程大纲导入。请检查网络后重试。",
        lostDays: "{{count}} 天的单日修改和勾选记录会丢失。",
        field: {
          time: "时间", mapProvider: "地图提供商", title: "标题", date: "日期", endDate: "结束日期", startTime: "开始时间", endTime: "结束时间", location: "地点", note: "备注",
          deadlineNotice: "截止日期提醒",
          priority: "优先级", deadline: "截止日期", needsTicking: "是否需要勾选", repeat: "重复", parent: "所属的大任务", section: "所在位置", notify: "通知我", travel: "旅行时",
          interval: "重复间隔", weekdays: "星期", monthDays: "每月日期", until: "重复截止日期",
        },
        problem: {
          gone: "这个任务已不存在。", notLoaded: "这个任务目前还没加载。", unknownTask: "复制的列表里没有这个任务。",
          badSet: "请在 set 中列出要修改的内容。", unchanged: "这项操作没有改变任何内容。", invalidDay: "请选择任务实际安排的日期。只有重复任务才能单独修改或跳过一天。",
          noCheckbox: "这个任务没有复选框。", finished: "这个任务已经完成。", open: "这个任务还没完成。",
          finishedCheckbox: "请先重新打开这个任务，再修改复选框。",
          expiredEvent: "TaskTide 会在活动结束 30 天后移除活动，因此这个活动会消失。",
          finishedRepeat: "请先重新打开这个任务，再设置重复。", endSeries: "停止重复时请同时指定日期。",
          deleting: "请先取消勾选删除操作。", conflict: "与前一项更改冲突。请先取消勾选前一项。",
          title: "缺少标题。", beginDate: "日期缺失或无效。", endDate: "结束日期缺失或无效。",
          time: "时间无效。", timeWithoutDay: "设置时间前需要有日期。", until: "重复需要有结束日期，而且不能早于开始日期。",
          value: "「{{field}}」不能是“{{value}}”。", tooLong: "「{{field}}」太长。", unknownField: "TaskTide 不认识“{{value}}”。",
          needsDeadline: "「{{field}}」需要截止日期。",
          unknownAction: "TaskTide 不能执行此操作：{{value}}", needsDay: "「{{field}}」需要有日期。", needsTime: "「{{field}}」需要有开始时间。",
          notWithRepeat: "重复任务不能设置「{{field}}」。", sectionWithDay: "有日期或截止日期的任务不能再指定位置。",
          parentNotLoaded: "所属的大任务目前还没加载。", parentMissing: "找不到所属的大任务。", parentOtherList: "所属的大任务来自另一个列表，请重新选择。",
          parentNotIncluded: "所属的大任务「{{value}}」没有被添加。", parentCannot: "「{{value}}」不能添加步骤。请从「近期计划」或「长期方向」中选择未完成的任务。",
          circle: "这些任务互相从属。",
        },
      },
      routineReview: {
        card: "需要勾选的任务",
        description: "选择哪些重复任务需要在完成后勾选。",
        listSeparator: "、",
        monthDay: "{{day}} 日",
        monthDays_other: "{{days}}",
        empty: "没有可显示的重复任务。",
        review: "查看重复任务",
        title: "哪些重复任务需要您勾选完成？",
        instructions: "像上课这样到时间就会发生的事，请保持关闭。像交房租这样必须由您完成的事，请打开开关；错过后会显示在「已逾期」中。",
        later: "以后可以在「设置」中更改。",
        calendar: "只显示在日历上",
        undecided: "尚未选择",
        notNow: "以后再说",
        saved: "您的选择已保存。",
      },
      dialog: {
        deleteMessage: "删除“{{title}}”？",
        deleteSteps: "只删除它时，它的 {{count}} 个步骤会保留。",
        deleteSyllabusHint: "此任务由课程大纲批量导入。",
        deleteSyllabusAction: "删除全部 {{count}} 个课程任务",
        addTaskTitle: "添加任务",
        editTaskTitle: "编辑任务",
        taskName: "任务名称",
        endDateError: "结束日期必须等于或晚于开始日期。",
        travel: "旅行时",
        repeatKeep: "按设置(保持原来的钟点)",
        repeatFollow: "按设置(跟随我的时区)",
        hereTime: "{{zone}}。这里是 {{shift}}{{time}}。",
        nextDayShift: "第二天",
        previousDayShift: "前一天",
        followZone: "跟随我的时区",
        keepTime: "保持原来的钟点",
        endTimeError: "结束时间必须等于或晚于开始时间。",
        repeatTitle: "重复设置",
        trackCompletion: "我需要勾选完成",
        scheduleOnly: "只显示在日历中，不会逾期。",
        scheduleRetention: "最后一天过后 30 天自动删除。",
        editRepeat: "编辑",
        repeatEvery: "重复间隔",
        repeatIntervalValue: "每 {{value}} {{unit}}",
        onDays: "在这些星期",
        onMonthDays: "在每月这些日期",
        until: "结束方式",
        forever: "一直重复",
        endDate: "结束日期",
        editSeriesTitle: "更新重复任务",
        editSeriesMessage: "请选择这些修改是只影响这一天，还是影响整个重复系列。",
        editSeriesHint: "重复方式和开始日期的修改会在你选择整个系列时生效。",
        deleteSeriesTitle: "删除重复任务",
        deleteSeriesMessage: "请选择只删除这一天，还是删除整个重复系列。",
        deleteSeriesHint: "如果只删除这一天，系统会隐藏这一次出现，其他重复日期会保留。",
        editingOccurrence: "正在编辑 {{date}} 这一天",
        editEntireSeries: "正在编辑重复任务",
        thisDayOnly: "只改这一天",
        entireSeries: "整个系列",
        repeatOptions: {
          none: "不重复（一次）",
          daily: "每天",
          weekly: "每周",
          monthly: "每月",
          yearly: "每年"
        },
        repeatUnits: {
          daily: "天",
          weekly: "周",
          monthly: "个月",
          yearly: "年"
        },
        highest: "{{value}}（最高）",
        lowest: "{{value}}（最低）",
        weekdays: {
          monday: "星期一",
          tuesday: "星期二",
          wednesday: "星期三",
          thursday: "星期四",
          friday: "星期五",
          saturday: "星期六",
          sunday: "星期日"
        },
        mapProviders: {
          google: "谷歌地图",
          apple: "苹果地图",
          baidu: "百度地图"
        }
      },
      stats: {
        title: "数据分析",
        subtitle: "过去 30 天的任务活动情况",
        emptyTitle: "暂无足够数据",
        emptySubtitle: "完成更多任务后，你的 30 天统计数据将显示在这里。",
        completed: "已完成",
        created: "已创建",
        completionRate: "完成率",
        overdue: "逾期",
        outOf: "共 {{total}} 个任务",
        tasksAdded: "个任务已添加",
        ofScheduledTasks: "已安排任务",
        incompletePastDays: "过去天数未完成",
        currentPeriod: "最近 30 天",
        previousPeriod: "前 30 天",
        comparisonTitle: "与前 30 天对比",
        vsLabel: "对比",
        same: "相近",
        better: "+{{value}} 个",
        worse: "−{{value}} 个",
        betterRate: "+{{value}}%",
        worseRate: "−{{value}}%",
        trendTitle: "30 天完成趋势",
        trendSubtitle: "每条柱表示当天已完成（绿色）与未完成（灰色）任务",
        legendCompleted: "已完成",
        legendRemaining: "未完成",
        insightsTitle: "行为洞察",
        insightMoreCompleted: "你比前 30 天多完成了 {{percent}}% 的任务。",
        insightFewerCompleted: "你比前 30 天少完成了 {{percent}}% 的任务。",
        insightOverdueDown: "与上一周期相比，逾期任务有所减少。",
        insightOverdueUp: "与上一周期相比，逾期任务有所增加。",
        insightBacklogGrowing: "你创建的任务多于完成的任务，任务积压可能在增加。",
        insightBacklogShrinking: "你完成的任务多于创建的任务，积压在减少，保持下去！",
        insightMostProductiveDay: "你效率最高的一天是{{day}}。",
        insightLeastProductiveDay: "你效率最低的一天是{{day}}。",
        detailsTitle: "详情",
        bestDay: "效率最高的一天",
        worstDay: "效率最低的一天",
        avgDaily: "日均完成任务数",
        tasksPerDay: "个/天",
        backlogChange: "积压变化",
        backlogGrowing: "+{{count}}（在增加）",
        backlogShrinking: "−{{count}}（在减少）",
        backlogNeutral: "基本持平",
        currentPeriodRange: "当前：{{start}} – {{end}}",
        previousPeriodRange: "前期：{{start}} – {{end}}",
        streak: {
          title: "连续打卡",
          current: "当前连续天数",
          longest: "最长连续天数",
          days_one: "{{count}} 天",
          days_other: "{{count}} 天",
          none: "还没有连续记录，今天完成一个任务开始打卡吧！"
        },
        categoryBreakdown: {
          title: "分类统计",
          subtitle: "近 30 天 · 按任务类型",
          typeONCE: "一次性",
          typeRECURRING: "重复任务",
          typePERMANENT: "习惯",
          typeTEMPORARY: "临时",
          tasks: "{{count}} 个任务",
          noData: "完成任务后即可查看分类统计。"
        },
        priorityBreakdown: {
          title: "优先级统计",
          subtitle: "近 30 天 · 按优先级",
          p1: "P1 · 紧急",
          p2: "P2 · 高",
          p3: "P3 · 一般",
          p4: "P4 · 低",
          p5: "P5 · 无优先级",
          noData: "完成任务后即可查看优先级统计。"
        }
      },
      syllabus: {
        importButton: "导入课程大纲",
        step1Title: "上传或粘贴课程大纲",
        step2Title: "找到的任务",
        pasteLabel: "粘贴课程大纲文本",
        uploadLabel: "上传 PDF、CSV 或 DOCX",
        analyze: "分析",
        item: "第 {{number}} 项",
        waiting: "Claude 正在处理…",
        cancelled: "已取消",
        tooLong: "内容太多了。请去掉一个文件或删掉部分文字。",
        leftOut: "无法读取：{{names}}",
        sectionQuestion: "你在哪个班？",
        needKey: "需要你自己的 Claude API 密钥。你可以在设置里添加。",
        unavailable: "暂时无法使用。你仍然可以复制提示词。",
        first: "第一次请求 · 问题",
        second: "第二次请求 · 任务",
        charge: "Anthropic 会通过你尾号为 {{last4}} 的密钥收取这次请求的费用。",
        skipQuestions: "跳过问题继续",
        showFound: "查看找到的任务",
        askAgain: "再问一次",
        reviewHeader: "找到 {{count}} 个任务 — 核对后确认。",
        noDraftsFound: "未能从该大纲中提取到任何任务。",
        confidenceLow: "置信度低",
        editItem: "编辑",
        deleteItem: "删除",
        restoreItem: "恢复",
        back: "返回",
        confirmImport_one: "加入计划 ({{count}})",
        confirmImport_other: "加入计划 ({{count}})",
        importing: "正在导入…",
        importSuccess_one: "已导入 {{count}} 个任务",
        importSuccess_other: "已导入 {{count}} 个任务",
        confirmError: "导入失败，请重试。",
        resumePrompt: "您有一个未完成的导入任务。",
        resume: "继续",
        startFresh: "重新开始",
        consentTitle: "发送前请确认内容",
        consentBody: "Anthropic 会通过你尾号为 {{last4}} 的 Claude 密钥收费。最多发送两次请求，一次用来提问，一次用来生成任务。Anthropic 只会收到下方的文字，其中包括你的上课安排、偏好和你填写的回答。TaskTide 不保存文件。",
        consentConfirm: "发送给 Claude",
        consentCancel: "取消",
        clarifyTitle: "澄清模糊信息",
        clarifyQuestionsHeader: "关于你课程大纲的问题",
        clarifyAnswerLabel: "您的回答（可选）",
        clarifySkipHint: "回答上述问题可提高准确性，也可跳过。",
        clarifyAnalyze: "分析",
        next: "下一步",
        fileTypeError: "不支持该文件格式。如需导入 Excel 文件，请先导出为 CSV。",
        methodTitle: "请选择导入方式",
        methodManual: "复制提示词到我的 AI",
        methodManualDesc: "生成一段提示词，粘贴到任意 AI。数据不会离开您的浏览器。",
        methodAuto: "用你自己的 Claude 密钥分析",
        methodAutoDesc: "课程大纲文本将发送给 Claude 进行分析。",
        methodAutoQuality: "高质量",
        preferencesTitle: "学习偏好",
        section: "你的班号",
        sectionHint: "101 或 L03",
        weekly: "你每周的讲课、实验课和辅导课",
        weeklyHint: "周二和周四 9:30 讲课，周三 14:00 实验课",
        preferencesLabel: "对 AI 有什么特别说明？（选填）",
        preferencesPlaceholder: "例如：考试前 3 天提醒我",
        preferencesHint: "这些说明会附加到 AI 提示词中。",
        preferencesExamDaysLabel: "每次考试或期末考前几天添加「备考」任务？",
        preferencesExamDaysHint: "例如：输入 3 → AI 在考试前 3 天添加「备考 期中考」",
        preferencesAssignDaysLabel: "每次作业或小测前几天添加「准备」任务？",
        preferencesAssignDaysHint: "例如：输入 1 → AI 在截止日前 1 天添加「完成作业」",
        preferencesSkipLabel: "不导入这些类型（可多选）",
        preferencesSkipHint: "不选 = 全部导入",
        preferencesSkipLectures: "讲座",
        preferencesSkipOfficeHours: "答疑时间",
        preferencesSkipReadings: "阅读材料",
        preferencesSkipLabs: "实验课",
        preferencesSkipTutorials: "辅导课",
        preferencesFreeTextLabel: "还有什么想让 AI 知道的？（选填）",
        preferencesDaysPlaceholder: "天数",
        promptTitle: "您的 AI 提示词",
        promptPrivacy: "数据不会发送到任何地方——请将此提示词粘贴到您选择的任意 AI 中。",
        promptCopy: "复制提示词",
        promptCopied: "已复制！",
        promptNext: "已粘贴 — 下一步",
        pasteJsonTitle: "粘贴 AI 回复",
        pasteJsonLabel: "将 AI 返回的 JSON 数组粘贴到此处",
        pasteJsonNext: "导入任务",
        pasteJsonError: "无法读取任务列表。请检查回答中是否包含任务的 JSON 数组。"
      },
      onboarding: {
        title: "快速引导",
        skip: "跳过",
        done: "完成",
        steps: {
          addTask: {
            title: "添加任务",
            text: "在这里输入任务，按回车即可添加，不一定要有日期。"
          },
          taskList: {
            title: "你的任务",
            text: "「接下来」最先显示今天的任务，然后是后面几天。完成后勾选即可。"
          },
          languageSwitch: {
            title: "切换语言",
            text: "在这里切换英文和中文。"
          },
          downloadApp: {
            title: "下载应用",
            text: "将 TaskTide 安装到主屏幕，访问更便捷。"
          },
          openCalendar: {
            title: "打开日历",
            text: "点「日历」，按日、周或月查看任务。"
          },
          openHelp: {
            title: "打开帮助中心",
            text: "点击「帮助」查看演示、向导和常见问题。"
          },
          notificationToggle: {
            title: "任务通知",
            text: "打开设置，为这台设备开启通知。"
          }
        }
      }
    }
  }
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: "en",
    interpolation: { escapeValue: false }
  });

export default i18n;

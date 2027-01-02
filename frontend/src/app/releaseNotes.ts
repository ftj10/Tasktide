// INPUT: release metadata definitions
// OUTPUT: Ordered release note records for the in-app update center
// EFFECT: Publishes the latest shipped version and per-user seen-state keys for the release history feature
export type ReleaseNoteLocale = "en" | "zh";

export type ReleaseNote = {
  id: string;
  version: string;
  releasedAt: string;
  title: Record<ReleaseNoteLocale, string>;
  summary: Record<ReleaseNoteLocale, string>;
  changes: Record<ReleaseNoteLocale, string[]>;
};

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    id: "2027-01-02-sign-out-and-full-storage",
    version: "v2.19.2",
    releasedAt: "2027-01-02",
    title: { en: "Signing out clears this browser, and a full storage no longer stops a save", zh: "退出登录会清理这个浏览器，存储已满时也能保存" },
    summary: {
      en: "Logout removes your tasks from the browser and keeps your settings, and new or changed tasks are saved again when the storage of your device is full.",
      zh: "退出登录会从浏览器中移除你的任务并保留设置；设备存储空间已满时，新建和修改的任务又可以保存了。",
    },
    changes: {
      en: [
        "Fixed: Logout in Settings now removes your tasks, reminders and AI drafts from this browser, so nobody else at this device can read them. Your look, language and other settings stay.",
        "Fixed: Before you are signed out, TaskTide sends what is not saved yet and asks first if something would be lost. Signing out needs a connection.",
        "Fixed: When you sign out in one tab, the other tabs of that account go to the sign-in page too.",
        "Fixed: With a full device storage, new and changed tasks are saved again. TaskTide makes room by giving up its offline copy of your tasks, and a line at the top tells you.",
        "Fixed: When not all of your tasks could be loaded, a line at the top says so.",
        "Fixed: Undo works after you delete an import on a device that has no offline copy of your tasks.",
      ],
      zh: [
        "修复：在设置中退出登录后，你的任务、提醒和 AI 草稿会从这个浏览器中移除，使用这台设备的其他人无法再看到。外观、语言和其他设置会保留。",
        "修复：退出登录前，TaskTide 会先发送还没保存的内容；如果有内容会丢失，会先询问你。退出登录需要网络连接。",
        "修复：在一个标签页退出登录后，这个账号的其他标签页也会回到登录页面。",
        "修复：设备存储空间已满时，新建和修改的任务又可以保存了。TaskTide 会放弃任务的离线副本来腾出空间，并在顶部用一行文字告诉你。",
        "修复：未能加载全部任务时，顶部会有一行文字说明。",
        "修复：在没有任务离线副本的设备上删除一次导入后，「撤销」可以正常使用。",
      ],
    },
  },
  {
    id: "2027-01-01-fixes-after-2-19",
    version: "v2.19.1",
    releasedAt: "2027-01-01",
    title: { en: "Fixes for the AI window, imports and full storage", zh: "修复 AI 窗口、导入和存储已满的问题" },
    summary: {
      en: "The AI window stays above the phone keyboard, imports and edits are safer, and TaskTide says so when a change cannot be saved.",
      zh: "AI 窗口保持在手机键盘上方，导入和编辑更可靠，修改无法保存时 TaskTide 会明确告诉你。",
    },
    changes: {
      en: [
        "Improved: The warning on Plan for old tasks is shorter, and the switch for old unfinished tasks has its own card in Settings with a short explanation.",
        "Fixed: On a phone, the window for adding or changing tasks with AI stays above the keyboard, so the text field and Send remain visible.",
        "Fixed: If a task is removed while you are editing it, what you typed is kept and you can save it as a new task.",
        "Fixed: If an import fails halfway, none of its tasks are left behind, so you can simply try again.",
        "Fixed: Corrections you make while reviewing a syllabus import are still there after you reload the page.",
        "Fixed: When the storage of your device is full, TaskTide tells you that a change could not be saved instead of saying it was saved. Your text stays in the editor, and deleting still works to make room.",
        "Fixed: Signing in right after signing out on a slow connection no longer signs you out again.",
      ],
      zh: [
        "改进：计划页面上旧任务的提醒更简短；“很久前未完成的任务”的开关在设置里有了自己的卡片和一句说明。",
        "修复：在手机上，用 AI 添加或修改任务的窗口会保持在键盘上方，输入框和“发送”始终可见。",
        "修复：如果任务在你编辑时被移除，你输入的内容会保留，并且可以另存为新任务。",
        "修复：导入中途失败时，不会留下其中的任何任务，直接重试即可。",
        "修复：检查课程大纲导入时所做的更正，在重新加载页面后仍然保留。",
        "修复：设备的存储空间已满时，TaskTide 会告诉你修改无法保存，而不是显示已保存。你输入的内容留在编辑窗口里，删除仍然可用，可以腾出空间。",
        "修复：在网络较慢时，退出登录后马上登录，不会再被退出。",
      ],
    },
  },
  {
    id: "2027-01-01-clean-plan-and-chat",
    version: "v2.19.0",
    releasedAt: "2027-01-01",
    title: { en: "A simpler Plan and a chat before you confirm", zh: "更简洁的计划，确认前可以继续聊" },
    summary: {
      en: "Make room for your tasks, talk through changes with Claude and see when old tasks are due for cleanup.",
      zh: "为任务留出更多空间，与 Claude 讨论更改，并提前查看旧任务的清理日期。",
    },
    changes: {
      en: [
        "Added: Choose Clean or Full for Plan in Settings under Look and language. Clean leaves more room for tasks and shows dates and AI options when you tap the task field.",
        "Added: With your own Claude key, you can discuss a plan, review the changes and choose Keep talking to adjust them before you confirm.",
        "Added: TaskTide can remove unfinished one-time tasks with a date after at least 90 days. Plan shows a warning at least 30 days ahead. You can turn this off in Settings under Tasks or restore removed tasks from Recently deleted for 30 days.",
        "Improved: One window on your first visit lets you choose how Plan looks, set the language and text size, and decide whether to receive notifications.",
        "Improved: On phones, find Updates in Settings. New accounts no longer see old announcements when they sign in.",
        "Improved: If you edit a task offline and it is permanently gone when you reconnect, you can save your edit as a new task.",
        "Fixed: Imported calendar events that repeat a set number of times now stop after the last occurrence.",
        "Fixed: On a computer, Week shows only the start time when you did not set an end time.",
      ],
      zh: [
        "新增：在「设置」的「外观和语言」里，可以为「计划」选择「简洁」或「完整」。简洁视图为任务留出更多空间，点输入框才显示日期和 AI 选项。",
        "新增：使用自己的 Claude 密钥，可以先讨论计划，核对更改时也可以点「继续聊」，调整好再确认。",
        "新增：有日期且未完成的一次性任务最早会在 90 天后自动清理。「计划」会至少提前 30 天提醒。你可以在「设置」的「任务」中关闭此功能，也可以在清理后 30 天内从「最近删除」恢复任务。",
        "改进：首次使用时，可以在同一个窗口选择计划视图、外观、语言和字号，并决定是否接收通知。",
        "改进：手机上可以在「设置」里查看更新。新账号登录时不会再弹出以前的更新。",
        "改进：离线修改任务后，如果重新联网时原任务已被永久删除，可以将修改另存为新任务。",
        "修复：导入日历时，指定重复次数的日程会在最后一次后停止重复。",
        "修复：在电脑的周视图中，没有设置结束时间时只显示开始时间。",
      ],
    },
  },
  {
    id: "2026-12-31-explanations-and-questions",
    version: "v2.18.0",
    releasedAt: "2026-12-31",
    title: { en: "Explanations in notes, and an AI that asks first", zh: "备注里的解释，以及会先提问的 AI" },
    summary: {
      en: "Keep your notes short and open the details with a tap. When something is not clear, the AI asks you before it changes your plan.",
      zh: "备注保持简短，细节点一下就能展开。有不清楚的地方时，AI 会先问你，再修改你的计划。",
    },
    changes: {
      en: [
        "Added: Notes can hold explanations that open with a tap. Write a line, then start the next line with > and a space. Only a small arrow shows until you open it.",
        "Added: In Add or change with AI, the AI asks you first when something is not clear, for example which of two dinners you mean. Answer it there and paste its last answer into TaskTide.",
        "Improved: If you paste an answer without changes, TaskTide tells you what to do next.",
        "Improved: The buttons of a very long reminder stay in view while it is open on a phone.",
        "Fixed: On a phone, a short slide is enough to open a reminder. To close it, slide back in any natural way, also when your thumb moves down a little.",
        "Fixed: The bar with the pages stays at the bottom of the screen on iPhones when you scroll.",
      ],
      zh: [
        "新增：备注里可以写解释，点一下就能展开。先写一行，再在下一行开头输入 > 和一个空格。展开之前只会看到一个小箭头。",
        "新增：在「用 AI 添加或修改」中，如果有不清楚的地方，AI 会先问你，例如两个晚餐中你指的是哪一个。在那里回答，然后把它的最后一条回答粘贴到 TaskTide。",
        "改进：如果粘贴的回答里没有更改，TaskTide 会告诉你下一步该做什么。",
        "改进：在手机上打开很长的提醒时，它的按钮会一直留在屏幕内。",
        "修复：在手机上，轻轻滑一小段就能打开提醒。往回滑就能关上，拇指稍微往下偏也没问题。",
        "修复：在 iPhone 上滚动时，底部的页面栏会固定在屏幕底部。",
      ],
    },
  },
  {
    id: "2026-12-31-day-and-night",
    version: "v2.17.0",
    releasedAt: "2026-12-31",
    title: { en: "A new look and simpler pages", zh: "新外观，更简单的页面" },
    summary: {
      en: "TaskTide is light by day and dark at night, and every page shows the important things first.",
      zh: "TaskTide 白天明亮、晚上深色，每个页面都先显示最重要的内容。",
    },
    changes: {
      en: [
        "Added: TaskTide has a new look: light by day and dark at night. It changes at 7:00 and 19:00, or you choose always day, always night or the same as your device in Settings.",
        "Added: A picture on Plan shows how much of today is done. The boat moves on with every task, stars light up at night, and each finished task gets a small celebration.",
        "Added: Choose a larger text size in Settings, or let TaskTide use the size of your device.",
        "Added: Reminders have a quick field at the top, and you can undo a finished reminder for five seconds.",
        "Added: On a wide screen, Day shows a timeline of the tasks with a time.",
        "Improved: The task window shows the name, the day, the time, repeating and the priority first. Everything else is under More, and Save stays above the keyboard.",
        "Improved: Reminders are calmer. Slide one to the right, or press its arrow, to see Copy, Edit, Add to Plan and Done, so nothing is finished by accident.",
        "Improved: Settings is a short list of topics, and each line shows your current choice.",
        "Improved: Month on a phone shows dots for tasks and the list of the chosen day below. Week on a phone fills the screen and shows all 24 hours.",
        "Improved: Day groups your tasks like Plan, and finished tasks stay there under Done, where you can take the tick back.",
        "Improved: Priorities have names: Urgent, High, Normal, Low and None.",
        "Improved: Stats shows your streak, three totals, one chart you can tap and your best weekday.",
        "Improved: The bar at the bottom has five pages. Help is the ? at the top on a phone.",
        "Improved: Help describes the new pages, and its videos are recorded again.",
        "Fixed: TaskTide no longer opens as an empty page without a connection after your first visit or after an update.",
        "Fixed: Importing a course outline as a PDF works on more iPhones that have not been updated for a while.",
      ],
      zh: [
        "新增：TaskTide 有了新外观：白天明亮，晚上深色，在 7:00 和 19:00 自动切换。也可以在「设置」中选择一直白天、一直夜晚，或与设备相同。",
        "新增：「计划」上的图画会显示今天完成了多少：每完成一个任务，小船就会前进，晚上还会亮起星星，并有一个小小的庆祝动画。",
        "新增：可以在「设置」中选择更大的文字，也可以使用设备的文字大小。",
        "新增：「提醒」顶部有了快速输入框，完成提醒后五秒内可以撤销。",
        "新增：在宽屏幕上，日视图会用时间轴显示有时间的任务。",
        "改进：任务窗口先显示名称、日期、时间、重复和优先级，其他内容都在「更多」里，「保存」一直在键盘上方。",
        "改进：「提醒」更清爽：向右滑，或点它的箭头，就能看到「复制」「编辑」「添加到计划」和「完成」，不会再误点完成。",
        "改进：「设置」变成简短的主题列表，每一行都会显示当前的选择。",
        "改进：手机上的月视图用圆点表示任务，下方列出所选日期的任务。手机上的周视图占满屏幕，可以查看全部 24 小时。",
        "改进：日视图像「计划」一样分组，完成的任务留在「已完成」中，可以在那里取消勾选。",
        "改进：优先级有了名称：紧急、高、一般、低和无。",
        "改进：「统计」显示连续天数、三个总数、一个可以点的图表，以及完成最多的星期几。",
        "改进：底部只有五个页面。在手机上，「帮助」是顶部的问号。",
        "改进：「帮助」介绍了新的页面，视频也重新录制了。",
        "修复：第一次使用或更新之后，没有网络时打开 TaskTide 不再是空白页。",
        "修复：在一些较久没有更新的 iPhone 上，现在也能用 PDF 导入课程大纲。",
      ],
    },
  },
  {
    id: "2026-12-29-plan-page",
    version: "v2.16.0",
    releasedAt: "2026-12-29",
    title: { en: "A new home for your plans", zh: "计划有了新首页" },
    summary: {
      en: "Today, the next months and your long-term goals are on one page, and an AI of your choice can help you plan.",
      zh: "今天、接下来几个月和长期目标都在同一页，你选择的 AI 也可以帮你做计划。",
    },
    changes: {
      en: [
        "Added: Plan is the new home page. It sorts your tasks into Up Next, On the Horizon and Long-Term Direction, so today and your long-term goals are in one place.",
        "Added: Type a task on Plan and press Enter to add it. A task no longer needs a date, and you can move it to another day or section at any time.",
        "Added: Break a big goal into steps and give tasks a deadline. Plan shows the next step and how long you have.",
        "Added: Say everything on your mind once and turn it into tasks with any AI you already use, or let it change your plan. Choose Add or change with AI on Plan. You check everything before it is saved.",
        "Added: Store your own Claude API key in Settings, and TaskTide asks Claude for you, without copying and pasting. Only the last four characters of the key are ever shown again.",
        "Added: Help train TaskTide's own AI. What you write to change your plan with AI, the task list you share, the AI's answer and the changes you confirm are saved for it. The window tells you before you confirm, and you can turn it off there or in Settings and delete what is stored.",
        "Added: Deleted something by mistake? Choose Undo in the message, or bring it back from Recently deleted in Settings within an hour. After that, the admin can bring it back for 30 days.",
        "Added: Choose for every task when it notifies you: at the start, minutes, hours or a day before, or not at all. Set the usual time for all other tasks in Settings.",
        "Added: A morning message names today's tasks and the deadlines ahead, and an evening message names what is still open. Nothing to say means no message. Choose the times in Settings or switch them off.",
        "Added: Tasks understand time zones. A one-time task shows the right local time when you travel, and a repeating task keeps its clock time. You can choose the other way for each task.",
        "Added: Keep appointments and routines on your calendar without a checkbox. New repeating tasks start this way, and you can change it in Settings.",
        "Added: Reminders work without a connection. Add, change or finish them offline, and they are saved when you are online again.",
        "Improved: Finish a task with one click and undo it for five seconds. The confirmation question and Mark All Done are gone.",
        "Improved: Day, Week and Month are now together under Calendar, which opens the view you used last. The old Today page is now Day.",
        "Improved: Past calendar days show missed work outlined in red and finished tasks in gray with a check.",
        "Improved: Import a course syllabus from Plan, enter your section and weekly classes, and put all its tasks under one bigger task. If you stop halfway, you can continue within 24 hours.",
        "Improved: Importing the same calendar again keeps your ticks and deadlines, and events keep their time zones.",
        "Improved: The Help Center is much shorter, has a search field, and shows eight things in short videos.",
        "Improved: Stats counts a task that lasts several days once and leaves out tasks without a checkbox. The comparison with the 30 days before was wrong and is gone.",
        "Improved: Appointments without a checkbox are removed 30 days after their last day.",
        "Improved: Changing your password signs out your other devices and unlinks linked accounts. Changing your email address asks for your current password.",
        "Fixed: Unfinished tasks that need ticking stay in your planner, even after 30 days. Old unfinished on Plan lists them, and you can clear them one by one or all together.",
        "Fixed: Changes you make offline are kept and saved when you reconnect, even if you sign out first. If you change the same task on two devices, the latest change is kept, and a deleted task stays deleted.",
        "Fixed: Your saved tasks still show when you open the app offline.",
        "Fixed: A deleted task no longer notifies you, a task moved to a later time notifies you again, and notifications you turned off stay off.",
        "Fixed: A device only gets messages for the account that is signed in.",
        "Fixed: Week shows a task that lasts several days until its last day, uses Chinese dates in Chinese, and on a phone keeps the day and time you press.",
        "Fixed: A note you are typing is saved when you leave the page. For a repeating task it is saved for that day only.",
        "Fixed: Double-clicking Save or Add saves a task or reminder only once.",
        "Fixed: A repeating task that you change to a one-time task stays one-time after you reload.",
      ],
      zh: [
        "新增：「计划」成为新的首页，把任务分为「接下来」「近期计划」和「长期方向」，今天的事和长期目标都在一处。",
        "新增：在「计划」中输入任务并按回车即可添加。任务不再必须有日期，也可以随时移到别的日期或部分。",
        "新增：可以把大目标拆成步骤，也可以为任务设置截止日期。「计划」会显示下一步是什么、还有多久。",
        "新增：把想到的事一次说完，用任意一个常用的 AI 变成任务，或让它调整计划。在「计划」中点「用 AI 添加或修改」，所有内容都由你检查后才会保存。",
        "新增：在「设置」中保存自己的 Claude API 密钥后，TaskTide 会替你问 Claude，不用再复制和粘贴。之后只会显示密钥的末四位。",
        "新增：帮助训练 TaskTide 自己的 AI。用 AI 修改计划时，会保存你写的内容、提供的任务列表、AI 的回答和确认的更改。确认之前窗口会提示，可以在那里或「设置」中关闭，也可以删除已保存的内容。",
        "新增：不小心删错了？点提示中的「撤销」，或在一小时内到「设置」的「最近删除」中找回。之后可以联系管理员，30 天内都能恢复。",
        "新增：每个任务都可以选择何时通知：开始时、提前几分钟、几小时或一天，也可以不通知。其他任务的默认时间可以在「设置」中修改。",
        "新增：早上的消息会列出今天的任务和临近的截止日期，晚上的消息会列出还没完成的事。没有内容时不会发送。可以在「设置」中选择时间或关闭。",
        "新增：任务现在支持时区。旅行时，一次性任务会显示当地的正确时间，重复任务保持原来的钟点。每个任务都可以改成另一种方式。",
        "新增：预约和日常安排可以只显示在日历上，不用勾选。新建的重复任务默认如此，可以在「设置」中更改。",
        "新增：没有网络时也能使用提醒。离线时可以添加、修改或完成，重新联网后会自动保存。",
        "改进：点一下即可完成任务，五秒内可以撤销。确认提示和「全部完成」按钮已移除。",
        "改进：日、周、月视图现在都在「日历」中，并会打开你上次使用的视图。原来的今天页面现在叫日视图。",
        "改进：日历中过去的日子会用红框标出错过的任务，已完成的任务为灰色带勾。",
        "改进：可以在「计划」中导入课程大纲，填写班号和每周的课，并把所有任务放到一个大任务下。中途离开后，24 小时内可以继续。",
        "改进：再次导入同一日历会保留勾选记录和截止日期，事件也会保留原来的时区。",
        "改进：帮助中心更加简短，可以搜索，并用短视频演示八种操作。",
        "改进：统计中，持续多天的任务只算一次，不用勾选的任务不计入。与之前 30 天的比较不准确，已移除。",
        "改进：不用勾选的一次性预约会在最后一天过后 30 天移除。",
        "改进：修改密码后，其他设备会退出登录，关联的账号也会解除。修改邮箱需要输入当前密码。",
        "修复：需要勾选但未完成的任务即使超过 30 天也会保留。「计划」中的「很久前未完成」会列出它们，可以逐项处理，也可以全部清除。",
        "修复：离线时的更改会保留，并在重新联网后保存，即使你先退出登录。在两台设备上修改同一任务时，会保留最后一次修改，已删除的任务不会再出现。",
        "修复：离线打开应用时，仍会显示已保存的任务。",
        "修复：已删除的任务不会再通知你，改到更晚时间的任务会重新通知，关闭后的通知会一直保持关闭。",
        "修复：设备只会收到当前登录账号的通知。",
        "修复：周视图会把持续多天的任务显示到最后一天，使用中文时日期也是中文，在手机上长按时会保留你选择的日期和时间。",
        "修复：离开页面时，正在输入的备注会自动保存。重复任务的备注只保存到那一天。",
        "修复：双击「保存」或「添加」只会保存一份任务或提醒。",
        "修复：将重复任务改为一次性任务后，重新加载页面也会保留这一设置。",
      ],
    },
  },
  {
    id: "2026-12-02-note-markup",
    version: "v2.15.0",
    releasedAt: "2026-12-02",
    title: { en: "Styled notes and checklists", zh: "备注样式与清单" },
    summary: { en: "Highlight deadlines and check off preparation steps right on your cards.", zh: "在卡片上突出截止日期，并逐项勾选准备事项。" },
    changes: {
      en: [
        "Added: Highlight key details in titles and notes, and add links, bullets or checkboxes to notes.",
        "Added: Double-click a Today or Reminders card on desktop to edit its note. Tick a checklist item on any device and choose Undo to bring it back.",
        "Improved: Imported syllabus notes can highlight exam weights, list preparation steps and link to course materials.",
      ],
      zh: [
        "新增：在标题和备注中突出重点，并在备注中添加链接、项目符号或复选框。",
        "新增：在电脑上双击今日或提醒卡片即可编辑备注。在任何设备上都能勾选清单项，也能点「撤销」恢复。",
        "改进：导入的课程大纲备注可以突出考试占比、列出准备步骤并链接到课程资料。",
      ],
    },
  },
  {
    id: "2026-12-01-reminder-copy",
    version: "v2.14.0",
    releasedAt: "2026-12-01",
    title: { en: "Copy a reminder", zh: "复制提醒" },
    summary: {
      en: "Paste a reminder’s title and note into a message or list.",
      zh: "将提醒的标题和备注一起粘贴到消息或清单中。",
    },
    changes: {
      en: ["Added: Copy a reminder’s title and note in one click."],
      zh: ["新增：一键复制提醒的标题和备注。"],
    },
  },
  {
    id: "2026-09-06-task-retention-overhaul",
    version: "v2.13.0",
    releasedAt: "2026-09-06",
    title: { en: "Smarter Task Cleanup", zh: "更智能的任务清理" },
    summary: {
      en: "Overdue tasks surface on Today, and the app now automatically removes old tasks to keep your data tidy.",
      zh: "逾期任务会显示在今日页面，应用现在会自动清理旧任务，让您的数据保持整洁。",
    },
    changes: {
      en: [
        "Added: Overdue tasks now appear at the top of Today with an Overdue label so you never lose track of unfinished items.",
        "Added: Deleted tasks are held for 30 days before permanent removal, giving you a recovery window.",
        "Improved: Tasks completed, deleted, or forgotten more than 30 days ago are automatically removed from the system.",
        "Improved: Old recurring task history older than 30 days no longer appears in past views.",
        "Fixed: Recurring task overrides from more than 30 days ago (edited titles, deleted occurrences) now expire correctly.",
      ],
      zh: [
        "新增：逾期任务现在显示在今日页面顶部，带有「已逾期」标签，让您不会错过任何未完成事项。",
        "新增：已删除的任务将保留 30 天后才永久移除，为您提供恢复窗口。",
        "改进：完成、删除或遗忘超过 30 天的任务将自动从系统中移除。",
        "改进：超过 30 天的历史重复任务不再出现在过去的视图中。",
        "修复：超过 30 天的重复任务覆盖记录（已编辑标题、已删除的单次任务）现在会正确过期清理。",
      ],
    },
  },
  {
    id: "2026-05-16-sync-conflict-fix",
    version: "v2.12.1",
    releasedAt: "2026-05-16",
    title: { en: "Sync Reliability Fix", zh: "同步稳定性修复" },
    summary: {
      en: "Tasks always reload fresh from the server, even after a sync conflict.",
      zh: "即使发生同步冲突，任务也会始终从服务器重新加载最新数据。",
    },
    changes: {
      en: [
        "Fixed: Tasks and reminders now always show the latest server data, even when a background offline sync had a conflict with a change from another device.",
      ],
      zh: [
        "修复：即使离线同步与其他设备的更改发生冲突，任务和提醒现在也始终显示服务器最新数据。",
      ],
    },
  },
  {
    id: "2026-05-08-symmetric-accounts",
    version: "v2.12.0",
    releasedAt: "2026-05-08",
    title: { en: "Connected Accounts and Syllabus Preferences", zh: "已保存账号自动连接与课程大纲偏好" },
    summary: {
      en: "Saved accounts stay connected, and Syllabus Import on Today asks clearer optional questions.",
      zh: "已保存的账号会保持连接，今日页面的课程大纲导入会提出更清晰的可选问题。",
    },
    changes: {
      en: [
        "Added: Saved accounts now connect both ways automatically.",
        "Added: Existing saved connections from the account you add can now sync into your switcher.",
        "Added: Import Syllabus (AI) now appears on the Today page.",
        "Added: Choose how many days before exams to add study tasks.",
        "Added: Choose how many days before assignments or quizzes to add prep tasks.",
        "Added: Skip course item types such as lectures, readings, labs, tutorials, or office hours.",
        "Added: Preference wording now covers study tasks, prep tasks, skipped course items, and extra AI notes.",
        "Improved: Related accounts are easier to switch between after one account is added.",
        "Improved: Course planning starts from the same place you manage daily tasks.",
        "Improved: Analyze with Claude now includes preferences before the consent step.",
        "Improved: Syllabus preferences can now be organized into study timing, prep timing, skipped items, and extra notes.",
      ],
      zh: [
        "新增：已保存账号现在会自动双向连接。",
        "新增：被添加账号已有的保存连接现在也可以同步到你的切换列表。",
        "新增：「导入课程大纲（AI）」现在显示在今日页面。",
        "新增：可选择考试前几天添加备考任务。",
        "新增：可选择作业或小测前几天添加准备任务。",
        "新增：可跳过讲座、阅读材料、实验课、辅导课或答疑时间等课程项目。",
        "新增：偏好文案现在覆盖备考任务、准备任务、跳过课程项目和额外 AI 说明。",
        "改进：添加一个账号后，在相关账号之间切换更方便。",
        "改进：课程规划现在可从管理每日任务的同一位置开始。",
        "改进：用 Claude 自动分析现在会先填写偏好，再进入发送确认。",
        "改进：课程大纲偏好现在可整理为备考时间、准备时间、跳过项目和额外说明。",
      ],
    },
  },
  {
    id: "2026-05-08-account-switch-reload",
    version: "v2.11.1",
    releasedAt: "2026-05-08",
    title: { en: "Account Switch Fix", zh: "账号切换修复" },
    summary: {
      en: "Switching to a saved account now fully reloads the app for the new user.",
      zh: "切换到已保存的账号后，应用现在会为新用户完整重新加载。",
    },
    changes: {
      en: ["Fixed: After switching accounts, tasks and reminders now load correctly for the new account."],
      zh: ["修复：切换账号后，任务和提醒现在会为新账号正确加载。"],
    },
  },
  {
    id: "2026-05-07-multi-account-switch",
    version: "v2.11.0",
    releasedAt: "2026-05-07",
    title: { en: "One-Click Account Switching", zh: "一键切换账号" },
    summary: {
      en: "Switch between saved accounts instantly — no password re-entry after the first login.",
      zh: "首次登录后，随时一键切换账号，无需重复输入密码。",
    },
    changes: {
      en: [
        "Added: Save up to 10 accounts and switch with a single click.",
        "Added: Add a new account inline without logging out.",
        "Improved: Saved account limit raised from 5 to 10.",
      ],
      zh: [
        "新增：最多保存 10 个账号，一键点击即可切换。",
        "新增：可在不退出当前账号的情况下内联添加新账号。",
        "改进：已保存账号数量上限从 5 提升至 10。",
      ],
    },
  },
  {
    id: "2026-05-07-settings-admin-account-tools",
    version: "v2.10.1",
    releasedAt: "2026-05-07",
    title: {
      en: "Settings Admin Tools",
      zh: "设置中的管理员工具",
    },
    summary: {
      en: "Settings now shows your account role and gives admins a direct email broadcast tool.",
      zh: "「设置」现在会显示账号角色，并为管理员提供直接邮件群发工具。",
    },
    changes: {
      en: [
        "Added: Settings now shows whether your account is an Admin or User beside your username.",
        "Added: Admins can now send an email broadcast to subscribed users directly from Settings.",
        "Improved: Admin account tools are easier to find because they now live inside the account settings area.",
      ],
      zh: [
        "新增：「设置」现在会在用户名旁显示账号是管理员还是普通用户。",
        "新增：管理员现在可以直接在「设置」中向订阅用户发送邮件群发。",
        "改进：管理员账号工具现在位于账号设置区域，更容易找到。",
      ],
    },
  },
  {
    id: "2026-05-06-settings-center",
    version: "v2.10.0",
    releasedAt: "2026-05-06",
    title: {
      en: "Settings Center",
      zh: "设置中心",
    },
    summary: {
      en: "Account actions, language, install help, import tools, and export tools now live together in Settings.",
      zh: "账号操作、语言、安装帮助、导入工具和导出工具现在集中在「设置」中。",
    },
    changes: {
      en: [
        "Added: Settings now gives you one place to manage account actions, language, app installation, task imports, and calendar exports.",
        "Added: Task import and export tools are now available from Settings, making them easier to find on desktop and mobile.",
        "Added: You can now change your password from Settings after confirming your current password.",
        "Added: Settings can remember up to five account usernames so switching accounts is faster without saving passwords.",
        "Added: You can add an email address in Settings and opt in to occasional task-related email notifications.",
        "Added: Forgot password now supports emailed reset links when email is configured for the server.",
        "Improved: The main toolbar and sidebar are cleaner, with daily navigation separated from account and setup tools.",
        "Improved: Account switching now asks for the selected account password each time, keeping saved account shortcuts safer.",
        "Improved: Help now explains where to find language, install, account, email, import, export, and password reset workflows.",
      ],
      zh: [
        "新增：「设置」现在集中管理账号操作、语言、应用安装、任务导入和日历导出。",
        "新增：任务导入和导出工具现在可在「设置」中使用，桌面和移动端都更容易找到。",
        "新增：现在可以在「设置」中确认当前密码后修改密码。",
        "新增：「设置」最多可记住五个账号用户名，切换账号更快且不会保存密码。",
        "新增：现在可以在「设置」中添加邮箱，并选择接收任务相关邮件通知。",
        "新增：当服务器已配置邮件时，忘记密码流程可通过邮件发送重置链接。",
        "改进：主工具栏和侧边栏更清爽，日常导航与账号、设置工具分开。",
        "改进：切换账号时每次都需要输入所选账号的密码，账号快捷入口更安全。",
        "改进：Help 现在说明语言、安装、账号、邮件、导入、导出和密码重置流程的位置。",
      ],
    },
  },
  {
    id: "2026-05-06-install-prompt-walkthrough-steps",
    version: "v2.9.2",
    releasedAt: "2026-05-06",
    title: {
      en: "One-tap Install and Clearer Walkthroughs",
      zh: "一键安装与更清晰的操作指引",
    },
    summary: {
      en: "Install app now launches the browser install prompt directly. Quick Walkthrough guides show real step-by-step instructions.",
      zh: "「安装应用」现在直接触发浏览器安装提示。快捷演示指南改为清晰的逐步操作说明。",
    },
    changes: {
      en: [
        "Improved: Install app triggers the browser install prompt directly — no extra steps needed on Chrome, Edge, or Android.",
        "Improved: On iPhone or iPad, tapping Install app shows the exact steps to add TaskTide to your Home Screen.",
        "Improved: All Quick Walkthrough guides now show clear step-by-step instructions instead of describing what a video shows.",
      ],
      zh: [
        "改进：「安装应用」现在直接触发浏览器安装提示——在 Chrome、Edge 或 Android 上无需额外操作。",
        "改进：在 iPhone 或 iPad 上点击「安装应用」，会显示将 TaskTide 添加到主屏幕的具体步骤。",
        "改进：所有快捷演示指南现在改为清晰的逐步操作说明，不再描述视频内容。",
      ],
    },
  },
  {
    id: "2026-05-06-confirm-delete-dialog-test-fix",
    version: "v2.9.1",
    releasedAt: "2026-05-06",
    title: {
      en: "Syllabus Delete Confirmation Fix",
      zh: "课程任务删除确认修复",
    },
    summary: {
      en: "Syllabus delete confirmation checks now match the button text shown to users.",
      zh: "课程任务删除确认检查现在与用户看到的按钮文字保持一致。",
    },
    changes: {
      en: [
        "Improved: Syllabus delete confirmation checks now better match the button text users see on screen.",
        "Fixed: The syllabus batch delete confirmation test now uses the translated action label, keeping release validation reliable.",
      ],
      zh: [
        "改进：课程任务删除确认检查现在更符合用户在屏幕上看到的按钮文字。",
        "修复：课程批量删除确认测试现在使用已翻译的操作标签，使发布验证更可靠。",
      ],
    },
  },
  {
    id: "2026-05-06-mobile-navigation-flat-design",
    version: "v2.9.0",
    releasedAt: "2026-05-06",
    title: {
      en: "Mobile Navigation and Design Refresh",
      zh: "移动端导航与界面焕新",
    },
    summary: {
      en: "TaskTide now has a cleaner flat design, better mobile spacing, and a bottom navigation bar that keeps every tab visible.",
      zh: "TaskTide 现在采用更清爽的扁平化设计，移动端间距更舒适，底部导航也能完整显示所有标签。",
    },
    changes: {
      en: [
        "Added: TaskTide now has a refreshed flat visual design with cleaner cards, clearer buttons, and easier-to-read mobile screens.",
        "Added: Mobile help now includes a walkthrough for using the bottom navigation.",
        "Improved: Mobile pages and dialogs now use larger touch targets, full-screen forms, and safer spacing near the bottom navigation.",
        "Fixed: Bottom navigation tabs are no longer cut off on small mobile screens.",
      ],
      zh: [
        "新增：TaskTide 现在采用焕新的扁平化视觉设计，卡片更清爽，按钮更清晰，手机端更易阅读。",
        "新增：移动端帮助现在包含底部导航使用演示。",
        "改进：移动端页面和对话框现在使用更大的触控区域、全屏表单，并在底部导航附近保留更安全的间距。",
        "修复：小屏手机上的底部导航标签不再被截断。",
      ],
    },
  },
  {
    id: "2026-05-06-syllabus-section-clarify-fix",
    version: "v2.8.1",
    releasedAt: "2026-05-06",
    title: {
      en: "Syllabus Import: Section Clarification Fix",
      zh: "课程大纲导入：课程 section 澄清修复",
    },
    summary: {
      en: "Automatic syllabus import now asks which section applies when a syllabus lists multiple section schedules.",
      zh: "当课程大纲列出多个 section 的不同安排时，自动导入现在会询问您属于哪个 section。",
    },
    changes: {
      en: [
        "Fixed: Automatic syllabus import now asks which course section applies when a syllabus includes multiple sections with different schedules.",
      ],
      zh: [
        "修复：当课程大纲包含多个 section 且安排不同时，自动课程大纲导入现在会询问应使用哪个 section。",
      ],
    },
  },
  {
    id: "2026-05-06-syllabus-clarify-quality",
    version: "v2.8.0",
    releasedAt: "2026-05-06",
    title: {
      en: "Syllabus Import: Clarify Before Extracting",
      zh: "课程大纲导入：提取前先澄清",
    },
    summary: {
      en: "Automatic syllabus import can now ask clarification questions before creating task drafts.",
      zh: "自动课程大纲导入现在可以在生成任务草稿前先提出澄清问题。",
    },
    changes: {
      en: [
        "Added: Automatic syllabus import can ask up to five short questions when dates, sections, or repeating patterns are unclear.",
        "Added: The Analyze with Claude option now shows a High Quality label so the recommended automatic path is easier to spot.",
        "Improved: Manual AI prompts now guide you through a clarify-first workflow before extracting tasks.",
        "Improved: Automatic analysis now uses a shorter, more focused request for faster syllabus task generation.",
      ],
      zh: [
        "新增：当日期、章节或重复安排不清楚时，自动课程大纲导入最多可提出五个简短问题。",
        "新增：“用 Claude 自动分析”现在显示“高质量”标签，方便识别推荐的自动路径。",
        "改进：手动 AI 提示词现在会先引导澄清问题，再提取任务。",
        "改进：自动分析现在使用更简洁聚焦的请求，让课程任务生成更顺畅。",
      ],
    },
  },
  {
    id: "2026-05-05-syllabus-max-tokens-fix",
    version: "v2.7.3",
    releasedAt: "2026-05-05",
    title: {
      en: "Syllabus Import: Large Syllabi Now Extract Correctly",
      zh: "课程大纲导入：大型大纲现可正确提取",
    },
    summary: {
      en: "Automatic analysis no longer returns empty results for syllabi with many entries.",
      zh: "自动分析不再对包含大量条目的大纲返回空结果。",
    },
    changes: {
      en: [
        "Fixed: Automatic syllabus analysis now reliably extracts all your course events, even for large syllabi with many assignments, lectures, and recurring obligations.",
      ],
      zh: [
        "修复：自动课程大纲分析现在可以可靠地提取所有课程事件，即使对于包含大量作业、讲座和周期性义务的大型大纲也不例外。",
      ],
    },
  },
  {
    id: "2026-05-05-syllabus-auto-draft-generation",
    version: "v2.7.2",
    releasedAt: "2026-05-05",
    title: {
      en: "Syllabus Import: Better Automatic Extraction",
      zh: "课程大纲导入：更好的自动提取"
    },
    summary: {
      en: "Analyze with Claude now uses the stronger draft-generation flow and looks for more kinds of coursework details.",
      zh: "“用 Claude 分析”现在使用更强的任务草稿生成流程，并会查找更多课程事项。"
    },
    changes: {
      en: [
        "Improved: Automatic syllabus import now looks for assignments, readings, prep work, recurring course obligations, and other academic planning items.",
        "Fixed: Analyze with Claude now uses the stronger draft-generation flow, making empty imports less likely when the syllabus contains usable coursework details."
      ],
      zh: [
        "改进：自动课程大纲导入现在会查找作业、阅读、准备工作、重复课程安排和其他学习规划事项。",
        "修复：“用 Claude 分析”现在使用更强的任务草稿生成流程，当课程大纲包含可用信息时更不容易导入为空。"
      ]
    }
  },
  {
    id: "2026-05-05-syllabus-auto-analysis-fix",
    version: "v2.7.1",
    releasedAt: "2026-05-05",
    title: {
      en: "Syllabus Import Analysis Fix",
      zh: "课程大纲导入分析修复"
    },
    summary: {
      en: "Automatic syllabus analysis now connects to Claude correctly when an API key is configured.",
      zh: "配置 API key 后，自动课程大纲分析现在可以正确连接 Claude。"
    },
    changes: {
      en: [
        "Fixed: Automatic syllabus analysis no longer fails from an invalid AI request when Claude generation is enabled."
      ],
      zh: [
        "修复：启用 Claude 生成后，自动课程大纲分析不再因无效 AI 请求而失败。"
      ]
    }
  },
  {
    id: "2026-05-05-syllabus-task-descriptions",
    version: "v2.7.0",
    releasedAt: "2026-05-05",
    title: {
      en: "Syllabus Import: Clearer Task Details",
      zh: "课程大纲导入：更清晰的任务详情"
    },
    summary: {
      en: "Syllabus imports now ask AI tools to include a short useful description for every generated task.",
      zh: "课程大纲导入现在会要求 AI 为每个生成任务提供简短有用的描述。"
    },
    changes: {
      en: [
        "Improved: Imported syllabus tasks now include clearer descriptions when generated by AI, so you can understand each task after it is added to your planner."
      ],
      zh: [
        "改进：通过 AI 生成的课程大纲任务现在会包含更清晰的描述，添加到计划后也更容易理解。"
      ]
    }
  },
  {
    id: "2026-05-05-syllabus-multifile-docx",
    version: "v2.6.0",
    releasedAt: "2026-05-05",
    title: {
      en: "Syllabus Import: Word Files & Multi-File Upload",
      zh: "课程大纲导入：支持 Word 文件与多文件上传"
    },
    summary: {
      en: "You can now upload Word documents and attach multiple files — mix PDFs, CSVs, and .docx files together, or combine them with pasted text in one import.",
      zh: "现在支持上传 Word 文档，还可以同时上传多个文件——PDF、CSV 和 .docx 文件可混合使用，也可与粘贴文本一起导入。"
    },
    changes: {
      en: [
        "Added: Word (.docx) files are now accepted in the Syllabus Import wizard.",
        "Added: Upload multiple files at once — each file appears as a removable chip before you proceed.",
        "Added: Paste text and attach files at the same time; all sources are combined when you click Next."
      ],
      zh: [
        "新增：课程大纲导入现已支持 Word（.docx）文件。",
        "新增：可一次上传多个文件，每个文件以可删除标签显示，确认后继续。",
        "新增：可同时粘贴文本并附加文件，点击下一步时所有内容自动合并。"
      ]
    }
  },
  {
    id: "2026-05-05-reminder-completion-toast-fix",
    version: "v2.5.2",
    releasedAt: "2026-05-05",
    title: {
      en: "Reminder Completion Fix",
      zh: "提醒完成提示修复"
    },
    summary: {
      en: "Completing a reminder now shows the correct confirmation instead of sometimes saying a reminder was created.",
      zh: "完成提醒时现在会显示正确确认，不再偶尔提示已创建提醒。"
    },
    changes: {
      en: [
        "Fixed: Completing a reminder no longer shows a mistaken \"Reminder created\" message."
      ],
      zh: [
        "修复：完成提醒时不再错误显示“提醒已创建”。"
      ]
    }
  },
  {
    id: "2026-05-05-add-task-id-fix",
    version: "v2.5.1",
    releasedAt: "2026-05-05",
    title: {
      en: "Add Task Fix",
      zh: "新增任务修复"
    },
    summary: {
      en: "Fixed a bug where adding a second task in the same session could silently overwrite the first one.",
      zh: "修复了在同一会话中添加第二个任务时，可能会静默覆盖第一个任务的问题。"
    },
    changes: {
      en: ["Fixed: Adding a task after a previous task was just created no longer silently replaces the first task."],
      zh: ["修复：在同一次使用中连续新增任务时，不再出现第一个任务被静默覆盖的问题。"]
    }
  },
  {
    id: "2026-05-05-syllabus-manual-wizard",
    version: "v2.5.0",
    releasedAt: "2026-05-05",
    title: {
      en: "Syllabus Import: Manual AI Path",
      zh: "课程大纲导入：手动 AI 路径"
    },
    summary: {
      en: "You can now import a syllabus using any AI — generate a prompt, paste it into ChatGPT or Claude, then paste the result back. Nothing leaves your browser.",
      zh: "您现在可以用任意 AI 导入课程大纲——生成提示词，粘贴到 ChatGPT 或 Claude，再把结果粘贴回来。数据不会离开您的浏览器。"
    },
    changes: {
      en: [
        "Added: Manual import path — generate a prompt and paste it into any AI; nothing is sent anywhere.",
        "Added: Study Preferences step for adding hints before the prompt is generated.",
        "Added: Pasted JSON is validated field-by-field with specific errors shown without losing your content.",
        "Added: Uploading an unsupported file (e.g. Excel) now shows a clear error with a tip to export to CSV first."
      ],
      zh: [
        "新增：手动导入路径——生成提示词并粘贴到任意 AI，数据不会发送到任何地方。",
        "新增：学习偏好步骤，可在生成提示词前添加说明。",
        "新增：粘贴的 JSON 会逐字段校验，出错时显示具体错误提示且不丢失已粘贴内容。",
        "新增：上传不支持的文件格式（如 Excel）时，现在会显示明确错误提示并建议先导出为 CSV。"
      ]
    }
  },
  {
    id: "2026-05-05-agent-guidance",
    version: "v2.4.1",
    releasedAt: "2026-05-05",
    title: {
      en: "Clearer Contributor Guidance",
      zh: "更清晰的贡献指引"
    },
    summary: {
      en: "TaskTide now has clearer guidance for keeping future updates consistent across user help, release notes, documentation, and tests.",
      zh: "TaskTide 现在有更清晰的指引，帮助后续更新在用户帮助、更新说明、文档和测试中保持一致。"
    },
    changes: {
      en: [
        "Improved: TaskTide now has clearer contributor guidance, helping future updates stay consistent across release notes, Help Center guidance, README documentation, development logs, and tests."
      ],
      zh: [
        "改进：TaskTide 现在有更清晰的贡献指引，帮助后续更新在更新说明、帮助中心指引、README 文档、开发日志和测试中保持一致。"
      ]
    }
  },
  {
    id: "2026-05-04-syllabus-batch-delete",
    version: "v2.4.0",
    releasedAt: "2026-05-04",
    title: {
      en: "Delete Entire Syllabus Import at Once",
      zh: "一键删除整批课程任务"
    },
    summary: {
      en: "When deleting a task from a syllabus import, you can now remove all tasks from that batch in one tap.",
      zh: "删除课程大纲导入的任务时，可以选择一次性删除该批次的全部任务。"
    },
    changes: {
      en: [
        "Added: A \"Delete all N syllabus tasks\" option appears in the delete dialog when the task was imported from a syllabus, letting you clear the entire batch at once."
      ],
      zh: [
        "新增：删除由课程大纲导入的任务时，对话框会显示\"删除全部 N 个课程任务\"选项，可一次性清除整批任务。"
      ]
    }
  },
  {
    id: "2026-05-04-syllabus-review-consent",
    version: "v2.3.0",
    releasedAt: "2026-05-04",
    title: {
      en: "Syllabus Import: Review & Consent",
      zh: "课程大纲导入：审核与确认"
    },
    summary: {
      en: "Review your extracted tasks before importing, confirm what gets sent to AI, and resume unfinished imports for up to 24 hours.",
      zh: "导入前可逐一审核提取的任务，确认发送给 AI 的内容，未完成的导入可在 24 小时内继续。"
    },
    changes: {
      en: [
        "Added: A review screen lets you inspect, edit, remove, or restore each extracted task before confirming the import.",
        "Added: A consent gate shows you exactly what text will be sent to Claude before any network call is made.",
        "Added: Your in-progress import is saved locally for 24 hours — reopen the wizard to resume where you left off.",
        "Added: Batch imports are capped at 200 tasks to keep the process fast and reliable."
      ],
      zh: [
        "新增：审核界面让您在确认导入前检查、编辑、删除或恢复每个提取的任务。",
        "新增：发送前的确认界面会显示即将发送给 Claude 的完整文本，由您决定是否继续。",
        "新增：未完成的导入会在本地保存 24 小时，重新打开向导即可继续。",
        "新增：批量导入上限为 200 个任务，确保导入过程快速可靠。"
      ]
    }
  },
  {
    id: "2026-05-04-syllabus-import-wizard",
    version: "v2.2.0",
    releasedAt: "2026-05-04",
    title: {
      en: "Syllabus Import Wizard",
      zh: "课程大纲导入向导"
    },
    summary: {
      en: "You can now open the Syllabus Import wizard from the sidebar. Paste or upload your course syllabus and let AI extract your tasks.",
      zh: "现在可以从侧边栏打开课程大纲导入向导。粘贴或上传课程大纲，让 AI 自动提取任务。"
    },
    changes: {
      en: [
        "Added: A new Import Syllabus button in the sidebar lets you paste syllabus text or upload a PDF or CSV file, analyze it with AI, and preview the extracted task drafts before they are added to your planner."
      ],
      zh: [
        "新增：侧边栏新增「导入课程大纲」按钮，可粘贴课程大纲文本或上传 PDF/CSV 文件，通过 AI 分析后预览提取的任务草稿，确认无误后再导入计划。"
      ]
    }
  },
  {
    id: "2026-05-04-syllabus-ai-engine",
    version: "v2.1.0",
    releasedAt: "2026-05-04",
    title: {
      en: "Syllabus Import — AI Engine Ready",
      zh: "课程表导入 — AI 分析引擎就绪"
    },
    summary: {
      en: "The AI that will read your course syllabus and turn it into tasks is now in place. The full import flow is coming soon.",
      zh: "用于读取课程大纲并自动生成任务的 AI 引擎已就绪，完整的导入流程即将上线。"
    },
    changes: {
      en: [
        "Added: Behind the scenes, the app can now send your syllabus text to an AI and receive a structured list of tasks back — ready for the upcoming import wizard."
      ],
      zh: [
        "新增：应用现在可在后台将您的课程大纲发送给 AI 进行分析，并返回结构化任务列表，为即将上线的导入向导做好准备。"
      ]
    }
  },
  {
    id: "2026-05-04-syllabus-import-foundation",
    version: "v2.0.0",
    releasedAt: "2026-05-04",
    title: {
      en: "Syllabus Import Coming Soon",
      zh: "课程表导入即将上线"
    },
    summary: {
      en: "Background work has been completed to support importing course syllabuses as tasks.",
      zh: "已完成课程表导入功能的底层支持，该功能即将上线。"
    },
    changes: {
      en: [
        "Added: PDF and CSV syllabus files can now be read entirely in your browser — your documents stay on your device."
      ],
      zh: [
        "新增：PDF 和 CSV 格式的课程大纲现在可在浏览器本地读取，您的文件不会离开您的设备。"
      ]
    }
  },
  {
    id: "2026-05-04-frontend-build-fix",
    version: "v1.25.2",
    releasedAt: "2026-05-04",
    title: {
      en: "Frontend Build Fix",
      zh: "修复前端构建问题"
    },
    summary: {
      en: "The frontend build is stable again after the offline fallback test update.",
      zh: "离线提示测试更新后，前端构建已恢复稳定。"
    },
    changes: {
      en: [
        "Fixed: The frontend build can complete again, so new planner updates can be released normally.",
        "Improved: Help Center now explains why an offline page message may appear instead of a blank screen."
      ],
      zh: [
        "修复：前端构建现在可以正常完成，新的计划器更新可以顺利发布。",
        "改进：帮助中心现在说明为什么离线时可能会看到页面提示，而不是空白页面。"
      ]
    }
  },
  {
    id: "2026-05-03-offline-blank-page-fix",
    version: "v1.25.1",
    releasedAt: "2026-05-03",
    title: {
      en: "Offline Navigation Fix",
      zh: "修复离线页面空白问题"
    },
    summary: {
      en: "Switching pages while offline no longer shows a blank screen.",
      zh: "离线状态下切换页面不再出现空白屏幕。"
    },
    changes: {
      en: [
        "Fixed: Navigating to an unvisited page while offline now shows a friendly message instead of a blank screen."
      ],
      zh: [
        "修复：离线状态下切换到未访问过的页面，现在会显示友好提示而非空白页面。"
      ]
    }
  },
  {
    id: "2026-05-03-stats-page",
    version: "v1.25.0",
    releasedAt: "2026-05-03",
    title: {
      en: "Dedicated Analytics Page",
      zh: "专属数据分析页面"
    },
    summary: {
      en: "Statistics and graphs have moved to their own dedicated Stats page, giving you a focused 30-day view of your task behaviour.",
      zh: "统计与图表已移至专属的 Stats 页面，为你提供更清晰的 30 天任务行为分析。"
    },
    changes: {
      en: [
        "Added: New Stats page showing your task activity over the past 30 days.",
        "Added: Summary cards for completed tasks, created tasks, completion rate, and overdue tasks.",
        "Added: 30-day daily trend bar chart with completed vs remaining tasks.",
        "Added: Side-by-side comparison of the current 30 days versus the previous 30 days.",
        "Added: Behaviour insights that highlight patterns such as your most productive day, backlog trends, and period-over-period changes.",
        "Added: Details section showing average daily completions, best and worst days, and backlog change.",
        "Improved: Today page is now focused only on daily tasks — statistics and graphs have moved to Stats."
      ],
      zh: [
        "新增：Stats 页面，展示过去 30 天的任务活动情况。",
        "新增：汇总卡片，包含已完成任务数、已创建任务数、完成率和逾期任务数。",
        "新增：30 天每日趋势柱状图，显示已完成与未完成任务对比。",
        "新增：当前 30 天与前 30 天的对比卡片。",
        "新增：行为洞察，自动提示效率最高的日期、积压变化趋势及周期对比。",
        "新增：详情区域，显示日均完成数、最佳与最差日期及积压变化。",
        "改进：Today 页面现在专注于当日任务，统计图表已移至 Stats 页面。"
      ]
    }
  },
  {
    id: "2026-05-03-ics-export",
    version: "v1.24.0",
    releasedAt: "2026-05-03",
    title: {
      en: "Export Tasks to Calendar",
      zh: "导出任务到日历"
    },
    summary: {
      en: "You can now download your tasks as a .ics file and import them into any calendar app.",
      zh: "您现在可以将任务下载为 .ics 文件，并导入到任意日历应用中。"
    },
    changes: {
      en: [
        "Added: Export your tasks as a .ics calendar file compatible with Apple Calendar, Google Calendar, Outlook, and more.",
        "Added: Choose to export all tasks, incomplete tasks only, or tasks within a date range before downloading."
      ],
      zh: [
        "新增：将任务导出为 .ics 日历文件，兼容 Apple 日历、Google 日历、Outlook 等应用。",
        "新增：导出前可选择包含所有任务、仅未完成任务，或指定日期范围内的任务。"
      ]
    }
  },
  {
    id: "2026-05-03-ui-improvements",
    version: "v1.23.0",
    releasedAt: "2026-05-03",
    title: {
      en: "Smarter Feedback & Polished UI",
      zh: "操作反馈与界面优化"
    },
    summary: {
      en: "Task and reminder actions now confirm with a brief toast message, and the Today page got a visual refresh with cleaner section headers and stat chips.",
      zh: "任务和提醒操作现在会显示简短的确认提示，Today 页面的区块标题和统计数据也焕然一新。"
    },
    changes: {
      en: [
        "Added: Creating, updating, completing, or deleting a task now shows a brief confirmation toast.",
        "Added: Creating or updating a reminder also confirms with a toast.",
        "Added: ICS import result is now shown as a toast instead of a banner.",
        "Improved: Reminders empty state now includes an Add Reminder button.",
        "Improved: Today section headers now show a color accent bar, task count, and divider line.",
        "Improved: Productivity Stats header replaced its text description with compact color-coded stat chips.",
        "Improved: Active and Completed task count badges now use color to distinguish at a glance.",
        "Improved: Today empty state now shows a welcoming icon above the message."
      ],
      zh: [
        "新增：创建、更新、完成或删除任务后，现在会显示简短的确认提示。",
        "新增：创建或更新提醒时也会显示提示。",
        "新增：ICS 导入结果现在以提示方式显示，不再留横幅。",
        "改进：提醒空状态页面现在包含「添加提醒」按钮。",
        "改进：Today 区块标题现在带有颜色标记、任务数量和分隔线。",
        "改进：效率统计标题栏用简洁的彩色标签替换了文字描述。",
        "改进：进行中与已完成任务计数徽章现在用颜色加以区分。",
        "改进：Today 空状态页面现在在提示文字上方显示一个欢迎图标。"
      ]
    }
  },
  {
    id: "2026-05-03-tooltip-mobile-polish",
    version: "v1.22.1",
    releasedAt: "2026-05-03",
    title: {
      en: "Polished Tooltips",
      zh: "提示样式优化"
    },
    summary: {
      en: "Tooltips now look great on every screen and respond better to touch on mobile.",
      zh: "提示气泡现在在任何屏幕上都更美观，并更好地响应移动端触摸操作。"
    },
    changes: {
      en: [
        "Improved: Tooltips now display with a polished dark design, directional arrow, and soft blur effect.",
        "Improved: Tooltips on mobile respond to long-press more quickly and stay visible for 2 seconds after you lift your finger.",
        "Improved: Top navigation bar tooltips now always open downward so they are never cut off on small screens."
      ],
      zh: [
        "改进：提示气泡现在采用精致的深色设计，带有方向箭头和柔和的模糊效果。",
        "改进：移动端提示现在对长按响应更快，松开手指后会保持显示 2 秒。",
        "改进：顶部导航栏的提示始终向下弹出，不再在小屏幕上被截断。"
      ]
    }
  },
  {
    id: "2026-05-03-onboarding-tour-redesign",
    version: "v1.22.0",
    releasedAt: "2026-05-03",
    title: {
      en: "Redesigned App Tour",
      zh: "全新应用引导流程"
    },
    summary: {
      en: "The first-time tour now walks you through TaskTide in the order you use it, with interactive navigation steps and a notification setup tip.",
      zh: "新手引导现在按使用顺序带你了解 TaskTide，包含互动导航步骤和通知设置提示。"
    },
    changes: {
      en: [
        "Added: Reordered tour starting with adding a task, then language, download, Week view, Help Center, and notifications.",
        "Added: Week and Help Center steps require you to tap the real button, so you learn by doing.",
        "Added: Final tour step highlights the notification toggle inside Help Center.",
        "Improved: Tour tooltips now show a title and description, fit mobile screens, and scroll targets into view automatically.",
        "Fixed: Notification step waits for Help Center to fully load before highlighting the button."
      ],
      zh: [
        "新增：引导顺序调整为：添加任务、切换语言、下载应用、周视图、帮助中心、通知设置。",
        "新增：周视图和帮助中心步骤需要你点击真实按钮，边做边学。",
        "新增：最后一步高亮帮助中心内的通知开关。",
        "改进：引导提示现在显示标题和说明，适配移动端，并自动将目标滚动到可见区域。",
        "修复：通知步骤会等待帮助中心完全加载后再高亮按钮。"
      ]
    }
  },
  {
    id: "2026-05-02-explicit-task-notifications",
    version: "v1.21.0",
    releasedAt: "2026-05-02",
    title: {
      en: "User-controlled Task Notifications",
      zh: "由用户控制的 Task Notifications"
    },
    summary: {
      en: "TaskTide now asks for Task Notifications only after users choose to enable them from Help.",
      zh: "TaskTide 现在只会在用户从 Help 主动开启后请求 Task Notifications。"
    },
    changes: {
      en: [
        "Added a Help Center control for enabling or disabling Task Notifications on the current browser or device.",
        "Improved notification setup so TaskTide no longer asks immediately after login, page load, or session restore.",
        "Fixed notification guidance around task alerts, task start reminders, and daily task check-ins."
      ],
      zh: [
        "新增 Help Center 控制项，可在当前浏览器或设备开启或关闭 Task Notifications。",
        "改进通知设置流程，TaskTide 不再在登录、页面加载或会话恢复后立即询问。",
        "修正通知说明，明确用于 task alerts、task start reminders 和 daily task check-ins。"
      ]
    }
  },
  {
    id: "2026-05-02-lazy-loaded-planner-pages",
    version: "v1.20.0",
    releasedAt: "2026-05-02",
    title: {
      en: "Faster first app load",
      zh: "更快的首次加载"
    },
    summary: {
      en: "TaskTide now downloads less code for the first screen and loads heavier planner areas only when you open them.",
      zh: "TaskTide 现在首次打开时下载更少代码，并在打开较重的计划区域时再加载它们。"
    },
    changes: {
      en: [
        "Added on-demand loading for Week, Month, Help Center, Reminders, and Updates.",
        "Improved first-load performance by splitting MUI and calendar code into cacheable bundles.",
        "Fixed the oversized main app bundle so the production build no longer reports a large-entry warning."
      ],
      zh: [
        "新增 Week、Month、Help Center、Reminders 和 Updates 的按需加载。",
        "改进首次加载性能，将 MUI 和日历代码拆分成可缓存的包。",
        "修复主应用包过大的问题，生产构建不再报告大型入口警告。"
      ]
    }
  },
  {
    id: "2026-05-02-offline-sync-conflict-checks",
    version: "v1.19.4",
    releasedAt: "2026-05-02",
    title: {
      en: "Smarter offline task sync",
      zh: "更智能的离线任务同步"
    },
    summary: {
      en: "TaskTide now handles repeated offline task changes more carefully before syncing them back online.",
      zh: "TaskTide 现在会更谨慎地处理重复的离线任务修改，再同步回线上。"
    },
    changes: {
      en: [
        "Improved offline editing so repeated changes to the same task sync as one latest update.",
        "Improved multi-device safety by checking whether a task changed online before replaying an offline edit.",
        "Fixed stale offline updates so they no longer silently overwrite newer server task changes."
      ],
      zh: [
        "改进离线编辑，同一个任务的多次修改会作为最新一次更新同步。",
        "改进多设备安全性，在重放离线修改前会检查任务是否已在线上变化。",
        "修复过期离线更新，避免静默覆盖服务器上更新的任务。"
      ]
    }
  },
  {
    id: "2026-05-02-auth-input-validation",
    version: "v1.19.3",
    releasedAt: "2026-05-02",
    title: {
      en: "Clearer account setup",
      zh: "更清晰的账号创建"
    },
    summary: {
      en: "TaskTide now gives clearer account setup guidance and prevents common username and password mistakes.",
      zh: "TaskTide 现在提供更清晰的账号创建提示，并避免常见的用户名和密码错误。"
    },
    changes: {
      en: [
        "Improved account creation by removing extra spaces from usernames.",
        "Improved sign-in by matching usernames even when letter casing differs.",
        "Fixed weak or blank account inputs so users see clear guidance before an account is created."
      ],
      zh: [
        "改进账号创建，会去除用户名前后的多余空格。",
        "改进登录体验，即使用户名大小写不同也能匹配账号。",
        "修复空白或过弱的账号输入，让用户在创建账号前看到清楚提示。"
      ]
    }
  },
  {
    id: "2026-05-02-lint-quality-fix",
    version: "v1.19.2",
    releasedAt: "2026-05-02",
    title: {
      en: "Cleaner planner maintenance",
      zh: "更清晰的计划器维护"
    },
    summary: {
      en: "TaskTide is easier to maintain and verify before future updates reach users.",
      zh: "TaskTide 现在更容易在后续更新发布前进行维护和检查。"
    },
    changes: {
      en: [
        "Improved update readiness by keeping the frontend lint check clean.",
        "Fixed maintenance warnings that could hide future planner quality issues."
      ],
      zh: [
        "改进更新准备流程，让前端代码检查保持干净。",
        "修复可能掩盖后续计划器质量问题的维护警告。"
      ]
    }
  },
  {
    id: "2026-05-01-csrf-safe-session-writes",
    version: "v1.19.1",
    releasedAt: "2026-05-01",
    title: {
      en: "Safer session updates",
      zh: "更安全的会话更新"
    },
    summary: {
      en: "TaskTide now adds stronger browser-request checks around signed-in changes while keeping the planner flow the same.",
      zh: "TaskTide 现在为登录后的更改加入更强的浏览器请求检查，同时保持原有计划流程不变。"
    },
    changes: {
      en: [
        "Improved account and planner safety for signed-in changes.",
        "Fixed browser requests from untrusted pages so they cannot use an existing TaskTide session to change planner data."
      ],
      zh: [
        "改进登录后修改账号和计划内容时的安全性。",
        "修复来自不受信任页面的浏览器请求，避免它们使用现有 TaskTide 会话修改计划数据。"
      ]
    }
  },
  {
    id: "2026-04-30-offline-task-editing",
    version: "v1.19.0",
    releasedAt: "2026-04-30",
    title: {
      en: "Offline task editing",
      zh: "离线任务编辑"
    },
    summary: {
      en: "Installed TaskTide sessions can now reopen cached tasks offline and keep task changes queued until the API is available again.",
      zh: "已安装的 TaskTide 现在可以离线重新打开缓存任务，并在 API 恢复后同步任务修改。"
    },
    changes: {
      en: [
        "Added offline task caching for signed-in browsers and installed web apps.",
        "Added queued task create, update, and delete sync when the API is unavailable.",
        "Updated app-shell caching so installed TaskTide sessions can start from a cached page offline."
      ],
      zh: [
        "新增已登录浏览器和已安装网页应用的离线任务缓存。",
        "新增 API 不可用时的任务新增、更新和删除排队同步。",
        "更新应用外壳缓存，让已安装的 TaskTide 离线时也能从缓存页面启动。"
      ]
    }
  },
  {
    id: "2026-04-30-install-web-app-coach-mark",
    version: "v1.18.4",
    releasedAt: "2026-04-30",
    title: {
      en: "Install app coach mark",
      zh: "安装应用引导提示"
    },
    summary: {
      en: "First-time users now see where to learn how to add TaskTide to their device.",
      zh: "首次使用的用户现在可以看到在哪里学习如何把 TaskTide 添加到设备上。"
    },
    changes: {
      en: [
        "Added an Install app entry point in the app shell.",
        "Added a first-run coach mark that points to the Install app guide.",
        "Improved Help Center guidance for opening TaskTide as an installed web app."
      ],
      zh: [
        "在应用外壳中新增安装应用入口。",
        "新增首次使用时指向安装应用指引的引导提示。",
        "改进帮助中心中关于以已安装网页应用方式打开 TaskTide 的说明。"
      ]
    }
  },
  {
    id: "2026-04-30-help-center-coach-mark",
    version: "v1.18.3",
    releasedAt: "2026-04-30",
    title: {
      en: "Help Center coach mark",
      zh: "帮助中心引导提示"
    },
    summary: {
      en: "First-time users now get a clearer pointer to the Help Center, where most TaskTide features are introduced.",
      zh: "首次使用的用户现在会更清楚地看到帮助中心入口，那里介绍了 TaskTide 的大多数功能。"
    },
    changes: {
      en: [
        "Added a first-run coach mark that points to Help Center.",
        "Improved onboarding so users can find walkthroughs and common answers earlier."
      ],
      zh: [
        "新增首次使用时指向帮助中心的引导提示。",
        "改进新手引导，让用户更早找到演示和常见答案。"
      ]
    }
  },
  {
    id: "2026-04-30-hosted-login-session-fix",
    version: "v1.18.1",
    releasedAt: "2026-04-30",
    title: {
      en: "Hosted login session fix",
      zh: "托管版登录会话修复"
    },
    summary: {
      en: "Hosted TaskTide deployments now keep users signed in when the frontend and backend run on different hostnames.",
      zh: "当前端和后端部署在不同主机名时，托管版 TaskTide 现在也会在登录后保持登录状态。"
    },
    changes: {
      en: [
        "Added automatic cross-site session cookie handling for hosted frontend and backend deployments.",
        "Updated deployment guidance so secure cookie overrides are only needed for custom cases.",
        "Fixed hosted web login sessions so users are no longer sent back to the login page immediately after signing in."
      ],
      zh: [
        "新增面向托管前后端分离部署的跨站会话 Cookie 自动处理。",
        "更新部署说明，只有自定义场景才需要手动覆盖安全 Cookie 设置。",
        "修复托管网页登录会话，用户登录后不再立刻被带回登录页。"
      ]
    }
  },
  {
    id: "2026-04-30-language-switch-coach-mark",
    version: "v1.18.0",
    releasedAt: "2026-04-30",
    title: {
      en: "Language switch coach mark",
      zh: "语言切换引导提示"
    },
    summary: {
      en: "First-time users now see a coach mark that points to the TaskTide language switch before the rest of the onboarding tour.",
      zh: "首次使用的用户现在会先看到指向 TaskTide 语言切换按钮的引导提示，然后再继续完成其他新手引导。"
    },
    changes: {
      en: [
        "Added a first-run coach mark for the language switch.",
        "Improved coach-mark targeting so the tour uses the visible desktop or mobile language control.",
        "Updated Help Center and README guidance to mention the in-app language switch."
      ],
      zh: [
        "新增首次使用时的语言切换按钮引导提示。",
        "改进引导提示定位，让引导使用桌面端或移动端当前可见的语言控件。",
        "更新帮助中心和 README 说明，补充应用内语言切换入口。"
      ]
    }
  },
  {
    id: "2026-04-30-tasktide-brand-update",
    version: "v1.17.0",
    releasedAt: "2026-04-30",
    title: {
      en: "TaskTide brand update",
      zh: "TaskTide 品牌更新"
    },
    summary: {
      en: "The planner now uses the TaskTide name across the web app, install metadata, notifications, and support content.",
      zh: "计划器现在在网页应用、安装信息、通知和帮助内容中统一使用 TaskTide 名称。"
    },
    changes: {
      en: [
        "Added TaskTide branding across the app shell, login screen, browser title, install manifest, and service worker notifications.",
        "Updated Help Center setup guidance so install and notification steps refer directly to TaskTide.",
        "Fixed legacy project identifiers in package metadata, backup metadata, session cookies, onboarding keys, and local browser profile keys."
      ],
      zh: [
        "在应用外壳、登录页、浏览器标题、安装清单和服务工作线程通知中统一加入 TaskTide 品牌。",
        "更新帮助中心设置说明，让安装和通知步骤直接指向 TaskTide。",
        "修复包元数据、备份元数据、会话 Cookie、新手引导键和本地浏览器资料键中的旧项目标识。"
      ]
    }
  },
  {
    id: "2026-04-30-http-only-cookie-sessions",
    version: "v1.16.0",
    releasedAt: "2026-04-30",
    title: {
      en: "HttpOnly cookie sessions",
      zh: "HttpOnly Cookie 会话"
    },
    summary: {
      en: "Authentication now uses server-managed HttpOnly cookies, keeping the JWT out of frontend storage while preserving the existing planner session flow.",
      zh: "认证现在改为使用服务器管理的 HttpOnly Cookie，在保留现有会话体验的同时，把 JWT 移出了前端存储。"
    },
    changes: {
      en: [
        "Added HttpOnly cookie-based login sessions so the browser no longer keeps the JWT in frontend storage.",
        "Improved protected frontend requests by switching them to browser credential mode.",
        "Updated local development to use the Vite `/api` proxy so cookie-based auth works during frontend development."
      ],
      zh: [
        "新增基于 HttpOnly Cookie 的登录会话，让浏览器不再把 JWT 保存在前端存储中。",
        "改进前端受保护请求，统一改为使用浏览器凭据模式。",
        "更新本地开发方式，使用 Vite `/api` 代理，让基于 Cookie 的认证在前端开发期间也能正常工作。"
      ]
    }
  },
  {
    id: "2026-04-29-month-route-sync-fix",
    version: "v1.15.1",
    releasedAt: "2026-04-29",
    title: {
      en: "Month route synchronization fix",
      zh: "Month 路由同步修复"
    },
    summary: {
      en: "Month now opens on the month that matches the selected planner date so day-cell navigation stays aligned with the active route.",
      zh: "Month 现在会打开与当前规划日期一致的月份，让日期格点击跳转始终与当前路由保持一致。"
    },
    changes: {
      en: [
        "Fixed Month so the visible calendar month now follows the selected `?date=` route.",
        "Fixed day-cell navigation so clicking a visible day number no longer jumps to the same date number from the previous month grid."
      ],
      zh: [
        "修复 Month 页面，使可见月份现在会跟随当前选中的 `?date=` 路由。",
        "修复日期格跳转，点击可见日期数字时不再误跳到上个月网格中的同号日期。"
      ]
    }
  },
  {
    id: "2026-04-29-onboarding-and-help-walkthroughs",
    version: "v1.15.0",
    releasedAt: "2026-04-29",
    title: {
      en: "Onboarding and help walkthroughs",
      zh: "新手引导与帮助演示"
    },
    summary: {
      en: "New users now get a short activation flow, and the Help Center now offers focused walkthroughs for key planner actions.",
      zh: "新用户现在会看到简短的新手引导，同时帮助中心也新增了面向关键操作的快捷演示。"
    },
    changes: {
      en: [
        "Added a first-run onboarding tooltip flow for adding a task, locating the Today task area, and opening Week view.",
        "Added question-driven Help Center walkthroughs with short modal steps for add-task, drag-to-add, task-list, and Week-view actions.",
        "Updated the Week page so users can jump straight into the drag-to-add walkthrough from a contextual help action."
      ],
      zh: [
        "新增首次使用引导提示，帮助用户完成添加任务、定位 Today 任务区以及打开 Week 视图。",
        "帮助中心新增按问题触发的快捷演示，通过简短弹窗步骤说明添加任务、拖动创建任务、查看任务列表和打开 Week 视图。",
        "更新 Week 页面，加入上下文帮助入口，让用户可以直接打开拖动创建任务的演示。"
      ]
    }
  },
  {
    id: "2026-04-29-categorized-release-notes",
    version: "v1.14.3",
    releasedAt: "2026-04-29",
    title: {
      en: "Categorized release notes",
      zh: "分类版本说明"
    },
    summary: {
      en: "The release history now follows a clearer product-update format with grouped sections for new features, improvements, and bug fixes.",
      zh: "版本历史现在采用更清晰的产品更新格式，并按新功能、改进与问题修复分组展示。"
    },
    changes: {
      en: [
        "Updated the release history so each entry uses a clearer product-announcement structure.",
        "Improved the in-app Updates center so changes are grouped under category headings instead of one flat list.",
        "Updated repository documentation so the public release notes and in-app release history stay aligned."
      ],
      zh: [
        "更新版本历史，让每条记录都使用更清晰的产品公告结构。",
        "改进应用内更新中心，让变更内容按分类标题分组展示，而不是平铺在一个列表中。",
        "更新仓库文档，让公开版本说明与应用内版本历史保持一致。"
      ]
    }
  },
  {
    id: "2026-04-29-help-center-notification-recovery",
    version: "v1.14.2",
    releasedAt: "2026-04-29",
    title: {
      en: "Help Center notification recovery pitch",
      zh: "帮助中心通知恢复提示"
    },
    summary: {
      en: "The Help Center now explains how to recover push notifications after VAPID key changes or stale device subscriptions.",
      zh: "帮助中心现在会说明在 VAPID 密钥变更或设备订阅失效后，如何恢复推送通知。"
    },
    changes: {
      en: [
        "Added a Help Center pitch that explains the recovery flow after push-key changes.",
        "Explained that old stored subscriptions should be cleared before devices subscribe again.",
        "Clarified that each browser or installed phone app must re-enable notifications to create a fresh subscription."
      ],
      zh: [
        "在帮助中心新增推送密钥变更后的恢复说明提示。",
        "说明设备重新订阅前，应先清除数据库中的旧订阅记录。",
        "补充说明每个浏览器或已安装的手机网页应用都需要重新允许通知，才能创建新的订阅。"
      ]
    }
  },
  {
    id: "2026-04-29-today-move-tomorrow-date-fix",
    version: "v1.14.1",
    releasedAt: "2026-04-29",
    title: {
      en: "Today date-move fix",
      zh: "Today 日期移动修复"
    },
    summary: {
      en: "Moving a one-time task to Tomorrow from a future Today date now follows the day you are viewing instead of jumping an extra day.",
      zh: "在 Today 的未来日期里把一次性任务移到 Tomorrow 时，现在会按照你正在查看的日期移动，而不会多跳一天。"
    },
    changes: {
      en: [
        "Fixed Today so the To Tomorrow action uses the selected day in the header instead of the machine's current day.",
        "Kept one-time task ranges aligned when they are moved forward from a viewed future day.",
        "Updated help and release copy so the reschedule behavior is clearer in the app."
      ],
      zh: [
        "修复 Today 中的 To Tomorrow 操作，让它基于页头当前查看的日期，而不是设备当前日期。",
        "让一次性任务从未来查看日向后移动时，仍能保持原有日期范围对齐。",
        "更新帮助与版本说明文案，让任务移动行为在应用内更清晰。"
      ]
    }
  },
  {
    id: "2026-04-28-background-push-notifications",
    version: "v1.14.0",
    releasedAt: "2026-04-28",
    title: {
      en: "Background push notifications",
      zh: "后台推送通知"
    },
    summary: {
      en: "The planner can now deliver daily and task-start alerts through background Web Push on supported desktop browsers and installed mobile web apps.",
      zh: "计划器现在可以在受支持的桌面浏览器和已安装的移动端网页应用中，通过后台 Web Push 发送每日与任务开始提醒。"
    },
    changes: {
      en: [
        "Added a service-worker push flow so desktop browsers can receive notifications even when the planner tab is not open.",
        "Added installable mobile web-app notification support for supported home-screen installs.",
        "Kept an in-page notification fallback for browsers that still lack background Web Push support."
      ],
      zh: [
        "新增基于 Service Worker 的推送流程，让桌面浏览器在计划器标签页未打开时也能收到通知。",
        "为受支持的主屏幕安装版网页应用新增移动端通知支持。",
        "为仍不支持后台 Web Push 的浏览器保留页内通知兜底方案。"
      ]
    }
  },
  {
    id: "2026-04-28-mobile-week-cross-day-range-fix",
    version: "v1.13.1",
    releasedAt: "2026-04-28",
    title: {
      en: "Cross-day week range creation fix",
      zh: "跨天周视图范围创建修复"
    },
    summary: {
      en: "Mobile Week drag-to-create now preserves the end date when a selected time range crosses into the next day.",
      zh: "移动端 Week 拖拽创建任务时，如果选区跨到下一天，现在会正确保留结束日期。"
    },
    changes: {
      en: [
        "Keep the selected end date when a mobile Week time-grid range crosses midnight.",
        "Create cross-day tasks from mobile Week with the correct begin date, end date, and times.",
        "Cleaned up older public ICS release wording so current multi-day support is no longer contradicted."
      ],
      zh: [
        "当移动端 Week 时间网格选区跨过午夜时，保留所选结束日期。",
        "让移动端 Week 创建跨天任务时使用正确的开始日期、结束日期与时间。",
        "清理较早版本中的公开 ICS 说明，避免与当前的跨天支持能力相矛盾。"
      ]
    }
  },
  {
    id: "2026-04-28-multi-day-events",
    version: "v1.13.0",
    releasedAt: "2026-04-28",
    title: {
      en: "Multi-day planner events",
      zh: "跨天计划事件"
    },
    summary: {
      en: "One-time tasks can now span multiple days across Today, Week, Month, and ICS imports.",
      zh: "一次性任务现在可以在 Today、Week、Month 与 ICS 导入中跨越多天显示。"
    },
    changes: {
      en: [
        "Added an end-date flow for one-time tasks so one task can cover multiple days.",
        "Show multi-day tasks across Today, Week, and Month instead of limiting them to the first day only.",
        "Import multi-day all-day ICS calendar events into planner tasks instead of skipping them."
      ],
      zh: [
        "为一次性任务新增结束日期流程，让同一个任务可以覆盖多天。",
        "让跨天任务能在 Today、Week 与 Month 中持续显示，而不再只落在第一天。",
        "将跨天的全天 ICS 日历事件导入为计划任务，而不再跳过。"
      ]
    }
  },
  {
    id: "2026-04-28-ics-import-multi-day-skip-clarity",
    version: "v1.12.1",
    releasedAt: "2026-04-28",
    title: {
      en: "Clearer ICS import feedback",
      zh: "更清晰的 ICS 导入反馈"
    },
    summary: {
      en: "Early ICS import feedback became clearer so skipped unsupported entries were easier to understand.",
      zh: "早期的 ICS 导入反馈变得更清晰，让被跳过的暂不支持条目更容易理解。"
    },
    changes: {
      en: [
        "Improved the import result message when unsupported calendar entries were skipped.",
        "Reduced generic failure wording during early ICS import flows.",
        "Clarified public docs around early ICS import behavior."
      ],
      zh: [
        "当导入跳过暂不支持的日历条目时，改进结果提示信息。",
        "减少早期 ICS 导入流程中的泛化失败文案。",
        "补充公开文档说明，让早期 ICS 导入行为更容易理解。"
      ]
    }
  },
  {
    id: "2026-04-28-ics-import",
    version: "v1.12.0",
    releasedAt: "2026-04-28",
    title: {
      en: "ICS calendar import",
      zh: "ICS 日历导入"
    },
    summary: {
      en: "Today can now import supported `.ics` calendar files into planner tasks, including recurring schedules and skipped-entry reporting.",
      zh: "Today 现在可以把受支持的 `.ics` 日历文件导入为计划任务，并支持重复规则转换与跳过条目提示。"
    },
    changes: {
      en: [
        "Added an Import ICS action to Today so calendar exports can become planner tasks in one step.",
        "Kept imported titles, notes, locations, all-day dates, same-day times, and supported daily, weekly, monthly, or yearly repeat rules.",
        "Show import feedback after each file, including when unsupported entries were skipped."
      ],
      zh: [
        "在 Today 页面新增 Import ICS 操作，让日历导出文件可以一步转换成计划任务。",
        "导入时会保留标题、备注、地点、全天日期、同日时间，以及受支持的每天、每周、每月、每年重复规则。",
        "每次导入后都会显示反馈，并在有条目被跳过时给出提示。"
      ]
    }
  },
  {
    id: "2026-04-27-task-completion-and-recurring-delete-alignment",
    version: "v1.11.2",
    releasedAt: "2026-04-27",
    title: {
      en: "Task completion and recurring delete alignment",
      zh: "任务完成与重复删除逻辑对齐"
    },
    summary: {
      en: "One-time task completion now leaves active views more reliably, and recurring task deletion now uses the same day-only versus full-series flow in Today and Week.",
      zh: "一次性任务完成后会更稳定地从活跃视图中移除，同时重复任务删除现在会在 Today 与 Week 中统一提供“仅这一天”与“整个系列”的流程。"
    },
    changes: {
      en: [
        "Fixed one-time task completion handling so completed tasks leave active planner views consistently.",
        "Added a repeating-task delete choice so you can remove only one occurrence or the full series from the shared task editor.",
        "Changed the task editor edit action wording from Done to Save to keep completion and editing separate."
      ],
      zh: [
        "修复了一次性任务完成后的处理逻辑，让已完成任务能稳定地从活跃视图中消失。",
        "为重复任务新增删除范围选择，可在共享任务编辑器中删除单次出现或整个系列。",
        "将任务编辑器中的编辑提交文案从“完成”改为“保存”，让完成任务与编辑任务的含义分开。"
      ]
    }
  },
  {
    id: "2026-04-27-recurring-task-edit-build-stability",
    version: "v1.11.1",
    releasedAt: "2026-04-27",
    title: {
      en: "Recurring edit stability update",
      zh: "重复任务编辑稳定性更新"
    },
    summary: {
      en: "Single-day edits for repeating tasks now save more reliably, and the Week page ships with a cleaner production build path.",
      zh: "重复任务的单日编辑现在保存得更稳定，同时 Week 页面也使用了更干净的生产构建路径。"
    },
    changes: {
      en: [
        "Improved single-day save handling for repeating tasks in the shared planner collection flow.",
        "Cleaned up the Week event renderer so production builds stay stable."
      ],
      zh: [
        "改进了重复任务在共享任务集合流程中的单日保存处理。",
        "清理了 Week 事件渲染逻辑，让生产构建保持稳定。"
      ]
    }
  },
  {
    id: "2026-04-27-collapsed-today-stats-panel",
    version: "v1.11.0",
    releasedAt: "2026-04-27",
    title: {
      en: "Expandable Today insights",
      zh: "可展开的 Today 效率概览"
    },
    summary: {
      en: "Today now starts with a compact productivity pitch and opens the full statistics and chart view only when you ask for it.",
      zh: "Today 现在会先显示一个精简的效率提示，并只在你主动查看时展开完整的统计与图表。"
    },
    changes: {
      en: [
        "Folded the Today productivity section by default so the page stays lighter until you open the full stats view.",
        "Added a quick productivity pitch with a one-click View Stats and Visualization action.",
        "Kept the selected-day, 7-day, 30-day, and 7-day chart insights available on demand."
      ],
      zh: [
        "默认将 Today 的效率区折叠起来，让页面在你展开完整统计前保持更轻量。",
        "新增精简的效率提示，并提供一键查看统计与图表的入口。",
        "所选日期、最近 7 天、最近 30 天以及 7 天图表的完整信息仍会在需要时展开。"
      ]
    }
  },
  {
    id: "2026-04-27-today-chart-and-public-release-note-cleanup",
    version: "v1.10.1",
    releasedAt: "2026-04-27",
    title: {
      en: "Clearer Today insights",
      zh: "更清晰的 Today 效率概览"
    },
    summary: {
      en: "Today now shows a clearer 7-day productivity chart, the Week header is cleaner, and the Updates center uses more public-facing release wording.",
      zh: "Today 现在会显示更清晰的 7 天效率图表，Week 页头也更简洁，同时更新中心改用了更适合公开展示的版本说明。"
    },
    changes: {
      en: [
        "Replaced the old completed-history block on Today with a clearer 7-day productivity chart.",
        "Kept the selected-day, 7-day, and 30-day completion summaries while making progress easier to scan at a glance.",
        "Removed extra Week header hint labels for a cleaner calendar header.",
        "Simplified public update notes so the Updates center focuses on product changes instead of internal implementation details."
      ],
      zh: [
        "将 Today 页面原来的已完成历史区替换为更清晰的 7 天效率图表。",
        "保留所选日期、最近 7 天与最近 30 天的完成汇总，同时让进度更容易一眼看懂。",
        "移除了 Week 页头中额外的提示标签，让日历页头更简洁。",
        "简化公开版本说明，让更新中心聚焦于产品变化，而不是内部实现细节。"
      ]
    }
  },
  {
    id: "2026-04-27-admin-help-review-and-task-insights",
    version: "v1.10.0",
    releasedAt: "2026-04-27",
    title: {
      en: "Admin help review and task insights",
      zh: "管理员帮助审核与任务效率概览"
    },
    summary: {
      en: "The Help Center now supports admin review, Week renders repeating events more efficiently, and Today handles completed tasks with clearer productivity tracking.",
      zh: "帮助中心现已支持管理员审核，Week 对重复事件的渲染更高效，Today 也能以更清晰的方式追踪已完成任务与效率表现。"
    },
    changes: {
      en: [
        "Added admin review mode in the Help Center so admins can review and remove submitted questions while each standard user only sees their own questions.",
        "Improved Week performance by generating repeating events only for the visible date range.",
        "Completed tasks now leave active Today, Week, Month, and reminder flows immediately after completion.",
        "Added Today productivity summaries for the selected day, the last 7 days, and the last 30 days.",
        "Kept completed task data available for 30 days before automatic cleanup."
      ],
      zh: [
        "帮助中心新增管理员审核模式，管理员可以查看并删除用户提交的问题，而普通用户仍只会看到自己的提问。",
        "通过只生成当前可见日期范围内的重复事件，提升了 Week 页面性能。",
        "任务完成后会立刻从 Today、Week、Month 与提醒相关的进行中视图中消失。",
        "Today 页面新增所选日期、最近 7 天与最近 30 天的效率汇总。",
        "已完成任务数据会保留 30 天，之后再自动清理。"
      ]
    }
  },
  {
    id: "2026-04-27-help-post-safety-and-week-override-timing",
    version: "v1.9.2",
    releasedAt: "2026-04-27",
    title: {
      en: "Safer help posts and accurate recurring event timing",
      zh: "更安全的帮助提问与准确的重复事件时间"
    },
    summary: {
      en: "Shared help questions now save as new server-owned posts, failed submissions keep the draft, and Week respects one-day recurring-task time overrides when placing calendar events.",
      zh: "共享帮助问题现在会保存为新的服务器端帖子，发布失败时会保留草稿，同时 Week 在放置日历事件时也会正确使用重复任务单次覆盖后的时间。"
    },
    changes: {
      en: [
        "Changed shared help-question posting to create new server-owned posts instead of overwriting older questions through public ids.",
        "Kept the help-question draft visible and showed an error message when question posting fails.",
        "Fixed Week calendar events so single-occurrence recurring-task overrides now use the correct title and time slot."
      ],
      zh: [
        "将共享帮助问题的发布改为创建新的服务器端帖子，不再通过公开 id 覆盖旧问题。",
        "在帮助问题发布失败时保留草稿，并显示明确的错误提示。",
        "修复 Week 日历事件，让重复任务的单次覆盖现在会使用正确的标题与时间段。"
      ]
    }
  },
  {
    id: "2026-04-27-task-dialog-mobile-nav-visibility",
    version: "v1.9.1",
    releasedAt: "2026-04-27",
    title: {
      en: "Task-dialog mobile navigation visibility",
      zh: "任务弹窗期间隐藏移动端底部导航"
    },
    summary: {
      en: "The mobile bottom navigation now hides whenever the add-task or edit-task window is open so the dialog keeps full focus.",
      zh: "现在当新增任务或编辑任务窗口打开时，移动端底部导航会自动隐藏，让弹窗保持完整焦点。"
    },
    changes: {
      en: [
        "Hide the mobile bottom navigation while the add-task dialog is open.",
        "Hide the mobile bottom navigation while the edit-task dialog is open.",
        "Restore the mobile bottom navigation after the task dialog closes."
      ],
      zh: [
        "在新增任务弹窗打开时隐藏移动端底部导航。",
        "在编辑任务弹窗打开时隐藏移动端底部导航。",
        "在任务弹窗关闭后恢复移动端底部导航。"
      ]
    }
  },
  {
    id: "2026-04-26-mobile-week-range-create",
    version: "v1.9.0",
    releasedAt: "2026-04-26",
    title: {
      en: "Week Time Grid default and mobile gesture navigation",
      zh: "Week 默认时间网格与移动端手势导航"
    },
    summary: {
      en: "Week now opens in Time Grid by default, mobile Week creates tasks from a press-held time range, and Month uses a refreshed card-based calendar layout with split desktop and mobile navigation.",
      zh: "Week 现在默认以时间网格打开，移动端 Week 可通过长按时间范围创建任务，而 Month 则使用了更新的卡片式日历布局，并区分桌面端与移动端的导航方式。"
    },
    changes: {
      en: [
        "Changed Week to open in Time Grid by default on desktop and mobile.",
        "Removed the global Add Task button from the mobile Week header.",
        "Added press-hold time-range selection in the mobile Week time grid before task creation opens.",
        "Prefilled the new task dialog with the selected date, start time, and end time from the chosen range.",
        "Reduced Month view to a cleaner task grid layout with direct vertical swipe navigation.",
        "Added a Jump to Current Month button back to Month view.",
        "Refreshed MonthPage UI with the new card-based calendar styling while keeping desktop arrows and mobile swipe behavior separate.",
        "Removed the per-day task-count label from Month cards so the cells stay focused on task previews.",
        "Raised the mobile bottom navigation above overlapping planner content so nav taps stay reliable."
      ],
      zh: [
        "将 Week 改为在桌面端和移动端默认以时间网格打开。",
        "移除了移动端 Week 页头中的全局 Add Task 按钮。",
        "在移动端 Week 时间网格中新增长按时间范围后再打开创建任务流程。",
        "将新任务弹窗预填为所选时间范围对应的日期、开始时间与结束时间。",
        "将 Month 简化为更清晰的任务网格布局，并保留直接上下滑动切换月份的方式。",
        "为 Month 页面重新加入 Jump to Current Month 按钮。",
        "为 MonthPage 换上新的卡片式日历视觉设计，同时继续区分桌面端箭头切换与移动端滑动切换。",
        "移除了 Month 日期卡片中的每日任务数量标签，让每个格子专注显示任务预览。",
        "提高了移动端底部导航的层级，让它在与 Week 页面内容重叠时仍能稳定响应点击。"
      ]
    }
  },
  {
    id: "2026-04-26-bounded-notification-history",
    version: "v1.8.0",
    releasedAt: "2026-04-26",
    title: {
      en: "Bounded browser notification history",
      zh: "有上限的浏览器通知历史"
    },
    summary: {
      en: "Browser reminders now tolerate timer drift, ask for notification permission only after user interaction, and keep a bounded three-day notification history.",
      zh: "浏览器提醒现在可以容忍计时漂移，只会在用户交互后请求通知权限，并保留有上限的三天通知历史。"
    },
    changes: {
      en: [
        "Changed daily and task reminder checks to use crossed-time windows so delayed intervals do not skip 10:00, 21:00, or 15-minute reminder triggers.",
        "Moved browser notification permission requests to the first user interaction instead of automatic page load.",
        "Pruned old reminder notification markers after three days."
      ],
      zh: [
        "将每日提醒和任务提醒改为跨时间窗口检查，避免 `10:00`、`21:00` 和提前 15 分钟提醒因定时器延迟而被跳过。",
        "将浏览器通知权限请求改为等待第一次用户交互，而不是在页面加载时自动触发。",
        "为旧的提醒通知标记增加了三天后的自动清理。"
      ]
    }
  },
  {
    id: "2026-04-25-repeat-label-spacing",
    version: "v1.7.2",
    releasedAt: "2026-04-25",
    title: {
      en: "Repeat label spacing fix",
      zh: "重复标签间距修复"
    },
    summary: {
      en: "The repeat selector now sits lower in its dialog so the label is fully visible below the header.",
      zh: "重复选择器现在会在弹窗中稍微下移，标签可以完整显示在标题下方。"
    },
    changes: {
      en: [
        "Added top spacing to the repeat selector in the repeat-options dialog.",
        "Prevented the Repeat label from clipping against the dialog header."
      ],
      zh: [
        "为重复设置弹窗中的重复选择器增加顶部间距。",
        "避免 Repeat 标签贴住弹窗标题而被裁切。"
      ]
    }
  },
  {
    id: "2026-04-25-repeat-dialog-sizing",
    version: "v1.7.1",
    releasedAt: "2026-04-25",
    title: {
      en: "Repeat dialog sizing alignment",
      zh: "重复设置弹窗尺寸对齐"
    },
    summary: {
      en: "The repeat-options window now matches the main task editor size and opens full-screen on phones.",
      zh: "重复设置窗口现在与主任务编辑弹窗保持相同尺寸，并会在手机上全屏打开。"
    },
    changes: {
      en: [
        "Matched the repeat-options dialog width to the main task editor on larger screens.",
        "Changed the repeat-options dialog to full-screen on mobile."
      ],
      zh: [
        "让重复设置弹窗在大屏幕上与主任务编辑弹窗保持相同宽度。",
        "将重复设置弹窗改为在移动端全屏打开。"
      ]
    }
  },
  {
    id: "2026-04-25-flexible-task-recurrence",
    version: "v1.7.0",
    releasedAt: "2026-04-25",
    title: {
      en: "Flexible task recurrence and occurrence edits",
      zh: "更灵活的任务重复规则与单次编辑"
    },
    summary: {
      en: "Tasks now start from a begin date and a repeat-options flow, and repeating-task edits can target one occurrence or the whole series.",
      zh: "任务现在从开始日期与重复设置流程开始，重复任务的修改也可以只作用于某一天，或作用于整个系列。"
    },
    changes: {
      en: [
        "Replaced the old one-time versus weekly type selector with a repeat options flow.",
        "Added daily, weekly, monthly, and yearly repeat rules with interval and end-date controls.",
        "Added single-day versus entire-series save choices for repeating task edits.",
        "Kept older task data compatible with the new recurrence flow."
      ],
      zh: [
        "将旧的一次性 / 每周类型选择改为重复设置流程。",
        "新增每天、每周、每月、每年的重复规则，并支持间隔与结束日期设置。",
        "为重复任务编辑新增只改当天或修改整个系列的保存选择。",
        "继续兼容旧版任务数据。"
      ]
    }
  },
  {
    id: "2026-04-25-mobile-week-swipe-stability",
    version: "v1.6.1",
    releasedAt: "2026-04-25",
    title: {
      en: "Mobile week swipe stability",
      zh: "移动端周视图滑动稳定性"
    },
    summary: {
      en: "Week view on phones now settles each swipe before changing pages so one gesture cannot skip across multiple week ranges.",
      zh: "手机上的周视图现在会在滑动结束后再决定翻页，避免一次手势跨过多个周页面。"
    },
    changes: {
      en: [
        "Changed mobile Week swipe handling to wait for the gesture to settle before selecting the next page.",
        "Prevented one swipe from cascading across multiple 4-day and 3-day week pages.",
        "Kept the rolling week sequence, date jumps, task editing, and blank-slot prefilling intact."
      ],
      zh: [
        "将移动端 Week 页面的滑动处理改为等待手势结束后再决定下一页。",
        "防止一次滑动连续跨过多个 4 天页与 3 天页。",
        "继续保留跨周滚动顺序、日期跳转、任务编辑与空白区域默认日期带入功能。"
      ]
    }
  },
  {
    id: "2026-04-25-mobile-week-paging",
    version: "v1.6.0",
    releasedAt: "2026-04-25",
    title: {
      en: "Mobile week paging and login language switch",
      zh: "移动端周视图分页与登录页语言切换"
    },
    summary: {
      en: "Week view on phones now uses a horizontal paged layout that starts with 4 days, continues with 3 days, and users can also switch the authentication screen between English and Chinese before signing in.",
      zh: "手机上的周视图现在改为横向分页布局，先显示 4 天，再显示 3 天；同时也支持在登录前切换认证界面的英文与中文。"
    },
    changes: {
      en: [
        "Changed mobile Week view from a single 7-day compressed layout to a horizontal paged experience.",
        "Added a 4-day first page and a 3-day second page, then continued the swipe flow into the next week.",
        "Removed the manual previous and next week arrow controls from the mobile Week header.",
        "Added an EN / 中文 language switch directly on the login and registration screen.",
        "Translated login titles, field labels, actions, success states, and common auth errors.",
        "Kept week-view date jumps, blank-slot date prefilling, and task editing flows working across the rolling mobile pages."
      ],
      zh: [
        "将移动端 Week 页面从单屏压缩 7 天改为横向分页体验。",
        "新增第一页 4 天、第二页 3 天，并让滑动流程继续进入下一周。",
        "移除了移动端 Week 页头中用于切换上一周和下一周的箭头按钮。",
        "在登录与注册页面直接新增 EN / 中文 语言切换按钮。",
        "为登录标题、字段标签、操作文案、成功状态与常见认证错误补充翻译。",
        "在滚动分页中继续保留日期跳转、空白区域默认日期带入与任务编辑流程。"
      ]
    }
  },
  {
    id: "2026-04-24-idempotent-saves-and-sync-recovery",
    version: "v1.5.1",
    releasedAt: "2026-04-24",
    title: {
      en: "Safer saves and sync recovery",
      zh: "更安全的保存与同步恢复"
    },
    summary: {
      en: "The planner now protects saved data more aggressively by avoiding duplicate submissions and reloading stored data after failed task or reminder syncs.",
      zh: "应用现在会通过避免重复提交，并在任务或提醒同步失败后重新加载已存储的数据，进一步保护你的内容。"
    },
    changes: {
      en: [
        "Repeated task, reminder, and help-question submissions now avoid creating duplicates.",
        "Failed task and reminder sync attempts now reload stored data so unsaved local changes do not replace it."
      ],
      zh: [
        "Task、Reminder 与 Help Question 的重复提交现在不会再生成重复内容。",
        "当任务或提醒同步失败时，应用会重新加载已存储的数据，避免未保存的本地变更替代它。"
      ]
    }
  },
  {
    id: "2026-04-22-responsive-shell-and-mobile-dialogs",
    version: "v1.5.0",
    releasedAt: "2026-04-22",
    title: {
      en: "Responsive shell and mobile-first dialogs",
      zh: "响应式外壳与移动端优先弹窗"
    },
    summary: {
      en: "The planner now adapts its layout across screen sizes with a fluid shell, mobile bottom navigation, and full-screen editing flows on phones.",
      zh: "应用现已支持跨屏幕自适应布局，包含流式页面外壳、移动端底部导航，以及手机上的全屏编辑流程。"
    },
    changes: {
      en: [
        "Updated the application shell to use a fluid layout that grows from mobile width up to a 1200px desktop maximum.",
        "Added a desktop sidebar and mobile bottom navigation for faster section switching.",
        "Changed Task and Reminder dialogs to open full-screen on mobile and as centered modals on larger screens.",
        "Reduced heading and content typography on smaller screens to prevent horizontal overflow."
      ],
      zh: [
        "将应用外壳更新为流式布局，从移动端全宽扩展到桌面端最大 1200px。",
        "新增桌面侧边栏与移动端底部导航，便于快速切换页面。",
        "Task 与 Reminder 弹窗在手机上改为全屏，在较大屏幕上保持居中弹窗。",
        "缩小小屏幕上的标题与内容字号，减少横向溢出。"
      ]
    }
  },
  {
    id: "2026-04-20-help-center-and-public-questions",
    version: "v1.4.0",
    releasedAt: "2026-04-20",
    title: {
      en: "Help center and public questions",
      zh: "帮助中心与公开问题"
    },
    summary: {
      en: "The app now includes a help center with usage instructions, FAQ content, and a shared question board for all users.",
      zh: "应用现已提供帮助中心，包含使用说明、常见问答，以及所有用户可见的共享提问区。"
    },
    changes: {
      en: [
        "Added a Help page with step-by-step instructions for using the planner.",
        "Added a FAQ section for common workflow questions.",
        "Added a shared question form so every signed-in user can see submitted questions.",
        "Week view now lets you click a date header to jump to that day in Today.",
        "Clicking a blank area in Week view now sets the default date for the next new task."
      ],
      zh: [
        "新增 Help 页面，提供逐步使用说明。",
        "新增 FAQ 常见问答区。",
        "新增共享提问功能，所有已登录用户都能看到提交的问题。",
        "Week 页面现在支持点击日期标题直接跳转到对应的 Today 页面。",
        "现在点击 Week 页面中的空白区域后，下一次新增任务会默认带入该日期。"
      ]
    }
  },
  {
    id: "2026-04-20-month-page-past-day-marker",
    version: "v1.3.1",
    releasedAt: "2026-04-20",
    title: {
      en: "Month page past-day marker update",
      zh: "月视图过去日期标记更新"
    },
    summary: {
      en: "Past days in the month view now use a red check mark beside the date for faster scanning.",
      zh: "月视图中的过去日期现在会在日期旁显示红色对勾，方便更快区分。"
    },
    changes: {
      en: [
        "Changed the past-day indicator in month view from a red X to a red check mark.",
        "Kept the marker limited to dates before today so future days stay visually clean."
      ],
      zh: [
        "将月视图中过去日期的标记从红色叉号改为红色对勾。",
        "该标记仍只显示在今天之前的日期上，未来日期保持简洁。"
      ]
    }
  },
  {
    id: "2026-04-20-release-notes",
    version: "v1.3.0",
    releasedAt: "2026-04-20",
    title: {
      en: "Localization, scheduling fixes, and week-view upgrades",
      zh: "多语言、时间修复与周视图升级"
    },
    summary: {
      en: "The app now supports more translated screens, safer timed-task behavior, and a cleaner weekly calendar.",
      zh: "现在有更多页面支持翻译，定时任务行为更安全，周历界面也更清晰。"
    },
    changes: {
      en: [
        "Applied translations to Today, Week, Month, and Reminder flows.",
        "Prevented timed tasks without an end time from spilling into the next day.",
        "Improved overlapping task layout in the week time grid.",
        "Added validation so end time cannot be earlier than start time.",
        "Added the in-app update popup and release history drawer."
      ],
      zh: [
        "已将翻译扩展到 Today、Week、Month 与 Reminder 流程。",
        "修复没有结束时间的定时任务跨到第二天的问题。",
        "优化周视图时间网格中重叠任务的布局。",
        "新增结束时间不能早于开始时间的校验。",
        "新增应用内更新弹窗与历史抽屉。"
      ]
    }
  }
];

export const LATEST_RELEASE_ID = RELEASE_NOTES[0]?.id ?? "";

// INPUT: username
// OUTPUT: localStorage key for the release notes seen marker
// EFFECT: Isolates release-history read state per signed-in user
export function getReleaseNotesSeenKey(username: string) {
  return `release-notes-seen:${username}`;
}

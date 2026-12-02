---
name: tasktide-agent-workflow
description: Coordinates the full AI-assisted development workflow for TaskTide with Claude as planner/reviewer and Codex as the implementation/test owner. Use when the user gives a TaskTide requirement, bug, or improvement: classify it, select the command sequence, generate planning files, and produce a Codex handoff prompt. Triggers: any feature request, bug report, architecture question, or implementation task for the TaskTide repo.
---

# TaskTide Agent Workflow

## Phase 1 — Classification (runs immediately on invocation)

1. Classify the requirement (see below)
2. Output: chosen path, reason, and command sequence as a numbered list
3. **HARD STOP.** Do NOT invoke any skill. Do NOT write any files. Do NOT generate a Codex prompt.
4. Wait for the user to say which step to run next (e.g. "run step 1", "do the plan", "go").

> Each step in the command sequence requires an **explicit user trigger** before it runs.
> "go ahead", "yes", or "continue" does NOT mean run all remaining steps — it means run the single next step, then stop again.

## Phase 2 — Step execution (one step at a time)

When the user triggers a specific step:

- Invoke only that one skill or action
- **HARD STOP after it completes**
- Report what was done, then wait for the user to trigger the next step

When implementation or tests are needed, generate the Codex handoff prompt and route to Codex via `/codex:rescue --background --model <model> --effort <effort>` using the **Model routing** table below. This is mandatory — do not implement code yourself.

Before each step, tell the user which Claude Code model the step is best run on (from the table). The user switches it with `/model`; Claude never switches it itself. If the current model differs, say so in one line and continue — do not block.

## Model routing

The user controls Claude Code's model manually with `/model`. Codex's model can only be controlled through the command Claude sends, so **every Codex call must pass `--model` and `--effort` explicitly** — never rely on Codex's default (`~/.codex/config.toml`: `gpt-6.2-astra`, `medium`).

### Claude Code steps (user switches with `/model`)

| Step | Recommended CC model | Why |
|---|---|---|
| Phase 1 classification | Sonnet | Short, rule-based |
| `/brainstorming`, `/grill-with-docs`, `/to-prd`, `/diagnose` | Opus | Judgment, trade-offs, catching design mistakes |
| `/to-issues`, `/triage` | Sonnet | Structured transformation of an agreed PRD |
| `/planning-with-files:plan` | Opus for Medium/Large/Architecture, Sonnet for Small | Plan quality drives Codex quality |
| Writing Codex handoff / fix prompts | Opus | Must be precise and self-contained |
| Claude diff review | Opus | Catches scope creep and spec errors |
| `/codex:status`, `/codex:result`, commit messages, quick questions | Haiku or Sonnet | Mechanical |

### Codex calls (Claude sets `--model` / `--effort` in the command)

| Codex job | `--model` | `--effort` |
|---|---|---|
| Large feature / Architecture change — TDD implementation | `gpt-6.2-astra` | `high` |
| Medium feature — TDD implementation (each run) | `gpt-6.2-astra` | `medium` |
| Small bug — reproduce, test, fix | `gpt-6.2-astra` | `medium` (`high` if `/diagnose` found no clear root cause) |
| Small docs/copy/UI — implementation | `gpt-6.2-sol` | `low` |
| Scoped fix prompt after Claude review | `gpt-6.2-sol` | `medium` (`gpt-6.2-astra` / `medium` if the fix touches several modules or logic) |
| Mechanical follow-ups (rename, move test file, text-only doc edits) | `gpt-6-luna` | `low` |
| `/codex:review` | `gpt-6.2-astra` | `medium` |
| `/codex:adversarial-review` | `gpt-6.2-astra` | `high` |

Rules:
- `--effort` accepts only `none | minimal | low | medium | high | xhigh` through the plugin; use `xhigh` only when the user asks.
- Resuming an existing Codex thread (`--resume`) keeps the same model unless the table says otherwise for the new job.
- If a model is rejected as unavailable, retry once with `gpt-6.2-sol` at the same effort and tell the user.
- If the user names a model or effort, theirs wins.
- Record the model/effort used for every Codex run in `.planning/{feature-slug}/progress.md`.

### Codex sandbox has no network

Codex runs cannot install packages (`npm install` fails with `ENOTFOUND`). Before any handoff whose plan adds dependencies, Claude installs them on the host first (`cd frontend && npm install <pkgs>` / `cd backend && npm install <pkgs>`), records the versions in `findings.md`, and tells Codex the dependencies are already installed.

## Classification

| Type | Examples |
|---|---|
| **1. Small bug** | CSRF fail, blank offline page, push BadJwtToken |
| **2. Small docs/copy/UI** | Copy change, help text tweak, README update |
| **3. Medium feature** | Tooltip, stats page move, small settings flow |
| **4. Large feature** | Syllabus import, offline mode, new account system |
| **5. Architecture change** | Auth refactor, new DB schema, split backend |

## Command sequences

### Large feature / Architecture change (4–5)
```
/brainstorming → /to-prd → /to-issues → /triage → /grill-with-docs
→ /planning-with-files:plan → Codex TDD handoff prompt
→ Codex implements tests and code → Claude diff review → Codex fix prompt → /zoom-out
```

### Medium feature (3)
```
/brainstorming → /grill-with-docs → /planning-with-files:plan → Codex TDD handoff prompt
→ Codex implements tests and code → Claude diff review → Codex fix prompt
```

### Small docs/copy/UI (2)
```
/brainstorming → /planning-with-files:plan → Codex handoff prompt → Codex implements → quick review
```

### Small bug (1)
```
/diagnose → /planning-with-files:plan (if multi-step) → Codex diagnosis/TDD handoff prompt
→ Codex reproduces, tests, and fixes → Claude diff review
```

## One-time repo setup
Run once per repo before starting feature work:
```
/setup-matt-pocock-skills
```
Required files: `AGENTS.md`, `CLAUDE.md`, `docs/CONTEXT.md`, `docs/adr/`, `.planning/`, `README.md`, `RELEASENOTES.md`

## Claude and Codex roles

Claude owns:
- Requirement clarification
- Product and architecture grilling
- PRDs, issues, planning files, ADR proposals, and review feedback
- Generating implementation prompts for Codex
- Reviewing Codex diffs against the plan

Codex owns:
- Writing and updating tests
- Implementing product code
- Running test/build/lint verification
- Updating required project files during implementation
- Recording implementation progress

When a Claude command such as `/tdd` is selected, Claude must produce a Codex-ready prompt instead of writing tests itself. The prompt must tell Codex which failing test to create first, which behavior it proves, and how to continue the red-green-refactor loop.

## Claude Code Codex plugin

If `openai/codex-plugin-cc` is installed in Claude Code, use it to send implementation work directly to Codex:

```
/codex:rescue --background --model <model> --effort <effort> <Codex handoff prompt>
```

Pick `<model>` and `<effort>` from **Model routing**. For long prompts, save the prompt to `.planning/{feature-slug}/codex-*.md` and run the companion directly with the same flags:

```bash
R=~/.claude/plugins/cache/openai-codex/codex/<version>
CLAUDE_PLUGIN_ROOT=$R node $R/scripts/codex-companion.mjs task --background --write \
  --model <model> --effort <effort> [--resume-last] \
  --prompt-file .planning/{feature-slug}/codex-<name>.md
```

Use:
- `/codex:rescue` for implementation, bug investigation, test-first fixes, or continuing prior Codex work (always with `--model` and `--effort`)
- `/codex:status` to check background work
- `/codex:result` to retrieve Codex output and session details
- `/codex:review` or `/codex:adversarial-review` for read-only review after Codex changes
- `/codex:cancel` if a delegated job should stop

Use `/codex:rescue --background` for every task that needs implementation, bug investigation, or tests. If the plugin is not installed, still output the Codex handoff prompt and make Codex execution the required next action.

## Output format (Phase 1 only)
1. **Chosen workflow path** — with reason
2. **Command sequence** — numbered list, each step labeled (e.g. "Step 1: /brainstorming")
3. **Model plan** — for each step: the recommended Claude Code model (user switches with `/model`), and for Codex steps the `--model` / `--effort` Claude will send
4. **Files to read** — before starting
5. **Files to update** — after implementation
6. _(no "next action" — wait for user to trigger each step explicitly)_

See [REFERENCE.md](REFERENCE.md) for full workflow details, templates, and TaskTide-specific rules.

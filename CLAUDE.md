# CLAUDE.md

@AGENTS.md

The rules for every agent are in `AGENTS.md`, which the line above loads. This file holds only what is meant for Claude Code. Write a new rule into `AGENTS.md`, unless it is only for Claude.

## Permissions & Autonomy

Claude has full permission to:
- Read any file in this project
- Write, edit, and delete any file in this project
- Run any bash/shell commands needed to complete tasks
- Install dependencies (npm, pip, etc.)
- Execute scripts, builds, lints, tests

**Never ask for confirmation before running commands or editing files.
Just do it, then report what was done.**

The only exception: never read or modify `backend/.env`

## Versions

Follow "Versioning Rules" in `AGENTS.md`. Before offering a pull request or a merge into `main`, say which row of its table applies, and raise the version first when the row asks for one. Never raise it for a push to a branch.

## When to Ask vs. Act

**Just do it (no confirmation needed):**
- Reading files, grepping, searching
- Editing source files
- Running dev commands (build, lint, test, format)
- Installing packages
- Committing and pushing to the feature branch of a design the user has approved

**Stop and ask first:**
- Deleting more than one file at a time
- Making changes outside this project directory
- Merging into `main`, releasing, deploying, force-pushing, or pushing any branch but the current feature branch

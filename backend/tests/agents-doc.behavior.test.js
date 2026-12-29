// INPUT: repository root AGENTS.md
// OUTPUT: behavior coverage for required agent operating instructions
// EFFECT: prevents accidental removal of the repository agent guidance file
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..', '..');
const agentsPath = path.join(repoRoot, 'AGENTS.md');

test('behavior: AGENTS.md exists with required repository guidance', () => {
  assert.equal(fs.existsSync(agentsPath), true);

  const content = fs.readFileSync(agentsPath, 'utf8');

  [
    '# AGENTS.md',
    '## Code Comments',
    '# Versioning Rules',
    '# Required Update Areas',
    '# RELEASENOTES.md',
    '# Help Center Requirements',
    '# 1. How To Use This Website',
    '# 2. Quick Walkthroughs',
    '# 3. Common Q&A',
    '# README.md Rules',
    '# DEVLOG.md Rules',
    '# Testing Requirements',
  ].forEach((section) => {
    assert.equal(content.includes(section), true);
  });
});

test('behavior: CLAUDE.md loads AGENTS.md and both protect the backend environment file', () => {
  const claude = fs.readFileSync(path.join(repoRoot, 'CLAUDE.md'), 'utf8');
  const agents = fs.readFileSync(agentsPath, 'utf8');

  assert.match(claude, /^@AGENTS\.md$/m);
  assert.match(claude, /^## Permissions & Autonomy$/m);
  assert.match(claude, /^## When to Ask vs\. Act$/m);
  assert.match(claude, /^The only exception: never read or modify `backend\/\.env`$/m);
  assert.match(agents, /^- Never open, print or change `backend\/\.env`/m);
});

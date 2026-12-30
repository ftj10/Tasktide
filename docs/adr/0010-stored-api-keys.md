---
status: accepted
---

# A user's own API key is stored encrypted on the server

A user can store one Claude API key. It lies in a collection of its own (`AiKey`), encrypted with AES-256-GCM and a secret that only the server settings hold (`AI_KEY_SECRET`). The server alone uses it to ask Anthropic. The browser gets the company, the last four characters and the date, never the key. We chose this because the key should work on every device of the user, and because a script in the page must not be able to read it.

## Considered Options

- **Keeping the key only in the browser:** rejected. It would have to be entered on every device, and any script in the page could read it.
- **A field on the User:** rejected. Code that loads or exports a user would include the key by accident, the backup first of all.
- **One shared key of the server for everybody:** rejected. Whoever runs TaskTide would pay for all users.
- **Paying through a linked Claude account:** rejected for now. It needs a Claude organization on both sides.

## Consequences

- User id and company are bound into the encryption. An entry that is copied to another user or changed cannot be opened, and the user is asked to enter the key again.
- If `AI_KEY_SECRET` is changed or lost, all stored keys are useless and have to be entered again. Without it the server runs, and keys are not offered.
- Every saved key has a random `revision`. Asking, testing, replacing and deleting name the one that the user saw, and every request names the account of its window. So an open window never acts on another key or another account.
- Errors of Anthropic, of the SDK and of reading a request can repeat parts of the key. Only `claude.js` sees them, and it hands on a short reason, nothing else.
- Backups do not contain the keys. Restoring a backup keeps the stored ones and deletes those without a user.
- Someone who has taken over a signed-in session can use the key within the limits, but not read it.

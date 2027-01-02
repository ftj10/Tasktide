# Signing out waits for the server, then clears the account's data in the browser

## Status
Accepted on 2027-01-02.

## Context
Logout used to remove only the stored profile and show the sign-in page at once. The account's task copy, reminders, drafts and waiting changes stayed readable in the browser, which matters on a shared or lent computer. Clearing them raises two questions: what to do with changes that were never sent, and what happens when the sign-out is interrupted between the person's yes and the server's answer.

## Decision
A sign-out runs in the tab where Logout was pressed and needs a connection. It first sends what waits. If something still exists only on this device (waiting changes, kept unsynced edits, an unfinished import), it asks, and removes those only after "Sign out anyway" and only if they are still exactly what the question showed. Then it sends the request and waits for the server's yes. Until that yes nothing in the browser has changed: an interrupted sign-out did not happen, and there is no stored "signing out" state to finish later.

On the yes, the tab first writes a sign-out mark for the account, so that no other tab sees the account signed out without it (only a storage with no room for the mark, even after the copies are gone, gets it last). Then it removes, in one step: the account's task copy, reminder copy, AI drafts and chat, what the person agreed to lose, the account's entry for switching and the stored profile. While the mark exists, copies and drafts of that account are removed wherever they are seen and are not written again; waiting changes are still written. The mark is removed when the server accepts a sign-in of that account or a switch to it.

A short request stamp, fresh for 10 seconds, tells other tabs that a sign-out is talking to the server, so that they do not sign in, switch accounts or register for notifications in that time.

Preferences of the device and of the account stay: look, language, text size, views, the first-visit mark and the like.

## Consequences
- Signing out without a connection is not possible; the person is told and stays signed in.
- After a sign-out the account needs its password again, and its first start without a connection shows no tasks.
- Other saved accounts stay open on the device with their data and switch tokens. A linked account can reopen the signed-out one. Leaving a shared computer means signing out of each saved account.
- A page closed while "Signing out…" shows leaves the person signed in with nothing removed.
- A change another tab writes during the request stays in the browser until that account signs in again.
- An expired session, an account switch and a changed password clear nothing.
- The server tells the browser to keep none of its answers (`Cache-Control: no-store`), so tasks cannot be read from the browser's network cache after a sign-out. Nothing else changes on the server: the session token stays valid there until it expires; the browser no longer has it.

## Alternatives considered
Clearing at once and sending the request in the background (as before, plus clearing) loses changes when the request fails and leaves a valid session behind. A mark written before the request, with the clearing finished at the next start, was designed and reviewed twice: every way a page, a tab or a second request can get in between needed its own rule, and some of them ended a session nobody asked to end. Clearing every saved account at once would remove data of accounts the person did not sign out of.

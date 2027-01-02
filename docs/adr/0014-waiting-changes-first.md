# Waiting changes come first; the offline copy may be dropped

## Status
Accepted on 2027-01-01.

## Context
The browser gives TaskTide a few megabytes of storage. Two things of an account live there: the offline copy of the whole task list, which can be megabytes, and the waiting changes, which are a few thousand characters. The app used to write the copy first. When the storage was full, the copy was refused and, since 2.19.1, every new or changed task was refused with it, even with a connection. A save that only deleted could lose its waiting change without a word.

## Decision
A save writes its waiting changes first, all changes of one action in a single write. If the storage refuses that write, the app removes the offline copy of this account and tries once more. Only when that fails too does the person see "This change could not be saved", and nothing of the action is stored, shown or sent.

The offline copy is best effort. It is written after the waiting changes and the page, in the same step. If it cannot be written, the older copy is removed, so a stale list is never shown later. The app never removes anything else to make room: no other account's data and no key of an older version.

A list that came from the server counts as loaded whether or not its copy could be stored. The old-task warnings of ADR 0012 are confirmed only when the copy was stored.

## Consequences
- With a full storage, changes are still saved and sent as long as the waiting changes fit.
- While the storage is full there is no offline copy. Opening TaskTide without a connection then shows no tasks, or only those changed since, and says so.
- A copy on the device can be older than the waiting changes only when the browser was killed between the two writes, or when another tab wrote it. A copy is therefore always read with the waiting changes laid over it.
- The format of a waiting change and the rule "the later edit wins, deleted stays deleted" do not change (ADR 0007).
- Storage that is full of other things still refuses a change, with the message.

## Alternatives considered
Checking for room before a save (2.19.1) refused changes that would have fitted. Saving straight to the server when nothing fits would add a second way to save, with its own failure cases; it can be added later on this base. Moving the data to a larger browser database would remove the limit, but it is a new storage technology with its own migration, and it was not needed to stop the loss.

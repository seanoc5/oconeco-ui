# Decision card and desk hierarchy (oconeco-ui#323)

Design deliverable for the corpusminder swarm desk. corpusminder-spring builds the Thymeleaf fragment; this repo ships the markup, the styles and a static example. Policy summary: `oconeco-ui-policy.md`, section 5, "Decision card and desk hierarchy". Other OconEco apps with a "needs your answer" list reuse the same card.

## Files

- `oconeco-ui-lib/src/main/resources/static/oconeco/ui-kit/decision-card.html`: static example page, every state, invented sample data only. Open it from disk or serve it as a static file; `?theme=night` shows the dark theme.
- `.../ui-kit/decision-card-kit.js`: demo-only behaviour (answer, move to next card, undo). Not shipped to apps; the real build uses htmx swaps.
- `.../css/decision-card.css`: card (`dc-*`) and desk (`dd-*`) styles, tokens only. A new file on purpose, so it does not collide with `themes.css`, `frame.css` or the table styles.
- `tests/js/specs/decision-card.spec.js`: states, long title at 375 px, contrast in charcoal and night, keyboard flow.
- `docs/screenshots/iss-323/`: light, night and phone renders of the example page.

## The card

| Part | Rule |
|---|---|
| Meta line | State word (bold), `Risk: low/medium/high` (word plus colour), source, age (compact: `3 d`) at the right. |
| Title | 16 px bold, wrapped in full (live titles average 93 characters, longest 176). |
| Background | Two lines at most, plain words. |
| Why / AI verdict | Always shown on open and probably-finished cards: bullet reasons, then the AI verdict with its confidence in words. |
| Options | Buttons; at most one recommended (solid accent fill plus the word "Recommended"); number key hint on each; "Snooze 3 d" is a quiet button, not an answer. |
| If nobody answers | One sentence stating the real default. |
| Evidence | Exactly one link. |

States (`data-state` on the card): `open` (Needs you), `answered` (waiting for the swarm; Undo for ~10 s, then the button disappears), `acted` (title plus a link to the result), `finished` (probably finished: "Yes, close it" recommended, "No, still needs an answer"), `snoozed` (until a date; "Wake now"). Settled states keep title and one result line only.

## Desk order

1. Decisions (cards; header count equals cards listed).
2. Ready to merge (compact rows; merge gates unchanged).
3. What changed since your last visit.
4. Collapsed `<details>`: In-flight work, Health, Raw events. Open/closed is remembered per person as a view pref (server-side, not `localStorage`).

In the production desk, rows 2 and 3 are `oconeco/table` (the example uses plain lists because it is static).

## Keys (register through `keymap.js`, scope `desk`)

`j`/`k` next/previous open card, `1`-`3` answer, `s` snooze, `u` undo the last answer, `o` open the evidence. No modifier+digit, no Alt+letter. Tab and Enter work without any registration.

## After answering

The card settles into `answered`, focus moves to the next open card (no return to the list), and a sticky bar offers Undo (`u`) with a draining progress bar for about 10 s. Undo restores `open` and refocuses the card. The server accepts the undo only inside that window.

## Phone width

Under 40rem the reasons stack, answer buttons become full-width and at least 44 px tall, key hints hide. No sideways scroll (tested at 375 px).

## corpusminder templates this replaces

| Template | Replaced by |
|---|---|
| `pages/forum-desk.html` | Desk hierarchy above: decision cards first, merge rows, "what changed", collapsed details. |
| `fragments/desk-detail.html` | The decision card fragment (open, answered, acted, finished, snoozed). |
| `pages/item-detail.html` | The same card at full width for one item, plus the evidence link; the text telling the reader to use a terminal goes away because the answer buttons are on the card. |

## Not in this PR

Workspace mode (#261) is not built; the card follows its density rules from the issue text (single column, 15 px body, 14 px secondary text). The corpusminder build issue is filed after this merges.

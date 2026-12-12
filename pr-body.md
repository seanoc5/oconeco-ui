<!-- BLIND_MERGE_RISK: low -->
**Bottom line:** Added `screen` kind icon for command palette Flat layout and Places tabs. Closes #257.
**Next:** operator — merge decision; stays open until you say go — waiting on nothing

---

<details><summary>Appendix — background, what changed, findings, decisions made, test plan, review focus</summary>

## Background
The command palette screens in Flat layout were appearing without a kind icon. This adds a dedicated `screen` kind to the shared record-kind map (mirroring Places) and wires `command-palette.js` to render it.

## What changed
- Added `screen` to `RecordKinds.kt` (PLACE family) and mirrored it in `type-chip.js`.
- Added the `monitor` Lucide SVG path in `entity-icons.html`.
- Added `--kind-screen` and `--kind-screen-bg` theme tokens across all themes in `themes.css`.
- Edited `command-palette.js` `renderResults` loop to attach the `screen` kind icon for screen rows.
- Added `screen` to `PLACE_KINDS` in `command-palette.js`.
- Updated test specs `tests/js/type-chip.test.js` and `tests/js/specs/type-chip.spec.js` for the new 16th kind.

## Test plan
- [x] Local `type-chip.test.js` passed.
- [x] Local `playwright test` palette-layout and type-chip specs passed.
- [ ] What CI covers.

</details>

---

<sub>_Swarm metadata (safe to ignore if you're reviewing this as a human)._ **Blind-merge risk:** 🟢 low — UI only, tested tokens and layout mapping</sub>

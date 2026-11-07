# htmx Back-restore harness

Drives real headless Chrome against `table-expand.js` and `hover-card.js` from this repo, the way
fand-app loads them: htmx in `<head>`, both scripts `defer` inside `<main>`, in-place Next/Prev paging with `hx-push-url`.

Per htmx version it runs 12 scenarios: eager/lazy detail rows x history cache hit/miss x (nothing open | a row
open before paging) x (after Back: click the old row first | open another row first). Checks per scenario:
library scripts do not stack document listeners across the restore; no row shows open after Back; clicking the
old row and opening others behaves (one open row, one `table:expand` per click, at most one fixed-id
`#answers-section`); the hover card opens; no page errors.

`./run.sh` (all three versions) exits non-zero on any failed check. Cache "miss" is forced by clearing
htmx's `htmx-history-cache` key (sessionStorage in htmx 2, localStorage in 1.9) before pressing Back.
Not wired into Gradle/CI: it needs Chrome and network.
Round-5 before/after output: `evidence/round5-before-after.txt`.

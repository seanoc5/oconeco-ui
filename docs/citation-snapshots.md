# Citation snapshots (`/cite/{id}`)

A cross-app contract: any OconEco app can serve a **frozen, human-readable page of the numbers it gave someone**, and corpusminder can footnote that page. Apps implement it independently; this file is the shared shape, so a footnote to civicstrata and a footnote to fand-app look and behave alike.

**Status:** proposed spec (oconeco-ui#63). Driver: civicstrata#676 (operator decision 2026-11-09: frozen snapshots plus one source record per dataset, not per-number pedigree). fand-app wants the same for its figures. Rules use MUST / SHOULD in the usual sense.

**What this spec does not cover.** How an app *creates* a snapshot (civicstrata plans `POST /api/v1/citations`; fand-app may differ), how it computes values, and its internal source registry. Only the read side and the stored footnote are shared.

## 1 · What a snapshot is

- A snapshot is **one immutable JSON document** created on demand, when a machine client (corpusminder) asks to cite some numbers. Nothing is minted just by viewing a page.
- It holds exactly the numbers as they were shown, with vintage (the year or release the data describes), source and method, so the claim can be checked years later.
- It is **never edited**. The only change a snapshot ever undergoes is withdrawal (section 5), which is recorded beside it, not inside it.
- **Retention: forever.** Documents are small. An app MUST NOT garbage-collect snapshots; withdrawal is the only way one stops showing numbers.

## 2 · URL shape

| URL | Returns |
|---|---|
| `GET {app-base}/cite/{id}` | HTML page for a person |
| `GET {app-base}/cite/{id}?format=json` | The JSON document (section 3). `Accept: application/json` MAY also work; the query parameter MUST. |

- `{id}` is **short, opaque and immutable**: 10 characters of lowercase Crockford base32 (`0-9a-z` without `i l o u`), random, never derived from the content or a counter. 50 bits is enough for per-app uniqueness and makes ids unguessable in practice.
- An id is unique **within its app**. The pair (app, id), which is the full URL, identifies a snapshot across apps.
- An id is a locator, **not a secret**: anyone holding the link sees the page. An app that cites non-public data MUST put `/cite/` behind its normal auth, and the footnote then works only for signed-in readers (see section 6, dead links).
- Slash-free canonical form, per the [trailing-slash rule](oconeco-ui-policy.md): `/cite/abc/` 308-redirects to `/cite/abc`.
- Unknown id: 404 (HTML or a JSON `{"error":"not_found"}` to match the requested format). Never 200 with an empty page.
- Caching: the cited numbers never change but withdrawal must reach readers, so responses MUST NOT be served `immutable` or with a long `max-age`. Send an `ETag`, and `Cache-Control: no-cache` or a `max-age` of minutes at most.

## 3 · JSON shape

```json
{
  "schema": "oconeco.citation/1",
  "id": "k7m2q9x4tz",
  "url": "https://civicstrata.example/cite/k7m2q9x4tz",
  "app": "civicstrata",
  "created": "2026-11-09T14:03:22Z",
  "title": "Median household income, Allegheny County vs peers",
  "method": "Population-weighted quintiles over the named peer set (14 counties).",
  "items": [
    {
      "label": "Median household income",
      "value": 72300,
      "display": "$72,300",
      "unit": "USD",
      "moe": 1900,
      "vintage": "2019-2023",
      "entity": { "kind": "county", "id": "42003", "name": "Allegheny County, PA" },
      "method": "ACS 5-year estimate, B19013_001",
      "source": "acs5-2023"
    }
  ],
  "sources": [
    {
      "key": "acs5-2023",
      "agency": "U.S. Census Bureau",
      "product": "American Community Survey 5-Year Estimates",
      "vintage": "2019-2023",
      "url": "https://www.census.gov/data/developers/data-sets/acs-5year.html",
      "license": "Public domain (U.S. government work)"
    }
  ],
  "withdrawn": { "flag": false, "reason": null, "date": null },
  "drift": null
}
```

### Top level

| Field | Type | Rule |
|---|---|---|
| `schema` | string | `oconeco.citation/1`. Bumped only on a breaking change; readers ignore unknown fields. |
| `id` | string | As in the URL. |
| `url` | string | Absolute canonical HTML URL. This is what corpusminder stores. |
| `app` | string | Lowercase app slug: `civicstrata`, `fand-app`, `samlytics`, `corpusminder`, `spring-search-tempo`. |
| `created` | string | UTC ISO-8601, when the snapshot was minted. |
| `title` | string, optional | One line naming what is cited. |
| `method` | string, optional | Whole-snapshot method (peer set, weighting, bins). Per-item `method` covers item-specific steps. |
| `items` | array, 1 or more | Section below. Order is the order shown. |
| `sources` | array, 1 or more | Section below. Every `items[].source` resolves to one. |
| `withdrawn` | object | Section 5. Always present. |
| `drift` | object or null | Read-time overlay, section 4. **Not part of the frozen document.** |

### `items[]`

| Field | Type | Rule |
|---|---|---|
| `label` | string | What the number is, in plain words. |
| `value` | number, string or null | The cited value. Numbers for quantities; a string for categories ("Q4"). `null` only when withdrawn. |
| `display` | string or null | The value exactly as the page shows it ("$72,300", "61.2%"). Formatting is frozen too, so a later locale change cannot reword a citation. `null` only when withdrawn. |
| `unit` | string | `USD`, `percent`, `persons`, `rate_per_1000`, or the app's own word. Never empty; use `none` for pure counts of things. |
| `moe` | number or null | Margin of error **in the same unit as `value`**, half-width (value ± moe). `null` means the source does not publish one; the page then says "not published by source", never "0". |
| `vintage` | string | The period the data describes, as the source states it: `2023`, `2019-2023`, `2024-Q2`, `FY2025`. |
| `entity` | object | What the number is about: `kind` (`county`, `tract`, `state`, `facility`, ...), `id` (the source's code, a string), `name`. |
| `method` | string, optional | How this value was produced if not just "as published" (derived indicator, rescaled, peer-ranked). |
| `source` | string | A `sources[].key`. |

If a source states the confidence level of its MOE and it is not 90% (the Census default), the item adds `"moe_level": 0.95`. Omit it otherwise.

### `sources[]`

One row per source **product and vintage**, not per number: nearly every number comes from a handful of datasets.

| Field | Type | Rule |
|---|---|---|
| `key` | string | Unique within this document; referenced by `items[].source`. |
| `agency` | string | The real publisher ("U.S. Bureau of Labor Statistics", "CDC"). A derived indicator names its input agencies, here, one source row each. It MUST NOT be attributed to a different agency than the one whose data it uses (a CDC-based indicator is never cited as Census). |
| `product` | string | Product or series and table: "ACS 5-Year Estimates, table B19013". |
| `vintage` | string | Release or period of the product. |
| `url` | string | Where a reader can find that product. A stable landing page beats a deep link that rots. |
| `license` | string | Plain-words licence or terms of use. "Unknown" is allowed and honest; empty is not. |

An app MAY add fields (retrieved date, unit conventions, NUSAP-style quality notes at the dataset level). Readers ignore what they do not know.

## 4 · Display rules

1. **The cited number is always shown as cited.** The page, the JSON and any export render `display` and `moe` from the frozen document. Nothing recomputes them. *Never silently change a cited number* is the one rule that cannot bend.
2. **"Current value differs".** If the app can tell the live data has since moved (a new vintage, a revised estimate, a recomputed indicator), the page adds a visibly separate line under that item: "Current value differs: now $74,100 (2020-2024)". The cited value stays on its own line above. If the live value is the same, say nothing; the page does not need a "still current" badge.
3. `drift` carries the same fact in JSON, computed at read time and never stored in the snapshot:
   ```json
   "drift": {
     "checked": "2027-03-02T09:10:00Z",
     "items": [ { "index": 0, "differs": true, "currentDisplay": "$74,100", "currentVintage": "2020-2024" } ]
   }
   ```
   `null` means "not checked", which is the answer for an app that cannot or does not compute it. It is **not** a claim that nothing moved.
4. **Item layout.** One row per item: label, `display`, `± moe` when present, vintage, entity, with the source behind a footnote marker. Sources and method sit below in a quiet block; created date and id in the header. A person should see what, where, when and who-says-so without opening anything.
5. **Withdrawn pages** follow section 5. The withdrawal banner leads the page.
6. **Look.** Use the app's normal panel and header (see [the policy](oconeco-ui-policy.md)); the cue vocabulary in [display-taxonomy.md](display-taxonomy.md) applies if the app uses it. The page is read-only; in Clean display mode it MAY hide the per-item `method` line, nothing else.

## 5 · Withdrawal

A later rule (for example a small-number privacy floor) can require pulling a published number. Withdrawal keeps the footprint and drops the number.

```json
"withdrawn": { "flag": true, "reason": "Below the small-count publication floor.", "date": "2027-01-15" }
```

- When `flag` is true the server MUST serve each item with `value` and `display` and `moe` set to `null`, and MUST NOT leak them anywhere else on the page or in the response. `label`, `unit`, `vintage`, `entity`, `source`, `sources[]`, `created` and `method` stay, so a reader can see what was cited and that it was pulled.
- `reason` is a short, public sentence. It MUST NOT contain the withdrawn value.
- `date` is a date (`YYYY-MM-DD`).
- The frozen document itself is untouched; the app records withdrawal beside it, and the original values stay in the app's own storage for its operators.
- HTTP status stays 200 so footnote readers can render "withdrawn" rather than a broken link.

## 6 · What corpusminder stores

For each citation it footnotes, corpusminder stores:

| Field | Why |
|---|---|
| `url` | The canonical `/cite/{id}` link (the `url` field of the JSON). |
| `displayed_text` | The exact text corpusminder showed for the claim ("Allegheny County median household income was $72,300 ± $1,900 (ACS 2019-2023)"). |
| `app`, `id`, `created` | From the JSON, for grouping and display. |
| `retrieved_at` | When corpusminder last fetched the JSON. |
| `status` | `ok`, `withdrawn`, or `unreachable`, as last seen. |

- **A dead link still leaves a readable footnote**, because `displayed_text` is stored locally. The footnote renders `displayed_text` with the link; if `status` is `unreachable` it adds "snapshot link not reachable as of {retrieved_at}".
- It does **not** copy the whole JSON. The snapshot is the record; corpusminder holds a pointer and the sentence it used.
- **On withdrawal** (the JSON says `withdrawn.flag`), corpusminder SHOULD stop displaying `displayed_text`, because that text contains the number that was pulled, and show "withdrawn by the source app: {reason}" with the link instead. This is a corpusminder-side rule; it is listed here so the two sides agree.

## 7 · Conformance checklist

An app serves citation snapshots correctly when:

- A. `GET /cite/{id}` and `?format=json` both work, and an unknown id is a 404.
- B. Ids are 10-char random lowercase base32, unique per app.
- C. The JSON validates against section 3: required fields present, every `items[].source` resolves to a `sources[].key`, `moe` is a number or `null` (never 0 for "unknown").
- D. Re-reading a snapshot after the underlying data changes returns the same `value`, `display` and `moe`.
- E. A withdrawn snapshot returns 200 with `null` values and no value anywhere in the HTML or JSON.
- F. Responses are not cached immutably.

## 8 · Open questions

- **G1. Can a withdrawal be reversed?** Probably yes, by an operator, with the history kept. Left to each app until one needs it. Default if nobody rules: allowed, `date` shows the latest change.
- **G2. Dedupe identical requests?** An app MAY return the existing id for a byte-identical request instead of minting a new one. Not required; ids stay random either way.
- **G3. Linking to a snapshot's predecessor** ("this updates /cite/abc") is not in v1. Add a `supersedes` field in schema 2 if apps want it.
- **G4. Shared validator.** A JSON Schema file in this repo would let each app test section 3 the same way. Not written yet.


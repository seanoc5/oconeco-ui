/**
 * The omnibar (issue #1350, UI policy phase 4, epic #1338 carve 1), grown out of the Ctrl-K / Cmd-K
 * command palette (issue #876, epic #879 carve B) rather than built as a second surface: one input,
 * living in the header's centre slot, with a mode chip (Command/Search/Ask) and this same results
 * popover. Client-side only for Command mode: the server already did every role/tier filtering
 * decision in NavPaletteController's response, so this file never re-checks access -- it just
 * fuzzy-matches and renders what it was given. Ask mode (issue #2302, carve 4): Enter opens a
 * right-hand side panel that sends the typed text plus the page context to the agent
 * (`POST /api/agent/sessions`), streams the answer over `GET /api/agent/sessions/{id}/events`, and
 * keeps the session so the panel's own input sends follow-ups (`POST /api/agent/sessions/{id}/messages`).
 * Esc closes the panel without navigating. Search mode (issue #2150, carve 2 via
 * epic #1834) posts to `/api/v1/query/omnibar`: the Discover router decides, the server groups the
 * rows by type, and a last "Open in Discover" row carries the query and ticked channels over.
 *
 * The payload is fetched once per browser session (sessionStorage, revalidated via `If-None-Match`
 * against the registry's version stamp so a stale cache across page loads costs one 304, never a
 * full re-fetch) rather than once per page, since this app re-renders a full page per navigation
 * (no client-side routing).
 *
 * Records group (issue #972, design docs/design/command-palette-entity-jump.md 4.4-4.6): from 2 typed
 * characters the palette also asks `/api/nav/palette/entities` (150 ms debounce, one request in flight,
 * last keystroke wins) and appends the authorized hits under a "Records" header, *after* the screens and
 * never interleaved. Screens render synchronously and are never blocked on that request; late rows
 * only append, so they cannot move the highlighted row. The whole group is gated on the payload's `entityJump` flag (off by default): when false there is no request, no header and no "unavailable" line. Titles and routes come from the server (it
 * re-checks access in Postgres); this file renders them as text and never builds a route itself.
 *
 * Opt-in modes (oconeco-ui issue: SAMlytics#904): Command mode is always on. Search, Ask and the record-jump
 * shorthand need server endpoints only some apps have, so each is off unless the input says so with
 * `data-omnibar-features="search ask glossary jump browse heuresis recent"` (any subset, space or comma separated; absent = none).
 * An app that leaves one off gets no chip entry, `#`/`?` prefix, Tab stop, Ctrl-J / Ctrl-Shift-F /
 * `g f` shortcut or auto-mode verdict for it, and never calls its endpoint. `browse` is the odd one
 * out: it adds behaviour, not a mode -- a blank query lists every screen after Resume and recent
 * picks (policy section 8 rule 5), for an app with no recent-picks endpoint to fill that list. The sessionStorage key
 * of the payload cache is `data-omnibar-storage-key` on the same input (default
 * `corpusminder.nav.palette.v1`, the key corpusminder always used).
 *
 * Heuresis `Recent` tab (opt-in via `recent` in `data-omnibar-features`, plus `heuresis`):
 * Reads the endpoint from `data-recent-url` on `#command-palette-input` (default `/api/nav/recent`).
 * Fetches `GET <recentUrl>?mode=<recent|most_used>&limit=50` accepting either `{ mode, items: [...] }`
 * or a bare JSON array `[...]`, where each item is:
 *   `{ entityType, entityId, label, url, meta, lastVisitedLabel, visitCount }`.
 * Any `[data-command-palette-trigger][data-heuresis-tab="<tabId>"]` opens Heuresis directly on that tab
 * (when `heuresis` is active and `<tabId>` is enabled; otherwise falls back to frozen Command mode).
 *
 * Mode rules (docs/design/oconeco-ui-policy.md section 7): `/` opens the omnibar unfrozen in Command
 * mode (auto mode, processAutoQuery: a question-shaped query picks Ask; otherwise Command until the query matches no screen, then the Discover router decides Search); Ctrl-K/Ctrl-J open it frozen to
 * Command/Ask; the header and sidebar command buttons open it frozen to Command; a `>`/`?`/`#` typed
 * as the first character freezes Command/Ask/Search and is stripped from the query; Tab cycles and
 * freezes the mode. Frozen or not, Esc and a click outside both close it -- never navigate.
 *
 * Plain focus (Tab-ing through the header) never opens the list by itself -- only a click on the
 * input, typing, an explicit ArrowDown, the mode chip, or the shortcuts above do. Tab only ever
 * cycles the mode while the list is already open, so a keyboard user tabbing past this input is
 * never trapped here (self-review, issue #1350): see the input's 'click' listener and
 * handlePaletteKeydown's `isOpen` guard below.
 *
 * Keyboard jump shorthand (issue #1364, epic #1338 carve 2): in Command mode *frozen* (never the
 * unfrozen auto-mode `/` opens -- the #1338 classifier owns that, unchanged here), `<f|t|q|a|c>
 * <id-or-text>` asks either `/entities/shorthand` (a single authorized record, all-digit id) or
 * the same endpoint's prefix-match mode (name/title text) -- never `/entities` (Solr), see that
 * endpoint's server-side KDoc for why. `g f`/`g t`/`g q`/`g a`/`g c` (registered below) open the
 * omnibar frozen with the letter and a space prefilled, so typing starts straight into the
 * grammar.
 *
 * The jump group never hides the screen matches (issue #1367, a gap in #1365's own self-review):
 * the two render as separate labelled groups, jump first, screens second, both built from the
 * text *after* the letter (so `c corpora` asks for a Comment jump on "corpora" and still lists
 * the "Corpora" screen). This only engages when `entityJump` is on; off, the grammar is inert and
 * the raw text (letter included) runs through the ordinary screens-only path, unchanged from
 * before #1364.
 */
(function () {
    'use strict';
    // Load-once guard (oconeco-ui#335): a swapped <main> re-runs inline scripts; do not stack global listeners.
    if (window.__ocCommandPaletteLoaded) return;
    window.__ocCommandPaletteLoaded = true;

    var DEFAULT_STORAGE_KEY = 'corpusminder.nav.palette.v1';
    var storageKey = DEFAULT_STORAGE_KEY; // data-omnibar-storage-key on the input, read at init
    var PALETTE_ENDPOINT = '/api/nav/palette';
    var RECENT_ENDPOINT = '/api/nav/palette/recent';
    var MAX_RESULTS = 20;
    var ENTITY_ENDPOINT = '/api/nav/palette/entities';
    var ENTITY_MIN_CHARS = 2;
    var ENTITY_DEBOUNCE_MS = 150;
    var SHORTHAND_ENDPOINT = '/api/nav/palette/entities/shorthand';
    var SHORTHAND_TYPES = { f: 'Forum', t: 'Topic', q: 'Question', a: 'Answer', c: 'Comment' };
    var SHORTHAND_PATTERN = /^([ftqac])\s+(\S[\s\S]*)$/;
    var ALL_DIGITS_PATTERN = /^\d+$/;
    var SHORTHAND_OPENERS = [
        { id: 'omnibar.jump-forum', key: 'f', label: 'Jump to a forum' },
        { id: 'omnibar.jump-topic', key: 't', label: 'Jump to a topic' },
        { id: 'omnibar.jump-question', key: 'q', label: 'Jump to a question' },
        { id: 'omnibar.jump-answer', key: 'a', label: 'Jump to an answer' },
        { id: 'omnibar.jump-comment', key: 'c', label: 'Jump to a comment' }
    ];

    var overlay = null;
    var input = null;
    var resultsList = null;
    var emptyState = null;
    var statusEl = null;
    var modeChip = null;
    var modeLive = null;
    var failureLive = null; // always-present live region that speaks lookup failures (oconeco-ui#432)
    var anchorEl = null;

    var payloadEntries = null; // NavPaletteEntry[] once loaded
    var recentEntryIds = [];
    var resumeEntry = null; // synthetic NavPaletteEntry built from #header-resume-link, or null
    var screenResults = []; // NavPaletteEntry[] matched client-side
    var recordResults = []; // EntityJumpResultRow[] from the server (already authorized)
    var recordsStatus = 'idle'; // idle | pending | ok | partial | unavailable
    var recordsFailureStatus = 0; // HTTP status behind 'unavailable' (0 = no answer), for the failure line (oconeco-ui#412)
    var recordsFailures = []; // the server's `failures` as [{label, reason, fallback}] on a partial or unavailable answer; [] when it names none
    var shorthandActive = false; // true while the input matches the grammar AND entityJumpEnabled (issue #1367)
    var entityJumpEnabled = false; // payload.entityJump: off by default, so no request and no "unavailable" line
    var currentResults = []; // flat selectable list: {kind, item}[], screens+records or (shorthand) records+screens
    var activeIndex = -1;
    var autoActive = true; // true until the user explicitly moves the highlight (arrow key or hover)
    var isOpen = false;

    // BEGIN features (pure: tests/js/omnibar-features.test.js runs this block alone; keep it free of DOM and page globals)
    // Command is always on. Search, Ask and record-jump are opt-in through the input's
    // data-omnibar-features attribute: a space/comma separated subset of "search ask jump browse".
    // Unknown words are ignored; an absent or empty attribute means Command only.
    function parseFeatures(attr) {
        var words = String(attr || '').toLowerCase().split(/[\s,]+/);
        return {
            search: words.indexOf('search') !== -1,
            ask: words.indexOf('ask') !== -1,
            glossary: words.indexOf('glossary') !== -1,
            jump: words.indexOf('jump') !== -1,
            browse: words.indexOf('browse') !== -1,
            heuresis: words.indexOf('heuresis') !== -1,
            recent: words.indexOf('recent') !== -1
        };
    }

    /**
     * What a blank query lists: the Resume row, then recent picks, then (browse only) every other
     * screen in payload order, uncapped (the list scrolls). Without browse it is Resume plus recents,
     * capped at [max], exactly as before: an app with no recent picks then opens to an empty list.
     */
    function blankQueryEntries(resume, recentIds, payload, browse, max) {
        var entries = resume ? [resume] : [];
        var byId = {};
        (payload || []).forEach(function (entry) { byId[entry.id] = entry; });
        (recentIds || []).forEach(function (id) {
            if (byId[id]) {
                entries.push(byId[id]);
            }
        });
        if (!browse) {
            return entries.slice(0, max);
        }
        var listed = {};
        entries.forEach(function (entry) { listed[entry.id] = true; });
        (payload || []).forEach(function (entry) {
            // Browse lists screens; a page action (kind ACTION) is found by typing its name.
            if (!listed[entry.id] && String(entry.kind || '').toUpperCase() !== 'ACTION') {
                entries.push(entry);
            }
        });
        return entries;
    }

    /** The modes Tab and the chip cycle through, in the fixed order command, search, ask. */
    function enabledModes(features) {
        var modes = ['command'];
        if (features.search) {
            modes.push('search');
        }
        if (features.ask) {
            modes.push('ask');
        }
        if (features.glossary) {
            modes.push('glossary');
        }
        return modes;
    }

    /** The first-character prefixes that freeze a mode; a prefix for a mode that is off is just a typed character. */
    function enabledPrefixes(features) {
        var prefixes = { '>': 'command' };
        if (features.ask) {
            prefixes['?'] = 'ask';
        }
        if (features.search) {
            prefixes['#'] = 'search';
        }
        if (features.glossary) {
            prefixes['='] = 'glossary';
        }
        return prefixes;
    }

    // Heuresis (working title, docs/proposals/2026-11-30-omnibar-tabs.md, build step 1; issue #321): the omnibar as a
    // floating dialog with tabs. All shows every group the app opted into on queries of 2+ characters (Places & Content
    // records, top 3 Documents from omnibar search with a 1.5 s cap, top 1-2 Glossary concept entries, and explicit
    // Ask / Web tab-switch rows -- never either/or and never auto-running Ask or Web). Places =
    // Command frozen (`only: 'places'`: screens, actions and the container records, issue #232), Content =
    // Search frozen (the omnibar search endpoint; `#` lands here; the content-kind records are added under it),
    // Ask = Ask frozen. The old Records tab is gone: its kinds split between Places and Content (`g f`/`g t`/...
    // open Places with the jump rows only, `only: 'jump'`). Each tab needs the feature word whose endpoint it calls.
    var HEURESIS_TABS = [
        { id: 'all', label: 'All', mode: 'command', frozen: false },
        { id: 'places', label: 'Places', mode: 'command', frozen: true, only: 'places' },
        { id: 'content', label: 'Content', mode: 'search', frozen: true, needs: 'search' },
        // Step 2b: Web = Search frozen with the forced-web flag on (what the Web toggle does); same endpoint, same `search` word.
        { id: 'web', label: 'Web', mode: 'search', frozen: true, web: true, needs: 'search' },
        { id: 'ask', label: 'Ask', mode: 'ask', frozen: true, needs: 'ask' },
        // Glossary: "what does X mean here?" from the concept descriptions the viewer can see (GET /api/v1/glossary, issue #158).
        { id: 'glossary', label: 'Glossary', mode: 'glossary', frozen: true, needs: 'glossary' },
        // Recent: viewer's recent & most-used navigation history (GET <data-recent-url>?mode=recent|most_used&limit=50).
        { id: 'recent', label: 'Recent', mode: 'recent', frozen: true, needs: 'recent' }
    ];

    /** The tabs this app shows: the ones whose endpoints it opted into. */
    function heuresisTabs(features) {
        return HEURESIS_TABS.filter(function (tab) { return !tab.needs || features[tab.needs]; });
    }

    /** Which tab a mode belongs to; [only] is the tab's row filter ('places', 'jump' or null; any frozen Command is Places), [web] the forced-web flag. */
    function heuresisTabFor(mode, isFrozen, only, web) {
        if (mode === 'ask') {
            return 'ask';
        }
        if (mode === 'glossary') {
            return 'glossary';
        }
        if (mode === 'recent') {
            return 'recent';
        }
        if (!isFrozen) {
            return 'all';
        }
        if (mode === 'search') {
            return web ? 'web' : 'content';
        }
        return 'places';
    }

    /** The tab [delta] steps from [current] (wrapping), among [tabs]; an unknown current starts from All. */
    function heuresisStep(tabs, current, delta) {
        var ids = tabs.map(function (tab) { return tab.id; });
        var i = Math.max(0, ids.indexOf(current));
        return ids[(i + delta + ids.length) % ids.length];
    }

    /**
     * Where the dialog goes: the saved box, clamped to stay fully on screen, or a
     * centred default (48rem x 32rem, smaller on a small screen). [saved] fields may be missing or null.
     */
    function heuresisGeometry(saved, vw, vh) {
        saved = saved || {};
        var gutter = 16;
        var w = Math.round(Math.min(vw - 2 * gutter, saved.widthPx > 0 ? saved.widthPx : 768));
        var h = Math.round(Math.min(vh - 2 * gutter, saved.heightPx > 0 ? saved.heightPx : Math.min(512, vh * 0.7)));
        w = Math.max(Math.min(320, vw - 2 * gutter), w);
        h = Math.max(Math.min(200, vh - 2 * gutter), h);
        var left = typeof saved.leftPx === 'number' ? saved.leftPx : (vw - w) / 2;
        var top = typeof saved.topPx === 'number' ? saved.topPx : Math.round(vh * 0.12);
        left = Math.min(Math.max(gutter, left), Math.max(gutter, vw - w - gutter));
        top = Math.min(Math.max(gutter, top), Math.max(gutter, vh - h - gutter));
        return { leftPx: Math.round(left), topPx: Math.round(top), widthPx: w, heightPx: h };
    }
    // END features

    // BEGIN layout (pure: tests/js/palette-layout.test.js runs this block alone; keep it free of DOM and page globals)
    // Places and Content (issue #232). A record's group is the server's `group` (PLACE | CONTENT) when it sends
    // one, else the kind lists below (the same split as RecordKinds.kt / type-chip.js). Two layouts, saved per person:
    //   flat    one list, exact short-name/id matches first, then screens and actions, then records in the order the
    //           server sent them (it merges Solr and Postgres scores; the client never compares scores across those
    //           two scales). The first page is 20 rows; Load more appends 20.
    //   grouped Places, then Content: 5 rows each to start; a group's Load more (or its header) shows 20 more of that
    //           group only. Exact matches sit above both groups, headerless.
    var PLACE_KINDS = ['forum', 'corpus', 'topic', 'hierarchy', 'desk', 'collection', 'vocabulary', 'screen'];
    var CONTENT_KINDS = ['document', 'question', 'answer', 'comment', 'item', 'concept', 'term', 'web'];
    var KIND_SPELLINGS = {
        forums: 'forum', corpora: 'corpus', topics: 'topic',
        concept_hierarchy: 'hierarchy', concept_hierarchies: 'hierarchy', hierarchies: 'hierarchy',
        swarm_desk: 'desk', swarm_desks: 'desk', desks: 'desk',
        collections: 'collection', vocabularies: 'vocabulary',
        screens: 'screen', page: 'screen', pages: 'screen',
        documents: 'document', questions: 'question', answers: 'answer', comments: 'comment',
        items: 'item', concept_node: 'concept', concept_nodes: 'concept', concepts: 'concept',
        terms: 'term', web_result: 'web', web_results: 'web'
    };
    var MULTI_KIND_GROUPS = { content: true, forums: true, other: true, web: true };
    var FLAT_PAGE = 20; // flat: rows on the first page, and rows each Load more adds
    var GROUPED_FIRST = 5; // grouped: rows per group to start
    var GROUPED_REQUEST = 50; // grouped: rows the first server request asks for (so expanding a group needs no round trip at first)
    var MORE_PAGE = 20; // rows one Load more adds to its group

    function foldKind(key) {
        return String(key == null ? '' : key).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    }

    /** The lib kind key for a server `type`: an app's aliases first (keys folded the same way), then the built-in spellings. */
    function layoutKind(type, aliases) {
        var n = foldKind(type);
        var target = null;
        if (aliases && typeof aliases === 'object') {
            var singular = n.length > 1 && n.charAt(n.length - 1) === 's' ? n.slice(0, -1) : '';
            Object.keys(aliases).forEach(function (k) {
                var fk = foldKind(k);
                if (fk === n) { target = foldKind(aliases[k]); }
                else if (target === null && singular && fk === singular) { target = foldKind(aliases[k]); }
            });
        }
        var resolved = target !== null ? target : n;
        return KIND_SPELLINGS[resolved] || resolved;
    }

    /** 'PLACE' or 'CONTENT' for a record row: the server's `group`, else the kind lists (an unknown kind is Content). */
    function recordGroup(row, aliases) {
        var g = String((row && row.group) || '').toUpperCase();
        if (g === 'PLACE' || g === 'CONTENT') {
            return g;
        }
        return PLACE_KINDS.indexOf(layoutKind(row && (row.type || row.kind), aliases)) !== -1 ? 'PLACE' : 'CONTENT';
    }

    /**
     * The server's "more rows exist" answer as {ALL, PLACE, CONTENT} booleans. Accepts `hasMore` as one boolean
     * (applies to every bucket), as an object keyed by group, or `groups: [{group, hasMore}]`. Absent or malformed
     * means no paging (an older server): every bucket false, so Load more stays hidden.
     */
    function parseHasMore(body) {
        var out = { ALL: false, PLACE: false, CONTENT: false };
        if (!body || typeof body !== 'object') {
            return out;
        }
        var h = body.hasMore;
        if (typeof h === 'boolean') {
            out.ALL = out.PLACE = out.CONTENT = h;
        } else if (h && typeof h === 'object') {
            out.PLACE = h.PLACE === true;
            out.CONTENT = h.CONTENT === true;
            out.ALL = h.ALL === true || out.PLACE || out.CONTENT;
        }
        if (Array.isArray(body.groups)) {
            body.groups.forEach(function (g) {
                var id = String((g && g.group) || '').toUpperCase();
                if ((id === 'PLACE' || id === 'CONTENT') && g.hasMore === true) {
                    out[id] = true;
                    out.ALL = true;
                }
            });
        }
        return out;
    }

    /**
     * Cuts the result rows into the sections a layout shows. [parts]: {pinned: exact rows (any group), local:
     * screens and actions, records: server rows in server order, more: {ALL, PLACE, CONTENT} from parseHasMore}.
     * [shown]: {flat, PLACE, CONTENT} row budgets. [groupOf] maps a record row to 'PLACE' or 'CONTENT'.
     * Each section is {id: 'ALL'|'PIN'|'PLACE'|'CONTENT', rows, hidden: loaded rows not shown yet, more: Load more applies}.
     */
    function planResults(layout, parts, shown, groupOf) {
        var more = parts.more || {};
        function cut(id, rows, budget, serverMore) {
            var hidden = Math.max(0, rows.length - budget);
            return { id: id, rows: rows.slice(0, budget), hidden: hidden, more: hidden > 0 || !!serverMore };
        }
        if (layout !== 'grouped') {
            return [cut('ALL', parts.pinned.concat(parts.local, parts.records), shown.flat, more.ALL)];
        }
        var places = parts.local.concat(parts.records.filter(function (r) { return groupOf(r) === 'PLACE'; }));
        var content = parts.records.filter(function (r) { return groupOf(r) === 'CONTENT'; });
        var sections = [];
        if (parts.pinned.length > 0) {
            sections.push({ id: 'PIN', rows: parts.pinned, hidden: 0, more: false });
        }
        sections.push(cut('PLACE', places, shown.PLACE, more.PLACE));
        sections.push(cut('CONTENT', content, shown.CONTENT, more.CONTENT));
        return sections;
    }

    /** The URL of the next page for [bucket]: `offset` = rows of that bucket already loaded; a group bucket also names its group. */
    function moreParams(bucket, loadedByBucket, tabOnly) {
        var p = { limit: MORE_PAGE, offset: loadedByBucket[bucket] || 0 };
        if (bucket === 'PLACE' || bucket === 'CONTENT') {
            p.group = bucket;
        } else if (tabOnly) {
            p.group = tabOnly; // the Places tab's flat Load more (bucket ALL): still only its own group
        }
        return p;
    }

    /** The "more" flags for a tab that lists one group: its ALL bucket follows that group's flag, not the mixed total. */
    function tabMoreFlags(more, tabOnly) {
        if (!tabOnly) {
            return more;
        }
        return { ALL: more[tabOnly] === true, PLACE: more.PLACE, CONTENT: more.CONTENT };
    }

    function isKnownKind(kind) {
        return PLACE_KINDS.indexOf(kind) !== -1 || CONTENT_KINDS.indexOf(kind) !== -1;
    }

    function identityKind(raw, aliases) {
        var k = layoutKind(raw, aliases);
        return k === 'content' ? 'document' : k;
    }

    function cleanRoute(route) {
        if (typeof route !== 'string') {
            return '';
        }
        var trimmed = route.trim();
        if (!trimmed) {
            return '';
        }
        var hashAt = trimmed.indexOf('#');
        var base = hashAt === -1 ? trimmed : trimmed.slice(0, hashAt);
        var frag = hashAt === -1 ? '' : trimmed.slice(hashAt);
        base = base.replace(/([?&])via=[^&#]*(&|$)/, function (_, lead, tail) {
            return tail === '&' ? lead : '';
        }).replace(/[?&]$/, '');
        if (base.length > 1 && base.charAt(base.length - 1) === '/') {
            base = base.slice(0, -1);
        }
        return base + frag;
    }

    function parseRouteRecord(route, aliases) {
        var clean = cleanRoute(route);
        if (!clean || clean.charAt(0) !== '/' || clean.charAt(1) === '/') {
            return null;
        }
        var hashAt = clean.indexOf('#');
        var base = hashAt === -1 ? clean : clean.slice(0, hashAt);
        var frag = hashAt === -1 ? '' : clean.slice(hashAt + 1);
        var fragMatch = /^(answer|comment)-(\d+)$/i.exec(frag);
        if (fragMatch) {
            return { kind: identityKind(fragMatch[1], aliases), id: fragMatch[2], known: true };
        }
        if (base.indexOf('?') !== -1) {
            return null;
        }
        var deskMatch = /^\/forums\/(\d+)\/desk$/i.exec(base);
        if (deskMatch) {
            return { kind: 'desk', id: deskMatch[1], known: true };
        }
        var twoSeg = /^\/([^\/]+)\/(\d+)$/.exec(base);
        if (twoSeg) {
            var k2 = identityKind(twoSeg[1], aliases);
            return { kind: k2, id: twoSeg[2], known: isKnownKind(k2) };
        }
        var tailSeg = /\/([^\/]+)\/(\d+)$/.exec(base);
        if (tailSeg) {
            var kt = identityKind(tailSeg[1], aliases);
            if (isKnownKind(kt)) {
                return { kind: kt, id: tailSeg[2], known: true };
            }
        }
        return null;
    }

    /**
     * Record identity for Content-tab deduplication (issue #260): `{key, route}` or null when neither id nor route
     * is present. Prefers normalized `kind:<kind>:<id>` so two different record kinds sharing a numeric id (e.g.
     * document 42 at `/content/42` and concept 42 at `/concepts/42`) never collide; falls back to normalized route
     * only when an id cannot be determined.
     */
    function recordIdentity(item, groupKey, aliases) {
        if (!item || typeof item !== 'object') {
            return null;
        }
        var rawRoute = item.route !== undefined && item.route !== null ? item.route : item.url;
        var route = cleanRoute(rawRoute);
        var parsed = parseRouteRecord(route, aliases);
        var hasExplicitId = item.id !== undefined && item.id !== null && String(item.id).trim() !== '';
        var isLegacyMore = hasExplicitId && Number(item.id) === 0 && route.indexOf('?') !== -1;
        var id = hasExplicitId && !isLegacyMore ? String(item.id).trim() : (parsed ? parsed.id : '');
        var rawType = item.type || item.kind || '';
        var gk = foldKind(groupKey);
        var kind = '';
        if (rawType) {
            kind = identityKind(rawType, aliases);
        } else if (parsed && parsed.known) {
            kind = parsed.kind;
        } else if (gk && !MULTI_KIND_GROUPS[gk]) {
            kind = identityKind(groupKey, aliases);
        } else if (parsed) {
            kind = parsed.kind;
        } else if (gk && gk !== 'other') {
            kind = identityKind(groupKey, aliases);
        }
        var routeKey = route ? 'route:' + route : '';
        if (kind && id !== '') {
            return { key: 'kind:' + kind + ':' + id, route: routeKey };
        }
        if (id !== '') {
            return { key: routeKey ? 'id:' + id + ':' + route : 'id:' + id, route: routeKey };
        }
        if (routeKey) {
            return { key: routeKey, route: routeKey };
        }
        return null;
    }

    function createIdentitySet() {
        var keys = {};
        var allRoutes = {};
        var idlessRoutes = {};
        return {
            has: function (ident) {
                if (!ident) { return false; }
                if (keys[ident.key]) { return true; }
                if (ident.route && idlessRoutes[ident.route]) { return true; }
                if (ident.key.indexOf('route:') === 0 && allRoutes[ident.key]) { return true; }
                return false;
            },
            add: function (ident) {
                if (!ident) { return; }
                keys[ident.key] = true;
                if (ident.route) {
                    allRoutes[ident.route] = true;
                    if (ident.key.indexOf('route:') === 0) {
                        idlessRoutes[ident.route] = true;
                    }
                }
            }
        };
    }

    /**
     * Plans and deduplicates the Content tab's three bands (issue #260) in top-to-bottom visual precedence:
     * exact-match pinned records win over search-group rows, which win over the trailing entity-records tail.
     * Duplicates are dropped before slicing [budget] so dropped rows never consume visible page slots or Load more.
     */
    function dedupeContentSearch(groups, recordRows, includeRecords, budget, serverMoreContent, aliases) {
        var seen = createIdentitySet();
        var pinned = [];
        var rawRest = [];
        if (includeRecords) {
            (recordRows || []).forEach(function (r) {
                if (recordGroup(r, aliases) !== 'CONTENT') {
                    return;
                }
                if (r.exact === true) {
                    var pinId = recordIdentity(r, null, aliases);
                    if (!seen.has(pinId)) {
                        seen.add(pinId);
                        pinned.push({ kind: 'record', item: r });
                    }
                } else {
                    rawRest.push(r);
                }
            });
        }
        var visibleGroups = [];
        (groups || []).forEach(function (group) {
            var rawItems = group.items || [];
            var items = [];
            var dropped = 0;
            rawItems.forEach(function (item) {
                var ident = recordIdentity(item, group.key, aliases);
                if (seen.has(ident)) {
                    dropped++;
                    return;
                }
                seen.add(ident);
                items.push(item);
            });
            if (items.length > 0 || (dropped === 0 && rawItems.length === 0)) {
                var baseCount = typeof group.count === 'number' ? group.count : rawItems.length;
                visibleGroups.push({
                    key: group.key,
                    label: group.label,
                    count: Math.max(items.length, baseCount - dropped),
                    capped: !!group.capped,
                    items: items
                });
            }
        });
        var rest = [];
        var section = null;
        var tail = [];
        if (includeRecords) {
            rawRest.forEach(function (r) {
                var ident = recordIdentity(r, null, aliases);
                if (seen.has(ident)) {
                    return;
                }
                seen.add(ident);
                rest.push({ kind: 'record', item: r });
            });
            var hidden = Math.max(0, rest.length - budget);
            section = { id: 'CONTENT', rows: rest.slice(0, budget), hidden: hidden, more: hidden > 0 || !!serverMoreContent };
            tail = section.rows.slice();
            if (section.more) {
                tail.push({ kind: 'more', item: { bucket: 'CONTENT' } });
            }
        }
        var searchCount = visibleGroups.reduce(function (n, g) { return n + g.count; }, 0);
        return {
            pinned: pinned,
            groups: visibleGroups,
            section: section,
            tail: tail,
            total: searchCount + pinned.length + rest.length
        };
    }
    // END layout

    // Paging state for the record rows (issue #232). Reset with every new query (resetPaging).
    function freshShown() { return { flat: FLAT_PAGE, PLACE: GROUPED_FIRST, CONTENT: GROUPED_FIRST }; }
    var layoutShown = freshShown(); // row budgets the layouts show
    var recordMore = { ALL: false, PLACE: false, CONTENT: false }; // the server said more rows exist (parseHasMore)
    var moreLoading = { ALL: false, PLACE: false, CONTENT: false }; // one Load more request in flight per bucket
    var recordsQuery = ''; // the query the first page was fetched for; Load more asks the same
    var currentSections = null; // section id per currentResults index (the planned layouts); null = the legacy list
    var lastPlan = []; // the sections the last rebuildResults planned
    var moreObserver = null;

    function resetPaging() {
        layoutShown = freshShown();
        recordMore = { ALL: false, PLACE: false, CONTENT: false };
        moreLoading = { ALL: false, PLACE: false, CONTENT: false };
    }

    /** The one group this tab lists: 'CONTENT' on the Content tab, 'PLACE' on Places, null on the mixed tabs. */
    function tabGroup() {
        if (!heuresisOn) {
            return null;
        }
        return currentMode === 'search' ? 'CONTENT' : heuresisOnly === 'places' ? 'PLACE' : null;
    }

    function tabMore(more) {
        return tabMoreFlags(more, tabGroup());
    }

    function currentLayout() {
        return heuresisOn && heuresisSaved && heuresisSaved.layout === 'grouped' ? 'grouped' : 'flat';
    }

    var features = parseFeatures('');
    var MODE_ORDER = enabledModes(features);
    var MODE_META = {
        command: { icon: '⌘', label: 'Command' },
        search: { icon: '⌕', label: 'Search' },
        ask: { icon: '✦', label: 'Ask' },
        glossary: { icon: '≡', label: 'Glossary' },
        recent: { icon: '↺', label: 'Recent' }
    };
    var MODE_PLACEHOLDER = {
        command: 'Go to a page or action…',
        search: 'Search your content…',
        ask: 'Ask a question, then press Enter…',
        glossary: 'What does this term mean here? Press Enter…',
        recent: 'Filter recent & most-used items…'
    };

    // BEGIN recent (pure: tests/js/heuresis-recent.test.js runs this block alone; keep it free of DOM and page globals)
    var DEFAULT_RECENT_TAB_URL = '/api/nav/recent';
    var RECENT_TAB_LIMIT = 50;

    function buildRecentTabUrl(baseUrl, mode, limit) {
        var base = String(baseUrl || DEFAULT_RECENT_TAB_URL).trim() || DEFAULT_RECENT_TAB_URL;
        var m = mode === 'most_used' ? 'most_used' : 'recent';
        var lim = typeof limit === 'number' && isFinite(limit) && limit > 0 ? Math.floor(limit) : RECENT_TAB_LIMIT;
        var sep = base.indexOf('?') === -1 ? '?' : '&';
        return base + sep + 'mode=' + encodeURIComponent(m) + '&limit=' + encodeURIComponent(String(lim));
    }

    /**
     * Normalizes either `{ mode, items: [...] }` or a bare `[...]` response from `<data-recent-url>`.
     * Each returned item has `{ entityType, entityId, label, url, meta, lastVisitedLabel, visitCount }`.
     */
    function normalizeRecentPayload(raw) {
        var list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.items) ? raw.items : []);
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var item = list[i];
            if (!item || typeof item !== 'object') {
                continue;
            }
            var label = item.label != null ? String(item.label).trim() : (item.title != null ? String(item.title).trim() : (item.name != null ? String(item.name).trim() : ''));
            var url = item.url != null ? String(item.url).trim() : (item.route != null ? String(item.route).trim() : '');
            if (!label || !url) {
                continue;
            }
            var visitCount = typeof item.visitCount === 'number' && isFinite(item.visitCount) && item.visitCount >= 0 ? item.visitCount : null;
            out.push({
                entityType: item.entityType != null ? String(item.entityType).trim() : '',
                entityId: item.entityId != null ? item.entityId : null,
                label: label,
                url: url,
                meta: item.meta != null ? String(item.meta).trim() : '',
                lastVisitedLabel: item.lastVisitedLabel != null ? String(item.lastVisitedLabel).trim() : '',
                visitCount: visitCount
            });
        }
        return out;
    }

    /** Case-insensitive substring filter across `label`, `entityType`, and `meta`. */
    function filterRecentItems(items, query) {
        var list = Array.isArray(items) ? items : [];
        var q = String(query || '').trim().toLowerCase();
        if (!q) {
            return list.slice();
        }
        return list.filter(function (item) {
            if (!item) {
                return false;
            }
            var label = String(item.label || '').toLowerCase();
            var type = String(item.entityType || '').toLowerCase();
            var meta = String(item.meta || '').toLowerCase();
            return label.indexOf(q) !== -1 || type.indexOf(q) !== -1 || meta.indexOf(q) !== -1;
        });
    }

    /** Formats right-hand visit/recency text for one Recent-tab row. */
    function formatRecentBadgeText(item, mode) {
        if (!item) {
            return '';
        }
        var visits = item.visitCount != null && item.visitCount > 0
            ? item.visitCount + (item.visitCount === 1 ? ' visit' : ' visits')
            : '';
        var when = item.lastVisitedLabel || '';
        if (mode === 'most_used') {
            if (visits && when) {
                return visits + ' · ' + when;
            }
            return visits || when;
        }
        return when || visits;
    }
    // END recent

    var recentTabUrl = DEFAULT_RECENT_TAB_URL;
    var recentTabMode = 'recent'; // 'recent' | 'most_used'
    var recentTabItems = [];
    var recentTabStatus = 'idle'; // idle | pending | ok | error
    var recentTabAbort = null;
    var recentTabSeq = 0;

    function isModeAllowed(mode) {
        return MODE_ORDER.indexOf(mode) !== -1 || (mode === 'recent' && features.recent && heuresisOn);
    }
    var PREFIX_MODES = enabledPrefixes(features);
    var currentMode = 'command';
    var frozen = false;

    // --- Omnibar auto-mode label and mode menu ("Search and ask" is the user-facing name) ---
    // Unfrozen (auto) mode is what users know as "Anything": the chip says so instead of the
    // internal resting mode (Command), and the placeholder is whatever the app's markup put on the
    // input (each app words its own). Once auto mode has concluded Search or Ask for the query the
    // chip says "Anything: Search" so the verdict stays visible.
    var AUTO_META = { icon: '✳', label: 'Anything' };
    var autoPlaceholder = null; // the input's placeholder attribute as rendered, read once at init
    // Optional mode menu: an app that renders `#command-palette-mode-menu` (a [popover] holding
    // buttons with data-omnibar-mode="auto|command|search|web|ask") gets a dropdown on the chip
    // instead of the click-to-cycle chip. The menu's entries, groups and "coming soon" items are the
    // app's markup; this file only wires the live ones. Tab still cycles, prefixes still freeze.
    var modeMenu = null;

    // --- Search mode (issue #2150, epic #1338 carve 2 via #1834) ---
    // One POST to the server's omnibar endpoint answers both questions: what the Discover router
    // says about this query (`verdict`: search or command) and, for search, the results already
    // grouped by type. Auto (unfrozen) mode only asks when the query matches no screen; a frozen
    // Search mode (`#`, Tab) always asks.
    var SEARCH_ENDPOINT = '/api/v1/query/omnibar';
    var SEARCH_OVERRIDE_ENDPOINT = '/discover/omnibar/override';
    var SEARCH_MIN_CHARS = 2;
    var SEARCH_DEBOUNCE_MS = 300;
    var searchGroups = []; // {key, label, count, items[]}[] from the server
    var visibleSearchGroups = []; // searchGroups after dropping rows already pinned above them (issue #260)
    var searchResultTotal = 0; // deduplicated result count across pinned, search groups and content records
    var searchStatus = 'idle'; // idle | pending | ok | error
    var searchDiscoverUrl = null; // "Open in Discover" target for the last answer
    var searchNote = null; // server-side per-channel errors, shown muted under the groups
    var searchFragmentId = null; // fragmentId of the last answer (corpusminder#2703): the key the pick report is filed under
    // Web toggle (issue #2303): forces channel 1's external engines (Brave etc.) for Search mode. Session-only, off by default.
    var webOnly = false;
    var searchWebNotice = null; // {message, settingsUrl} the server returns for a forced run with no Web rows
    var webToggle = null;
    var searchPinnedCount = 0; // exact record matches drawn above the search groups on the Content tab
    var searchTimer = null;
    var searchAbort = null; // AbortController of the request in flight, where the browser has one
    var searchSeq = 0; // a response for an older query never lands over a newer one
    var autoVerdict = null; // 'search' | 'command' | 'ask' | null: what auto mode concluded for the current query

    // --- Heuresis All-tab parallel Documents & Glossary previews (issue #321) ---
    // Kept separate from the Content tab's Search state and the Glossary tab's Enter-only state so switching tabs
    // never leaks rows, error banners, or stale responses across tabs.
    var allExtrasQuery = '';
    var allDocRows = [];
    var allDocFragmentId = null;
    var allDocsStatus = 'idle'; // idle | pending | ok | dropped
    var allDocsTimer = null;
    var allDocsTimeout = null;
    var allDocsAbort = null;
    var allDocsSeq = 0;
    var allGlossaryRows = [];
    var allGlossaryStatus = 'idle'; // idle | pending | ok | dropped
    var allGlossaryTimer = null;
    var allGlossaryTimeout = null;
    var allGlossaryAbort = null;
    var allGlossarySeq = 0;

    // --- Glossary mode (oconeco-ui issue #158; corpusminder-spring PR #3775, issue #2350) ---
    // GET /api/v1/glossary?q=term answers {query, source: concepts|llm|none, entries[], llmDefinition, llmNotice, notice}.
    // Enter runs it, never a keystroke: when no concept matches the server makes one LLM call on the viewer's quota.
    var GLOSSARY_ENDPOINT = '/api/v1/glossary';
    var GLOSSARY_MAX_CHARS = 300; // the server's limit; longer is a 400
    var glossaryStatus = 'idle'; // idle | pending | ok | error
    var glossaryAnswer = null;
    var glossaryQuery = ''; // the trimmed query the answer (or the pending request) belongs to

    // --- Ask mode (issue #2302, epic #1338 carve 4) ---
    var AGENT_ENDPOINT = '/api/agent/sessions';
    // Where an Ask answer is shown (oconeco-ui#203). An app that hosts an Ask page renders
    // <meta name="oconeco-ask-page-url" content="/ask/{sessionId}"> (the template; absent = side panel only, as
    // before) and <meta name="oconeco-ask-open-in" content="page|panel"> (the viewer's saved choice; absent or
    // anything else = page, the default). The Heuresis dialog's own saved `askIn` wins once the viewer changes it.
    var askOpenInChoice = null; // 'page' | 'panel' once the viewer picked one in this page load
    var askMovedMidAnswer = false; // Full page was pressed while an answer was still streaming
    var askHandOverPending = false; // "Full page" was pressed before the session id arrived
    function metaContent(name) {
        var el = document.querySelector('meta[name="' + name + '"]');
        return el && el.content ? el.content : null;
    }
    function askPageTemplate() {
        var tpl = metaContent('oconeco-ask-page-url');
        return tpl && tpl.indexOf('{sessionId}') !== -1 && tpl.charAt(0) === '/' && tpl.charAt(1) !== '/' ? tpl : null;
    }
    function askPageUrl(sessionId) {
        return askPageTemplate().replace('{sessionId}', encodeURIComponent(sessionId));
    }
    function askOpenIn() {
        var saved = askOpenInChoice || (typeof heuresisSaved === 'object' && heuresisSaved ? heuresisSaved.askIn : null) || metaContent('oconeco-ask-open-in');
        return saved === 'panel' ? 'panel' : 'page';
    }
    function askOpensOnPage() {
        return askPageTemplate() !== null && askOpenIn() === 'page';
    }
    var askSessionId = null; // the panel keeps one agent session; follow-ups continue it
    var askBusy = false; // an answer is streaming: the follow-up form waits
    var askSource = null; // EventSource of the answer in flight
    var askRun = 0; // bumped by every question and follow-up; a late response for an older one is dropped
    var askStarting = false; // the first question's session POST is in flight; cleared on every exit (success, failure, abort)
    var askStoppedRun = 0; // the run Stop was pressed on, so its late POST response opens no stream
    var askPanel = null;
    var askScopeEl = null; // shows which forum(s) the active Ask session targets (issue #350)
    var askLog = null;
    var askInput = null;
    var askSendBtn = null;
    var askWorkEl = null; // the working indicator's root (oconeco/working, js/working.js), above the log
    var askWork = null; // its controller; null when working.js is not loaded
    var askDiscoverLink = null;
    var askAnswerEl = null; // the answer node tokens are appended to
    var askMdBtn = null;    // the "Markdown" on/off toggle in the Ask panel header (oconeco-ui#249)
    var askLastQuery = '';
    var askFullPageBtn = null; // the panel's "Full page" button (only when the app renders oconeco-ask-page-url)

    var forumPicker = null;
    var forumPickerSelected = null; // null = single-forum/page Ask; [] = all readable forums; [id, ...] = chosen subset
    var forumPickerReq = 0; // bumped on each open so a late fetch response never overwrites a newer list
    var forumLabelsById = {}; // cached { [id]: label } from GET /api/agent/sessions/forums or session responses
    var askGeneralMode = false; // true = general LLM with no corpus/RAG tools (noTools: true)
    var heuresisAskModeBox = null; // the "Ask mode" selector (Ask tab only: forum/docs vs all forums vs general LLM)
    var heuresisAskModeSelect = null;

    // BEGIN failure (extracted and run by tests/js/omnibar-failure.test.js; keep it free of DOM and page globals)
    // A failed omnibar/palette call used to vanish into an empty list (corpusminder#2973: an expired
    // session answers every /api call with a bare 401). Two rules live here: a 401 is shown as a
    // sign-in notice, and every failure is counted by a tiny beacon (status code and endpoint path,
    // never a body or the typed text) so "it breaks often" becomes a number.
    var CLIENT_ERROR_ENDPOINT = '/api/v1/client-errors';
    var SIGN_IN_PATH = '/login';
    var BEACON_QUIET_MS = 30000; // one beacon per endpoint+status per window, so typing into a dead session counts once, not once per keystroke

    /** The one-line notice for a status, or null when the status has no special message (the caller keeps its generic text). */
    function failureNotice(status) {
        if (status === 401) {
            return { text: 'You’ve been signed out — ', linkText: 'sign in again', href: SIGN_IN_PATH };
        }
        return null;
    }

    /** The message and action for a failed page-list load (issue #416): 0 = network, 401 = signed out, anything else = server. */
    function payloadFailureNotice(status) {
        if (status === 401) {
            return { text: 'You’re signed out.', signIn: { text: 'Sign in', href: SIGN_IN_PATH }, retryText: 'Try again' };
        }
        if (status === 0) {
            return { text: 'Can’t reach the server.', signIn: null, retryText: 'Try again' };
        }
        return { text: 'The server had a problem loading the page list.', signIn: null, retryText: 'Try again' };
    }

    /** The beacon payload: the path only (a query string can carry the typed text), status 0 for a network error. */
    function failureBeaconBody(endpoint, status) {
        var path = String(endpoint || '').split('?')[0].split('#')[0];
        var code = typeof status === 'number' && status >= 100 && status <= 599 ? status : 0;
        return { source: 'omnibar', endpoint: path, status: code };
    }

    /** True when this endpoint+status has not been reported inside the quiet window; records the report in `seen`. */
    function shouldReportFailure(seen, endpoint, status, now) {
        var key = String(endpoint || '').split('?')[0] + '|' + status;
        if (seen[key] !== undefined && now - seen[key] < BEACON_QUIET_MS) {
            return false;
        }
        seen[key] = now;
        return true;
    }

    var ASK_NETWORK_ERROR_TEXT = 'Connection interrupted or your session expired — reload the page and try again.';

    /** True when a fetch() rejection looks like a browser network/CORS abort (expired Cloudflare/login redirect or offline). */
    function isNetworkFetchError(err) {
        if (!err) {
            return false;
        }
        if (err.status !== undefined && err.status !== null) {
            return false;
        }
        if (err.name === 'TypeError') {
            return true;
        }
        var msg = typeof err.message === 'string' ? err.message : '';
        return /NetworkError|Failed to fetch|Load failed/i.test(msg);
    }

    /** Plain-English error text for an Ask fetch failure; replaces raw browser NetworkError strings. */
    function askErrorText(err) {
        if (isNetworkFetchError(err)) {
            return ASK_NETWORK_ERROR_TEXT;
        }
        return err && err.message ? err.message : 'Ask is unavailable right now.';
    }
    // END failure

    // BEGIN search (extracted and run by tests/js/search-mode.test.js; keep it free of DOM and page globals)
    // Whether auto mode should ask the router at all: only for a real query that no screen matched
    // and that is not the record-jump grammar (those stay Command).
    function shouldAutoSearch(query, screenCount, shorthand) {
        return query.length >= 2 && screenCount === 0 && !shorthand;
    }

    // Auto mode picks Ask for a question-shaped query (issue #2302): ends in '?', or at least two words
    // starting with one of these (or "tell me ..."). Rules only, never an LLM call. The server-side statement of the same
    // rules is OmnibarModeRules.kt (exposed as `suggestedMode`); change both, and both unit tests.
    var QUESTION_WORDS = ['who', 'what', 'why', 'how', 'should', 'can', 'is', 'does', 'explain', 'summarize', 'summarise', 'compare',
        'where', 'when', 'which', 'whose', 'are', 'do', 'did', 'will', 'would', 'could', 'was', 'were', 'has', 'have', 'list'];
    function isQuestionShaped(query) {
        var q = String(query || '').trim();
        if (q === '') {
            return false;
        }
        if (q.length > 1 && q.charAt(q.length - 1) === '?') {
            return true;
        }
        var words = q.split(/\s+/);
        var first = words[0].toLowerCase();
        if (first === 'tell') {
            return words.length >= 3 && words[1].toLowerCase() === 'me'; // "tell me ..." only; a page called "Tell ..." is not a question
        }
        return words.length >= 2 && QUESTION_WORDS.indexOf(first) !== -1;
    }

    // What the Ask panel sends along with the question: the current page path plus the search-context
    // pills' ids (the same ones Search mode uses). Only a site-relative path is sent.
    function askContext(dataset, pathname) {
        var ctx = searchScope(dataset);
        if (typeof pathname === 'string' && pathname.charAt(0) === '/' && pathname.charAt(1) !== '/') {
            ctx.path = pathname.slice(0, 200);
        }
        return ctx;
    }

    // The POST body for `POST /api/agent/sessions` (issues #154, #350; corpusminder-spring#3797).
    // When `noTools` is true (General LLM, no documents), sends `noTools: true` and strips forum scope so the
    // backend answers directly without corpus/RAG search tools.
    // Otherwise: `selectedForumIds` is null for a regular single-forum/page Ask: when `pageContext.forumId` is present,
    // send it as top-level `forumId` (so the server picks that forum's expert and limits retrieval to its
    // corpora) while keeping `pageContext` (including `pageContext.path`) and omitting `allForums`/`forumIds`.
    // When `selectedForumIds` is [] (every readable forum) or [id, ...] (chosen subset), send top-level
    // `allForums: true` and `forumIds`, and strip both top-level and `pageContext.forumId` — the backend
    // rejects `allForums: true` together with top-level `forumId` as HTTP 400, and the prompt hint should not
    // name a single forum on a multi-forum ask. Apps with no forum on the page send no `forumId` at all.
    function buildAskBody(query, pageContext, selectedForumIds, noTools) {
        var ctx = Object.assign({}, pageContext);
        var payload = { task: query, pageContext: ctx };
        if (noTools === true) {
            payload.noTools = true;
            delete payload.forumId;
            delete ctx.forumId;
            return payload;
        }
        if (selectedForumIds !== null && selectedForumIds !== undefined) {
            payload.allForums = true;
            payload.forumIds = selectedForumIds.slice();
            delete payload.forumId;
            delete ctx.forumId;
        } else {
            var forumId = ctx.forumId !== undefined && ctx.forumId !== null && ctx.forumId !== '' ? Number(ctx.forumId) : NaN;
            if (isFinite(forumId) && forumId > 0) {
                payload.forumId = forumId;
            }
        }
        return payload;
    }

    // Human-readable scope for the Ask panel header bar (issue #350): names the forum(s) being asked,
    // "General LLM · no documents" for a no-RAG direct ask, or returns '' when the request carries neither.
    function askScopeLabel(payload, forumNames) {
        if (!payload || typeof payload !== 'object') {
            return '';
        }
        if (payload.noTools === true) {
            return 'General LLM · no documents';
        }
        var names = forumNames || {};
        function labelFor(id) {
            var n = names[id] || names[String(id)];
            return typeof n === 'string' && n.trim() !== '' ? n.trim() : ('Forum #' + id);
        }
        if (payload.allForums === true) {
            var ids = Array.isArray(payload.forumIds) ? payload.forumIds : [];
            if (ids.length === 0) {
                return 'All forums';
            }
            var shown = ids.slice(0, 3).map(labelFor);
            var extra = ids.length > 3 ? ' +' + (ids.length - 3) + ' more' : '';
            return shown.join(', ') + extra;
        }
        var singleId = payload.forumId !== undefined && payload.forumId !== null && payload.forumId !== '' ? Number(payload.forumId) : NaN;
        if (isFinite(singleId) && singleId > 0) {
            return labelFor(singleId);
        }
        return '';
    }

    // "Open in Discover" for an Ask: the query in Discover's search box with channel 3 (RAG / Chat,
    // the "Ask an LLM" box) ticked, plus the same scope ids (or mode=DIRECT for no-documents asks).
    function discoverAskUrl(query, scope, noTools) {
        var url = '/discover?q=' + encodeURIComponent(query) + '&channels=3';
        if (noTools === true) {
            return url + '&mode=DIRECT';
        }
        ['forumId', 'contextId', 'templateId'].forEach(function (key) {
            if (scope && scope[key]) {
                url += '&' + key + '=' + encodeURIComponent(scope[key]);
            }
        });
        return url;
    }

    // The flat, selectable list for the dropdown: every group's rows in order, then a last
    // "Open in Discover" row when the server gave a target.
    function flattenSearchGroups(groups, discoverUrl) {
        var rows = [];
        (groups || []).forEach(function (group) {
            (group.items || []).forEach(function (item) {
                var route = item.url !== undefined ? item.url : (item.route || null);
                rows.push({ kind: 'search', item: { id: item.id !== undefined && item.id !== null ? item.id : null, title: item.title, snippet: item.snippet, route: route, channel: item.channel, group: group.key, type: item.type || null, domain: item.domain || null, code: item.code || null } });
            });
        });
        if (discoverUrl) {
            rows.push({ kind: 'discover', item: { title: 'Open in Discover →', route: discoverUrl } });
        }
        return rows;
    }

    // The POST body for one Search-mode query: the scope ids, the text, and `web: true` only while the
    // Web toggle is on (the server then ticks channel 1 and lifts its own-content-only limit).
    // `semantic: true` (the "Meaning, not just words" checkbox) makes the server embed the query, so the caller
    // passes it only for a committed search (Enter), never for an as-you-type call.
    function buildSearchBody(scope, query, web, semantic) {
        var body = Object.assign({}, scope);
        body.q = query;
        if (web) {
            body.web = true;
        }
        if (semantic) {
            body.semantic = true;
        }
        return body;
    }

    // The server's `webNotice` is {message, settingsUrl}; anything else (absent, malformed) means no notice.
    // A settings link is kept only when it is a site-relative path.
    function normalizeWebNotice(raw) {
        if (!raw || typeof raw.message !== 'string' || raw.message === '') {
            return null;
        }
        var url = typeof raw.settingsUrl === 'string' && raw.settingsUrl.charAt(0) === '/' && raw.settingsUrl.charAt(1) !== '/' ? raw.settingsUrl : null;
        return { message: raw.message, settingsUrl: url };
    }

    // Search scope follows the search-context pills (issue #876): the body data attributes the
    // server sets only for an id the user explicitly chose. A missing or non-numeric one is omitted.
    function searchScope(dataset) {
        var scope = {};
        ['forumId', 'contextId', 'templateId'].forEach(function (key) {
            var n = dataset && dataset[key] ? Number(dataset[key]) : NaN;
            if (isFinite(n) && n > 0) {
                scope[key] = n;
            }
        });
        return scope;
    }

    // An override is the user choosing a frozen mode that differs from what auto mode concluded
    // for the same non-empty query.
    function isModeOverride(verdict, modeUsed, query) {
        return !!verdict && query.trim() !== '' && modeUsed !== verdict;
    }

    // The server fetches a few rows per channel, so a count is exact only while no contributing channel
    // hit its limit: "Content (8+)" when one did (`capped`), "Content (3)" when none did.
    function groupLabel(group) {
        return group.label + ' (' + group.count + (group.capped ? '+' : '') + ')';
    }
    // Which row Enter acts on. In Search mode, Enter on a row the user never chose (the highlight is
    // still the automatic first row) runs the search: it opens the Discover row. Once the user moved
    // with the arrows or hovered, Enter opens that row. Ctrl/Cmd+Enter keeps opening the highlighted row.
    function enterTarget(rows, activeIndex, autoActive, mode, modifier) {
        if (!rows || activeIndex < 0 || activeIndex >= rows.length) {
            return null;
        }
        if (mode === 'search' && autoActive && !modifier) {
            for (var i = 0; i < rows.length; i++) {
                if (rows[i].kind === 'discover') {
                    return rows[i];
                }
            }
        }
        return rows[activeIndex];
    }

    // What the user picked from a Search-mode answer, for corpusminder's pick endpoint
    // (POST {SEARCH_ENDPOINT}/fragments/{id}/pick, body {kind, ref}). Only the rows that answer came
    // with count: a screen, record or Ask row is not a pick of that typed fragment. Null = report nothing.
    function pickReport(result, fragmentId) {
        if (!result || fragmentId === null || fragmentId === undefined || !result.item) {
            return null;
        }
        if (result.kind !== 'search' && result.kind !== 'discover') {
            return null;
        }
        return {
            path: '/fragments/' + encodeURIComponent(String(fragmentId)) + '/pick',
            body: { kind: result.kind === 'discover' ? 'discover' : 'search-row', ref: result.item.route || null }
        };
    }

    // Heuresis All tab (issue #321): caps and pure extractors for Documents, Glossary, and explicit Ask/Web rows.
    var ALL_DOCUMENTS_CAP = 3;
    var ALL_DOCUMENTS_TIMEOUT_MS = 1500;
    var ALL_GLOSSARY_CAP = 2;

    /** Top [max] document rows from an `/api/v1/query/omnibar` response; omits external web and non-document groups. */
    function extractAllDocuments(answer, max) {
        var cap = typeof max === 'number' && max > 0 ? max : ALL_DOCUMENTS_CAP;
        var groups = answer && Array.isArray(answer.groups) ? answer.groups : [];
        var rows = [];
        for (var g = 0; g < groups.length && rows.length < cap; g++) {
            var group = groups[g];
            if (!group) {
                continue;
            }
            var gk = String(group.key || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
            if (gk !== 'content' && gk !== 'document' && gk !== 'documents') {
                continue;
            }
            var items = Array.isArray(group.items) ? group.items : [];
            for (var i = 0; i < items.length && rows.length < cap; i++) {
                var item = items[i];
                if (!item || typeof item !== 'object' || !item.title) {
                    continue;
                }
                var route = item.url !== undefined ? item.url : (item.route || null);
                rows.push({
                    kind: 'search',
                    item: {
                        id: item.id !== undefined && item.id !== null ? item.id : null,
                        title: item.title,
                        snippet: item.snippet || null,
                        route: route,
                        channel: item.channel,
                        group: 'document',
                        type: item.type || 'document',
                        domain: item.domain || null,
                        code: item.code || null
                    }
                });
            }
        }
        return rows;
    }

    /** Top [max] curated concept entries from a `GET /api/v1/glossary` response; never returns an LLM fallback block. */
    function extractAllGlossary(answer, max) {
        var cap = typeof max === 'number' && max > 0 ? max : ALL_GLOSSARY_CAP;
        var entries = answer && Array.isArray(answer.entries) ? answer.entries : [];
        var rows = [];
        for (var i = 0; i < entries.length && rows.length < cap; i++) {
            var entry = entries[i];
            if (!entry || typeof entry !== 'object' || !entry.label) {
                continue;
            }
            rows.push({
                kind: 'glossary',
                item: {
                    title: entry.label + (entry.hierarchy ? ' · ' + entry.hierarchy : ''),
                    snippet: entry.definition || null,
                    summary: entry.definition || '',
                    route: entry.url || null,
                    type: entry.type || 'concept'
                }
            });
        }
        return rows;
    }

    /** Explicit Ask and Web tab-switch rows shown at the bottom of All for queries of 2+ characters (issue #321). */
    function allTabShortcuts(query, hasAsk, hasSearch) {
        var q = String(query || '').trim();
        if (q.length < 2) {
            return [];
        }
        var rows = [];
        if (hasAsk) {
            rows.push({ kind: 'tab', item: { tab: 'ask', title: "Ask about '" + q + "'", summary: 'Switch to the Ask tab', query: q } });
        }
        if (hasSearch) {
            rows.push({ kind: 'tab', item: { tab: 'web', title: "Search the web for '" + q + "'", summary: 'Switch to the Web tab', query: q } });
        }
        return rows;
    }
    // END search

    // BEGIN chiplabel (pure: tests/js/smarter-search.test.js runs this block alone)
    /** The chip text: the frozen mode, or "Anything" (plus auto mode's verdict once it has one). */
    function chipLabel(mode, isFrozen, modeMeta, autoMeta) {
        var meta = modeMeta[mode];
        if (isFrozen) {
            return meta.icon + ' ' + meta.label;
        }
        return autoMeta.icon + ' ' + autoMeta.label + (mode === 'command' ? '' : ': ' + meta.label);
    }

    /** Which mode-menu entry is current: auto, web (Search with the web flag on), ask-general (no docs), ask-all (forum picker), or the frozen mode. */
    function menuChoice(mode, isFrozen, web, allForums, askGeneral) {
        if (!isFrozen) {
            return 'auto';
        }
        if (mode === 'ask' && askGeneral) {
            return 'ask-general';
        }
        if (mode === 'ask' && allForums) {
            return 'ask-all';
        }
        return mode === 'search' && web ? 'web' : mode;
    }
    // END chiplabel

    function updateModeChip() {
        var meta = MODE_META[currentMode];
        if (modeChip) {
            // Command only: there is no auto mode to name, so the chip always reads as the frozen Command mode.
            modeChip.textContent = chipLabel(currentMode, frozen || MODE_ORDER.length === 1, MODE_META, AUTO_META);
        }
        if (input) {
            input.placeholder = (!frozen && autoPlaceholder) ? autoPlaceholder : MODE_PLACEHOLDER[currentMode];
        }
        if (modeLive) {
            modeLive.textContent = (frozen ? meta.label : AUTO_META.label) + ' mode';
        }
        if (webToggle) {
            webToggle.classList.toggle('hidden', currentMode !== 'search');
        }
        syncModeMenu();
        syncHeuresisTabs();
    }

    function syncAskModeSelect() {
        if (!heuresisAskModeSelect) {
            return;
        }
        if (askGeneralMode) {
            heuresisAskModeSelect.value = 'general';
        } else if (forumPickerSelected !== null) {
            heuresisAskModeSelect.value = 'all-forums';
        } else {
            heuresisAskModeSelect.value = 'rag';
        }
    }

    function syncModeMenu() {
        syncAskModeSelect();
        if (!modeMenu) {
            return;
        }
        var choice = menuChoice(currentMode, frozen, webOnly, forumPickerSelected !== null, askGeneralMode);
        Array.prototype.forEach.call(modeMenu.querySelectorAll('[data-omnibar-mode]'), function (item) {
            item.setAttribute('aria-checked', item.getAttribute('data-omnibar-mode') === choice ? 'true' : 'false');
        });
    }

    function buildForumPicker() {
        var el = document.createElement('div');
        el.id = 'omnibar-forum-picker';
        el.className = 'fixed z-50 rounded-md border border-line-strong bg-surface p-2 text-sm text-ink shadow-lg';
        el.style.margin = '0';
        el.setAttribute('popover', 'auto');

        var title = document.createElement('div');
        title.className = 'font-semibold text-ink mb-2';
        title.textContent = 'Ask in forums';
        el.appendChild(title);

        var list = document.createElement('div');
        list.className = 'flex flex-col gap-1 max-h-64 overflow-y-auto';
        el.appendChild(list);

        var applyBtn = document.createElement('button');
        applyBtn.type = 'button';
        applyBtn.className = 'mt-3 w-full rounded-sm bg-accent px-2 py-1 text-accent-ink font-medium disabled:bg-surface-2 disabled:text-ink-muted disabled:cursor-not-allowed';
        applyBtn.textContent = 'Apply';
        applyBtn.disabled = true;

        function syncApply() {
            var checkboxes = list.querySelectorAll('input[type="checkbox"]');
            var checkedCount = 0;
            for (var i = 0; i < checkboxes.length; i++) {
                if (checkboxes[i].checked) {
                    checkedCount++;
                }
            }
            applyBtn.disabled = checkboxes.length === 0 || checkedCount === 0;
        }

        list.addEventListener('change', syncApply);

        applyBtn.addEventListener('click', function () {
            var checkboxes = list.querySelectorAll('input[type="checkbox"]');
            var selected = [];
            for (var i = 0; i < checkboxes.length; i++) {
                if (checkboxes[i].checked) {
                    selected.push(Number(checkboxes[i].value));
                }
            }
            // Never submit 0 checked forums: the backend treats an empty forumIds list as every readable forum.
            if (checkboxes.length === 0 || selected.length === 0) {
                syncApply();
                return;
            }
            var nextSelected = selected.length === checkboxes.length ? [] : selected;
            try { el.hidePopover(); } catch (e) {}
            askGeneralMode = false;
            if (isOpen) {
                setMode('ask', true);
            } else {
                openOmnibar({ mode: 'ask', frozen: true, preserveQuery: true });
            }
            forumPickerSelected = nextSelected;
            syncModeMenu();
            if (isOpen && currentMode === 'ask') {
                renderAsk();
            }
            if (input) {
                input.focus();
            }
        });
        el.appendChild(applyBtn);

        document.body.appendChild(el);
        return { el: el, list: list, applyBtn: applyBtn, syncApply: syncApply };
    }

    function showAskForumPicker() {
        if (!forumPicker) {
            forumPicker = buildForumPicker();
        }
        var list = forumPicker.list;
        list.innerHTML = '<div class="text-ink-muted">Loading...</div>';
        forumPicker.syncApply();

        var r = (modeChip || input).getBoundingClientRect();
        forumPicker.el.style.top = Math.round(r.bottom + 6) + 'px';
        forumPicker.el.style.left = Math.round(Math.max(8, r.left - 8)) + 'px';

        if (modeMenu && typeof modeMenu.hidePopover === 'function') {
            try { modeMenu.hidePopover(); } catch (e) {}
        }
        try { forumPicker.el.showPopover(); } catch (e) {}

        var req = ++forumPickerReq;
        fetch('/api/agent/sessions/forums', { credentials: 'include' })
            .then(function (res) { if (!res.ok) throw new Error(); return res.json(); })
            .then(function (forums) {
                if (req !== forumPickerReq) {
                    return;
                }
                list.innerHTML = '';
                if (!Array.isArray(forums) || forums.length === 0) {
                    var empty = document.createElement('div');
                    empty.className = 'text-ink-muted';
                    empty.textContent = 'No readable forums';
                    list.appendChild(empty);
                    forumPicker.syncApply();
                    return;
                }
                forums.forEach(function (f) {
                    var label = document.createElement('label');
                    label.className = 'flex items-center gap-2 cursor-pointer text-ink';
                    var cb = document.createElement('input');
                    cb.type = 'checkbox';
                    cb.value = f.id;
                    var idNum = Number(f.id);
                    if (isFinite(idNum) && idNum > 0 && f.label) {
                        forumLabelsById[idNum] = String(f.label).trim();
                    }
                    cb.checked = !forumPickerSelected || forumPickerSelected.length === 0 || forumPickerSelected.indexOf(idNum) !== -1;
                    label.appendChild(cb);
                    label.appendChild(document.createTextNode(f.label || f.id));
                    list.appendChild(label);
                });
                forumPicker.syncApply();
            })
            .catch(function () {
                if (req !== forumPickerReq) {
                    return;
                }
                list.innerHTML = '<div class="text-bad">Failed to load forums</div>';
                forumPicker.syncApply();
            });
    }

    /** A live mode-menu entry was picked: switch mode (frozen, except "auto"), then back to typing. */
    function chooseMenuMode(choice) {
        if (choice === 'ask-all') {
            if (features.ask) {
                askGeneralMode = false;
                showAskForumPicker();
            }
            return;
        }
        if (choice === 'ask-general') {
            if (!features.ask) {
                return;
            }
            askGeneralMode = true;
            forumPickerSelected = null;
            if (isOpen) {
                setMode('ask', true);
                renderAsk();
            } else {
                openOmnibar({ mode: 'ask', frozen: true, preserveQuery: true });
            }
            syncModeMenu();
            if (modeMenu && modeMenu.hidePopover) {
                try { modeMenu.hidePopover(); } catch (e) { /* already closed */ }
            }
            if (input) {
                input.focus();
            }
            return;
        }
        var mode = choice === 'auto' ? 'command' : (choice === 'web' ? 'search' : choice);
        if (MODE_ORDER.indexOf(mode) === -1) {
            return;
        }
        askGeneralMode = false;
        forumPickerSelected = null;
        if (mode === 'search' && webOnly !== (choice === 'web')) {
            webOnly = choice === 'web';
            syncWebToggle();
            if (isOpen && currentMode === 'search' && frozen) {
                scheduleSearch(); // same mode, new web flag: setMode below would be a no-op
            }
        }
        if (isOpen) {
            setMode(mode, choice !== 'auto');
        } else {
            openOmnibar({ mode: mode, frozen: choice !== 'auto', preserveQuery: true });
        }
        syncModeMenu();
        if (modeMenu && modeMenu.hidePopover) {
            try { modeMenu.hidePopover(); } catch (e) { /* already closed */ }
        }
        if (input) {
            input.focus();
        }
    }

    /** Puts the (top-layer) menu just under the chip; a popover is otherwise centred on the screen. */
    function placeModeMenu() {
        if (!modeMenu || !modeChip) {
            return;
        }
        var r = modeChip.getBoundingClientRect();
        modeMenu.style.position = 'fixed';
        modeMenu.style.margin = '0';
        modeMenu.style.top = Math.round(r.bottom + 6) + 'px';
        modeMenu.style.left = Math.round(Math.max(8, r.left - 8)) + 'px';
    }

    // The Web toggle (issue #2303): flips the forced-web flag and re-runs the current Search query.
    function toggleWeb() {
        webOnly = !webOnly;
        syncWebToggle();
        if (isOpen && currentMode === 'search') {
            scheduleSearch();
        }
        if (input) {
            input.focus();
        }
    }

    function syncWebToggle() {
        if (!webToggle) {
            return;
        }
        webToggle.setAttribute('aria-pressed', webOnly ? 'true' : 'false');
        syncHeuresisTabs(); // the Web tab is the same state as the toggle
        webToggle.className = 'shrink-0 text-xs font-medium px-1.5 py-0.5 rounded-sm '
            + (webOnly ? 'bg-accent text-accent-ink' : 'text-ink-muted hover:text-ink hover:bg-surface-2')
            + (currentMode === 'search' ? '' : ' hidden');
        syncModeMenu();
    }

    /**
     * Switches mode in place (no reset of isOpen); a no-op re-entry announces/renders nothing
     * twice, unless [prefill] is given (a shorthand opener re-pressed while already in that exact
     * mode/frozen state still needs to reset the input text).
     */
    function setMode(mode, isFrozen, prefill) {
        var hasPrefill = typeof prefill === 'string';
        if (!isModeAllowed(mode)) {
            return; // a mode this app has not opted into
        }
        var wasAllForums = forumPickerSelected !== null;
        forumPickerSelected = null;
        if (currentMode === mode && frozen === isFrozen && !hasPrefill && !wasAllForums) {
            return;
        }
        // Choosing a frozen mode that differs from auto mode's own verdict for this query is a
        // mode override: logged once, best-effort, the way Discover logs a channel-box override.
        if (isFrozen && !hasPrefill && isModeOverride(autoVerdict, mode, input ? input.value : '')) {
            logModeOverride(mode);
        }
        currentMode = mode;
        frozen = isFrozen;
        heuresisOnly = null; // a mode change (prefix, Ctrl+J, another tab) leaves the Records tab
        cancelRecordRequest();
        cancelSearch();
        resetAllExtras();
        cancelRecentTab();
        resetGlossary();
        updateModeChip();
        if (hasPrefill) {
            applyPrefill(prefill);
        }
        if (mode === 'command') {
            recomputeCommandResults();
        } else {
            screenResults = [];
            recordResults = [];
            recordsStatus = 'idle';
            currentResults = [];
            activeIndex = -1;
            searchGroups = [];
            visibleSearchGroups = [];
            searchResultTotal = 0;
            searchStatus = 'idle';
            searchDiscoverUrl = null;
            searchFragmentId = null;
            searchNote = null;
            searchWebNotice = null;
            if (mode === 'recent') {
                fetchRecentTab();
            } else {
                renderResults();
                if (mode === 'search') {
                    scheduleSearch();
                }
            }
        }
    }

    function cycleMode() {
        forumPickerSelected = null;
        var next = MODE_ORDER[(MODE_ORDER.indexOf(currentMode) + 1) % MODE_ORDER.length];
        if (isOpen) {
            setMode(next, true);
        } else {
            // The mode chip is clickable even while the list is closed (self-review, issue #1350):
            // reopen here instead of letting setMode render into the still-hidden overlay, which is
            // what makes the click visibly do something rather than silently flip internal state.
            openOmnibar({ mode: next, frozen: true, preserveQuery: true });
        }
        if (input) {
            input.focus();
        }
    }

    /** Sets the input's value and puts the caret at the end (a `g f`-style opener's prefill). */
    function applyPrefill(text) {
        input.value = text;
        try {
            input.setSelectionRange(text.length, text.length);
        } catch (e) {
            // Some input types/browsers refuse setSelectionRange; the value is already set either way.
        }
    }

    /**
     * A `>`/`?`/`#` typed as the very first character freezes that mode and is stripped (section 7).
     * Routed through [setMode] (not a duplicate of its bookkeeping) so a prefix switching away from
     * Command also resets `currentResults`/`activeIndex` -- without that, Enter or the arrow keys
     * could act on a leftover Command-mode row while a "coming soon" placeholder was what's actually
     * on screen (self-review, issue #1350). Returns whether a prefix actually switched the mode, so
     * the caller doesn't also recompute/re-render on top of what [setMode] already did.
     */
    function checkPrefix() {
        var value = input.value;
        if (value.length === 0) {
            return false;
        }
        var mode = PREFIX_MODES[value.charAt(0)];
        if (!mode) {
            return false;
        }
        input.value = value.slice(1);
        setMode(mode, true);
        return true;
    }

    function buildResumeEntry() {
        var el = document.getElementById('header-resume-link');
        if (!el) {
            return null;
        }
        var route = el.getAttribute('href');
        var label = el.textContent.trim();
        if (!route || !label) {
            return null;
        }
        return { id: '__resume__', name: 'Resume: ' + label, route: route, summary: null, sectionName: 'Resume', retired: false };
    }

    function syncActiveDescendant() {
        if (!input) {
            return;
        }
        if (currentActiveHeader()) {
            input.setAttribute('aria-activedescendant', activeHeader.firstChild.id);
        } else if (activeIndex >= 0 && activeIndex < currentResults.length) {
            input.setAttribute('aria-activedescendant', 'command-palette-row-' + activeIndex);
        } else {
            input.removeAttribute('aria-activedescendant');
        }
        syncHeuresisFoot();
    }

    function readCache() {
        try {
            var raw = sessionStorage.getItem(storageKey);
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    }

    function writeCache(etag, payload) {
        try {
            sessionStorage.setItem(storageKey, JSON.stringify({ etag: etag, payload: payload }));
        } catch (e) {
            // sessionStorage unavailable (private browsing, quota, blocked site data) -- the
            // palette just re-fetches the full payload on every open instead of revalidating.
        }
    }

    // Set by the first 401 from any omnibar/palette call; the page needs a reload after signing in, so it never resets.
    var signedOut = false;
    var beaconSeen = {};

    /**
     * Records one failed omnibar/palette call: remembers a 401 for the sign-in notice and sends the
     * counting beacon. The beacon is best-effort in every way: it needs no CSRF token (/api is exempt),
     * works without a session (the expired-session case is the point), and any error in it is swallowed.
     * `status` is the HTTP status, or 0 for a network failure.
     */
    function noteFailure(endpoint, status) {
        if (status === 401) {
            signedOut = true;
        }
        try {
            if (!shouldReportFailure(beaconSeen, endpoint, status, Date.now())) {
                return;
            }
            fetch(CLIENT_ERROR_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify(failureBeaconBody(endpoint, status)),
                keepalive: true
            }).catch(function () { /* a beacon failure must never raise another error */ });
        } catch (e) { /* same */ }
    }

    /**
     * The HTTP status carried by one of this file's request errors (`e.status`); 0 only for a real fetch failure
     * (network error or abort); -1 for anything else with no status, e.g. a reply that was not JSON (issue #416).
     */
    function failureStatus(e) {
        if (e && typeof e.status === 'number') {
            return e.status;
        }
        return e && (e.name === 'AbortError' || isNetworkFetchError(e)) ? 0 : -1;
    }

    /** True when a redirected reply landed on the sign-in page (an app that sends a signed-out request to /login). */
    function redirectedToSignIn(response) {
        if (!response.redirected) {
            return false;
        }
        try {
            return new URL(response.url, window.location.href).pathname.indexOf(SIGN_IN_PATH) === 0;
        } catch (e) {
            return false;
        }
    }

    function requestError(message, endpoint, status) {
        var err = new Error(message + status);
        err.status = status;
        err.endpoint = endpoint;
        return err;
    }

    var payloadFailure = null; // HTTP status (0 = network) of the last failed page-list load; null once it loads (issue #416)

    /** Fetches the page list again after a failure; shared by the Try again button and Enter in the search box. */
    function retryPayload() {
        payloadFailure = null;
        renderResults();
        loadPayload().then(function () {
            if (isOpen && currentMode === 'command') {
                recomputeCommandResults(input.value.trim() !== '');
            }
            input.focus();
        });
    }

    /** The failed page-list row, first in the list: shared error style (text-bad, cross, role alert) with Try again, plus Sign in when signed out. */
    function appendPayloadFailure() {
        var notice = payloadFailureNotice(payloadFailure);
        if (!notice.signIn && signedOut) {
            // Another call (search, Ask) learnt the session is gone: keep Sign in next to the failure text.
            notice.signIn = { text: 'Sign in', href: SIGN_IN_PATH };
        }
        var li = document.createElement('li');
        li.setAttribute('role', 'alert');
        li.id = 'command-palette-load-failed';
        li.className = 'px-4 py-3 text-sm text-bad';
        li.appendChild(document.createTextNode('✕ '));
        var sr = document.createElement('span');
        sr.className = 'sr-only';
        sr.textContent = 'Error: ';
        li.appendChild(sr);
        li.appendChild(document.createTextNode(notice.text + ' '));
        if (notice.signIn) {
            var link = document.createElement('a');
            link.href = notice.signIn.href;
            link.className = 'text-accent hover:underline mr-2';
            link.textContent = notice.signIn.text;
            li.appendChild(link);
        }
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.id = 'command-palette-load-retry';
        retry.className = 'text-accent hover:underline';
        retry.textContent = notice.retryText;
        retry.addEventListener('click', retryPayload);
        li.appendChild(retry);
        // Tab cycles the mode, so the keyboard route to Try again is Enter in the search box (issue #416).
        var hint = document.createElement('span');
        hint.id = 'command-palette-load-enter-hint';
        hint.className = 'ml-2 text-ink-muted';
        hint.hidden = activeIndex >= 0;
        hint.textContent = 'or press Enter';
        li.appendChild(hint);
        resultsList.appendChild(li);
    }

    var retryRecordsWaiting = false; // set by Try again, cleared when any lookup answer lands (applyRecords)

    /** True while a Try again lookup is waiting for its answer (oconeco-ui#443): the line says "Searching…", never "No results". */
    function retryRecordsPending() {
        return retryRecordsWaiting && recordsStatus === 'pending';
    }

    /** Re-runs the lookup for the text already typed (Try again on the failure line): no retyping, no reload. */
    function retryRecords() {
        if (retryRecordsPending()) {
            if (input) {
                input.focus();
            }
            return; // a second click while the first lookup is out: one request only
        }
        if (currentMode === 'command') {
            recomputeCommandResults(true);
        } else if (currentMode === 'search') {
            if (searchStatus === 'ok' && contentRecordsApply()) {
                scheduleRecords(input.value.trim()); // only the record lookup: the keyword and meaning-based results on screen stay put
                if (recordsStatus === 'pending') {
                    retryRecordsWaiting = true;
                    rebuildSearchResults();
                    renderResults(); // swaps the failure line (and its button) for "Searching…"; focus goes to the search box below
                }
            } else {
                scheduleSearch();
            }
        }
        if (input) {
            input.focus();
        }
    }

    /**
     * The failed (or partial) record lookup, first in the list (oconeco-ui#412): icon + text so colour is never the only signal,
     * no role of its own (the text is spoken through the always-present #command-palette-failure-live), naming the kinds that were not searched, with Try again.
     * Nothing when the lookup is off or fine; a signed-out failure keeps its own notice.
     */
    var failureSpoken = false;

    /**
     * Called at the top of each render: the region is emptied after the render only if no failure line was built in it,
     * so an unchanged failure keeps the same text across re-renders and is not announced again.
     */
    function beginFailureLive() {
        failureSpoken = false;
        Promise.resolve().then(function () {
            if (!failureSpoken) {
                setFailureLive('');
            }
        });
    }

    /** Same text again is a no-op, so a re-render never makes the screen reader repeat the failure. */
    function setFailureLive(text) {
        if (failureLive && failureLive.textContent !== text) {
            failureLive.textContent = text;
        }
    }

    function appendRecordsFailure(searchesRecords) {
        if (!searchesRecords || signedOut || (recordsStatus !== 'unavailable' && recordsStatus !== 'partial')) {
            return;
        }
        var text;
        var named = failuresText(recordsFailures, recordsStatus === 'partial');
        if (named) {
            text = named; // the server said which kinds and why: prefer that over the generic status-code wording
        } else if (recordsStatus === 'partial') {
            text = 'Some results are missing: part of the search didn’t finish.';
        } else if (shorthandActive) {
            text = 'Couldn’t look up that record: ' + lookupFailureReason(recordsFailureStatus);
        } else {
            text = 'Couldn’t search ' + searchedKindsText(searchInList) + ': ' + lookupFailureReason(recordsFailureStatus);
        }
        var li = document.createElement('li');
        li.id = 'command-palette-records-failed'; // spoken through #command-palette-failure-live, so no role here (oconeco-ui#432)
        li.className = 'px-4 py-2 text-sm text-bad';
        li.appendChild(document.createTextNode('✕ '));
        var sr = document.createElement('span');
        sr.className = 'sr-only';
        sr.textContent = recordsStatus === 'partial' ? 'Warning: ' : 'Error: ';
        li.appendChild(sr);
        li.appendChild(document.createTextNode(text + ' '));
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.id = 'command-palette-records-retry';
        retry.className = 'text-accent hover:underline';
        retry.textContent = 'Try again';
        retry.addEventListener('click', retryRecords);
        li.appendChild(retry);
        resultsList.appendChild(li);
        failureSpoken = true;
        setFailureLive((recordsStatus === 'partial' ? 'Warning: ' : 'Error: ') + text);
    }

    /** With every Search in kind off, say so instead of showing a list that looks like "no matches" (oconeco-ui#412). */
    function appendNothingSelected(hasQuery) {
        if (!hasQuery || !searchInNothing(searchInList)) {
            return;
        }
        var li = document.createElement('li');
        li.setAttribute('role', 'presentation');
        li.id = 'command-palette-nothing-selected';
        li.className = 'px-4 py-3 text-sm text-ink-muted';
        li.textContent = 'Nothing selected to search. Pick a kind in “Search in” above.';
        resultsList.appendChild(li);
    }

    /** The "signed out" line, shown first in the results list whatever the mode, so an expired session never looks like "no matches". */
    function appendSignedOutNotice() {
        var notice = failureNotice(401);
        var li = document.createElement('li');
        li.setAttribute('role', 'presentation');
        li.id = 'command-palette-signed-out';
        li.className = 'px-4 py-3 text-sm text-ink';
        li.appendChild(document.createTextNode(notice.text));
        var link = document.createElement('a');
        link.href = notice.href;
        link.className = 'text-accent hover:underline';
        link.textContent = notice.linkText;
        li.appendChild(link);
        resultsList.appendChild(li);
    }

    function loadPayload() {
        if (payloadEntries) {
            return Promise.resolve(payloadEntries);
        }
        var cached = readCache();
        var headers = {};
        if (cached && cached.etag) {
            headers['If-None-Match'] = cached.etag;
        }
        // oconecoNotice: false: the palette shows its own load-failure row (#416), so the page-wide notice (#417) stays out.
        return fetch(PALETTE_ENDPOINT, { headers: headers, credentials: 'same-origin', oconecoNotice: false })
            .then(function (response) {
                if (response.status === 304 && cached) {
                    return cached.payload;
                }
                if (!response.ok) {
                    throw requestError('Palette payload request failed: ', PALETTE_ENDPOINT, response.status);
                }
                var etag = response.headers.get('ETag');
                return response.json().then(function (payload) {
                    writeCache(etag, payload);
                    return payload;
                }, function () {
                    // A 200 that is not JSON: a login page after a redirect, or a proxy page. The server answered, so never "can't reach".
                    throw requestError('Palette payload was not JSON: ', PALETTE_ENDPOINT, redirectedToSignIn(response) ? 401 : response.status);
                });
            })
            .then(function (payload) {
                payloadEntries = payload.entries || [];
                entityJumpEnabled = payload.entityJump === true;
                payloadFailure = null;
                signedOut = false; // a good load proves the session works again (e.g. signed back in from another tab)
                return payloadEntries;
            })
            .catch(function (e) {
                console.error('Command palette: failed to load entries', e);
                noteFailure(PALETTE_ENDPOINT, failureStatus(e));
                // Never latched (issue #416): payloadEntries stays null, so the next open or Try again fetches once more.
                payloadFailure = failureStatus(e);
                return [];
            });
    }

    function loadRecent() {
        return fetch(RECENT_ENDPOINT, { credentials: 'same-origin' })
            .then(function (response) { return response.ok ? response.json() : []; })
            .catch(function () { return []; });
    }

    // BEGIN score (extracted and run by tests/js/palette-score.test.js; keep it free of DOM and page globals)
    // Policy section 8, rule 5. Splits the query on spaces and requires EVERY word to match
    // something ("mat ref" finds "Materialize Refresh"). Each word takes its best field, in this
    // order: label (exact, prefix, word prefix, substring), keywords (word prefix, substring),
    // description (same), path, then letters-in-order on the label for words of 3+ characters.
    // A label hit always outranks a keyword hit, which outranks a description hit. Returns 0
    // when any word matches nothing. Field names: the wire format's label/path/description, or
    // corpusminder's name/route/summary (+ description) for the same things.
    function matchScore(entry, query) {
        var q = String(query || '').toLowerCase().trim();
        var terms = q.split(/\s+/).filter(function (t) { return t.length > 0; });
        if (terms.length === 0) {
            return 0;
        }
        var words = function (s) { return s.split(/[^a-z0-9]+/).filter(function (w) { return w.length > 0; }); };
        var wordPrefix = function (text, term) { return words(text).some(function (w) { return w.indexOf(term) === 0; }); };
        // Letters of term appear in order in text ("mtrl" in "materialize").
        var inOrder = function (text, term) {
            var i = 0;
            for (var c = 0; c < text.length && i < term.length; c++) {
                if (text.charAt(c) === term.charAt(i)) {
                    i++;
                }
            }
            return i === term.length;
        };

        var label = String(entry.label || entry.name || '').toLowerCase();
        var desc = (String(entry.summary || '') + ' ' + String(entry.description || '')).toLowerCase();
        var kw = String(entry.keywords || '').toLowerCase();
        var path = String(entry.path || entry.route || '').toLowerCase();

        // A query of 1-3 characters is too short to trust substrings: "ui" is inside "build" and "button", so it
        // matches the start of a word in the name or keywords and nothing else (oconeco-ui#412).
        var shortQuery = q.length <= 3;
        var total = 0;
        for (var t = 0; t < terms.length; t++) {
            var term = terms[t];
            var best = 0;
            if (shortQuery) {
                if (label === term) { best = 140; }
                else if (label.indexOf(term) === 0) { best = 120; }
                else if (wordPrefix(label, term)) { best = 100; }
                else if (wordPrefix(kw, term)) { best = 60; }
                if (best === 0) {
                    return 0;
                }
                total += best;
                continue;
            }
            if (label === term) { best = 140; }
            else if (label.indexOf(term) === 0) { best = 120; }
            else if (wordPrefix(label, term)) { best = 100; }
            else if (label.indexOf(term) !== -1) { best = 80; }
            else if (wordPrefix(kw, term)) { best = 60; }
            else if (kw.indexOf(term) !== -1) { best = 45; }
            else if (wordPrefix(desc, term)) { best = 40; }
            else if (desc.indexOf(term) !== -1) { best = 30; }
            else if (path.indexOf(term) !== -1) { best = 25; }
            else if (term.length >= 3 && inOrder(label, term)) { best = 15; }
            if (best === 0) {
                return 0; // every word must match something
            }
            total += best;
        }
        // Typing the label's own words in order ("full load") beats scattered hits.
        if (terms.length > 1 && label.indexOf(terms.join(' ')) !== -1) {
            total += 30;
        }
        return total;
    }
    // END score

    function scoreEntry(entry, query) {
        var score = matchScore(entry, query);
        if (score === 0) {
            return 0;
        }
        var recentIndex = recentEntryIds.indexOf(entry.id);
        if (recentIndex !== -1) {
            score += 30 - recentIndex; // recent picks float toward the top (decision D7)
        }
        return score;
    }

    function computeResults(query) {
        var trimmed = query.trim().toLowerCase();
        if (trimmed === '') {
            return blankQueryEntries(resumeEntry, recentEntryIds, payloadEntries, features.browse, MAX_RESULTS);
        }
        if (!searchInPagesOn(searchInList)) {
            return []; // Pages & commands is off: a typed query lists no screens or actions (oconeco-ui#412)
        }
        return (payloadEntries || [])
            .map(function (entry) { return { entry: entry, score: scoreEntry(entry, trimmed) }; })
            .filter(function (scored) { return scored.score > 0; })
            .sort(function (a, b) { return b.score - a.score; })
            .slice(0, MAX_RESULTS)
            .map(function (scored) { return scored.entry; });
    }

    var ROW_CLASS = 'px-4 py-2.5 flex items-center justify-between gap-3 cursor-pointer text-sm';
    // The selected row is the theme accent (policy: buttons, links, focus rings and the selected
    // row share it): a 4px accent bar, the --row-selected fill and a bold label (UI-GEN-15, #413). Was a literal
    // bg-indigo-50, then the pale accent-soft: too faint to tell which row Enter would open.
    // Only the result's title carries PAL_LABEL_CLASS and turns bold: the title sets its own font-medium, which beats a
    // weight inherited from the <li>, and snippets, badges and chips must keep their normal weight.
    var PAL_LABEL_CLASS = 'oc-pal-label';
    var ROW_ACTIVE_CLASS = ' bg-row-selected shadow-[inset_4px_0_0_var(--accent)] [&_.oc-pal-label]:font-semibold';
    var ROW_IDLE_CLASS = ' hover:bg-surface-2';

    function rowKey(result) {
        if (result.kind === 'more') {
            return 'more:' + result.item.bucket;
        }
        if (result.kind === 'tab') {
            return 'tab:' + result.item.tab;
        }
        if (result.kind === 'search' || result.kind === 'discover' || result.kind === 'glossary') {
            return result.kind + ':' + result.item.route + ':' + result.item.title;
        }
        return result.kind === 'screen' || result.kind === 'action' || result.kind === 'web'
            ? result.kind + ':' + result.item.id
            : 'record:' + result.item.type + ':' + result.item.id;
    }

    /**
     * The Places / Content layouts (issue #232): sets currentResults (and currentSections, one section id per row)
     * from the screens and actions [local] and the server's [records]. A section with rows still to show gets a
     * last "Load more" row ({kind: 'more', item: {bucket}}) that is selectable like any other row.
     */
    function planCurrentResults(local, records) {
        var aliases = kindAliases();
        var typed = records.map(function (r) {
            return { kind: 'record', item: r.item, group: recordGroup(r.item, aliases) };
        });
        if (heuresisOnly === 'places') { // the Places tab lists screens, actions and container records
            typed = typed.filter(function (r) { return r.group === 'PLACE'; });
        }
        var pinned = typed.filter(function (r) { return r.item.exact === true; });
        var rest = typed.filter(function (r) { return r.item.exact !== true; });
        lastPlan = planResults(currentLayout(), { pinned: pinned, local: local, records: rest, more: recordMore }, layoutShown, function (r) { return r.group; });
        currentResults = [];
        currentSections = [];
        lastPlan.forEach(function (section) {
            section.rows.forEach(function (row) {
                currentResults.push(row);
                currentSections.push(section.id);
            });
            if (section.more) {
                currentResults.push({ kind: 'more', item: { bucket: section.id } });
                currentSections.push(section.id);
            }
        });
    }

    /** Loaded record rows per bucket: what the next page's `offset` counts from. */
    function loadedCounts() {
        var aliases = kindAliases();
        var counts = { ALL: recordResults.length, PLACE: 0, CONTENT: 0 };
        recordResults.forEach(function (row) { counts[recordGroup(row, aliases)]++; });
        return counts;
    }

    /** Load more for a bucket: rows already loaded but not shown come first; only then does it ask the server. */
    function loadMore(bucket) {
        if (!isOpen || moreLoading[bucket]) {
            return;
        }
        var section = lastPlan.filter(function (s) { return s.id === bucket; })[0];
        if (!section) {
            return;
        }
        var active = activeIndex >= 0 ? currentResults[activeIndex] : null;
        if (active && active.kind === 'more') {
            autoActive = false; // the highlight is the user's: keep it on its row through the rebuild
        }
        if (section.hidden > 0) {
            revealRows(bucket);
        } else if (recordMore[bucket]) {
            fetchMoreRecords(bucket);
        }
    }

    function revealRows(bucket) {
        // The Content tab's records are always the CONTENT bucket; its flat layout counts them against the flat budget.
        var key = bucket === 'ALL' || (currentMode === 'search' && currentLayout() === 'flat') ? 'flat' : bucket;
        layoutShown[key] += MORE_PAGE;
        if (currentMode === 'search') {
            rebuildSearchResults(); // the Content tab draws its own list; rebuilding the Places/All one would misalign the rows
        } else {
            rebuildResults();
        }
        renderResults();
    }

    function fetchMoreRecords(bucket) {
        var seq = requestSeq;
        moreLoading[bucket] = true;
        renderResults();
        var forumScope = searchScope(document.body ? document.body.dataset : null).forumId;
        var url = entityUrl(recordsQuery, forumScope, moreParams(bucket, loadedCounts(), tabGroup()));
        fetch(url, { credentials: 'same-origin' })
            .then(function (response) {
                if (!response.ok) {
                    throw requestError('Palette entity request failed: ', ENTITY_ENDPOINT, response.status);
                }
                return response.json();
            })
            .then(function (body) {
                if (seq !== requestSeq || !isOpen) {
                    return; // a newer query or a close got there first
                }
                moreLoading[bucket] = false;
                var known = {};
                recordResults.forEach(function (row) { known[row.type + ':' + row.id] = true; });
                var fresh = ((body && body.results) || []).filter(function (row) { return !known[row.type + ':' + row.id]; });
                recordResults = recordResults.concat(fresh);
                // An empty page ends the paging whatever the flag says, so a server that keeps saying "more" cannot loop us.
                recordMore[bucket] = fresh.length > 0 && tabMore(parseHasMore(body))[bucket];
                revealRows(bucket);
            })
            .catch(function (e) {
                var aborted = e && e.name === 'AbortError';
                if (!aborted) {
                    noteFailure(e && e.endpoint ? e.endpoint : ENTITY_ENDPOINT, failureStatus(e));
                }
                if (seq !== requestSeq || !isOpen) {
                    return;
                }
                moreLoading[bucket] = false;
                renderResults(); // the row is back to "Load more": the user can try again
            });
    }

    /**
     * Load more also fires when its row scrolls into view. A row that is already in view when the list is drawn
     * does not fire (a short list would load everything at once and the grouped view's five rows would never hold);
     * it arms once it has been out of view, then fires on the next time it scrolls in.
     */
    function observeMoreRows() {
        if (moreObserver) {
            moreObserver.disconnect();
            moreObserver = null;
        }
        if (typeof IntersectionObserver !== 'function' || !resultsList) {
            return;
        }
        var rows = resultsList.querySelectorAll('[data-load-more]');
        if (rows.length === 0) {
            return;
        }
        var armed = {};
        moreObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                var bucket = entry.target.getAttribute('data-load-more');
                if (!entry.isIntersecting) {
                    armed[bucket] = true;
                } else if (armed[bucket]) {
                    armed[bucket] = false;
                    loadMore(bucket);
                }
            });
        }, { root: overlay && overlay.classList.contains('heuresis-results') ? overlay : null });
        Array.prototype.forEach.call(rows, function (row) { moreObserver.observe(row); });
    }

    function createMoreRow(result, index) {
        var li = document.createElement('li');
        li.id = 'command-palette-row-' + index;
        li.setAttribute('role', 'option');
        li.dataset.index = String(index);
        li.setAttribute('data-load-more', result.item.bucket);
        var label = document.createElement('span');
        label.className = 'mx-auto text-accent font-medium ' + PAL_LABEL_CLASS;
        label.textContent = moreLoading[result.item.bucket] ? 'Loading…' : 'Load more';
        li.appendChild(label);
        return li;
    }

    /**
     * Rebuilds the flat selectable list. A *manually* placed highlight (the user pressed an arrow
     * key or hovered a row -- `autoActive` false) keeps its row if it still exists after a refresh
     * (design 4.6: late record rows must not move a highlight the user actually chose). An
     * *automatic* one (still sitting on whatever row rendering picked by default) is re-picked from
     * scratch instead of looked up by key -- otherwise, in shorthand mode (issue #1367), the screens
     * group's synchronous first render would auto-claim the highlight before the async jump group
     * arrives, and the stale-row lookup would then "preserve" it there forever, leaving the jump
     * result -- the one thing Enter is supposed to open -- never highlighted at all. Ordinary mode
     * is unaffected either way: records only ever append after screens there, so the leading screen
     * row's index never moves regardless of which path picks it.
     *
     * While the shorthand lookup is still in flight, nothing is auto-highlighted at all (self-review
     * on issue #1367): auto-claiming the leading screen row the instant it renders, then yanking the
     * highlight onto the jump row once the fetch settles, left a window where a user who pressed
     * Enter on what looked like a highlighted screen match would land on the jump result instead.
     * Screens still render during that window -- only the automatic highlight waits.
     */
    function rebuildResults() {
        var previousKey = !autoActive && activeIndex >= 0 && activeIndex < currentResults.length
            ? rowKey(currentResults[activeIndex])
            : null;
        // Page actions (kind ACTION, corpusminder#3408) come from the same payload as screens and are
        // scored the same way; they render as their own "Actions" group right after the screens.
        var screenRows = screenResults.filter(function (entry) { return !isActionEntry(entry); })
            .map(function (entry) { return { kind: 'screen', item: entry }; });
        var actionRows = screenResults.filter(isActionEntry)
            .map(function (entry) { return { kind: 'action', item: entry }; });
        var recordRows = recordResults.map(function (row) { return { kind: 'record', item: row }; });
        if (heuresisOnly === 'jump') { // `g f` and friends: the jump rows only
            screenRows = [];
            actionRows = [];
        }
        currentSections = null;
        if (heuresisOn && !shorthandActive) {
            planCurrentResults(screenRows.concat(actionRows), recordRows);
        } else {
            currentResults = shorthandActive
                ? recordRows.concat(screenRows, actionRows)
                : screenRows.concat(actionRows, recordRows);
        }
        var webQuery = input ? input.value.trim() : '';
        var onAll = isHeuresisAllTab();
        var nothingSelected = searchInNothing(searchInList); // the Ask and Web shortcut rows stay; Documents and Glossary are searches too
        if (onAll && webQuery.length >= ENTITY_MIN_CHARS) {
            if (features.search && allDocsStatus === 'ok' && !nothingSelected) {
                allDocRows.forEach(function (docRow) {
                    currentResults.push(docRow);
                    if (currentSections) { currentSections.push('DOCUMENTS'); }
                });
            }
            if (features.glossary && allGlossaryStatus === 'ok' && !nothingSelected) {
                allGlossaryRows.forEach(function (glRow) {
                    currentResults.push(glRow);
                    if (currentSections) { currentSections.push('GLOSSARY'); }
                });
            }
            allTabShortcuts(webQuery, features.ask, features.search).forEach(function (scRow) {
                currentResults.push(scRow);
                if (currentSections) { currentSections.push('SHORTCUT'); }
            });
        }
        if (searchInWebOn(searchInList) && webQuery !== '' && !shorthandActive && heuresisOnly === null
            && !(onAll && features.search && webQuery.length >= ENTITY_MIN_CHARS)) {
            // Hand-off only (oconeco-ui#172): the row opens Discover; the palette never asks a web engine itself.
            currentResults.push({ kind: 'web', item: { id: 'web-handoff', name: 'Search the web in Discover', summary: 'Opens Discover with "' + webQuery + '"', sectionName: 'Web', route: webHandoffUrl(webQuery) } });
            if (currentSections) { currentSections.push('WEB'); }
        }
        var nextIndex = -1;
        if (previousKey !== null) {
            for (var i = 0; i < currentResults.length; i++) {
                if (rowKey(currentResults[i]) === previousKey) {
                    nextIndex = i;
                    break;
                }
            }
        }
        if (nextIndex === -1 && previousKey !== null && previousKey.indexOf('more:') === 0 && currentResults.length > 0) {
            var exhaustedBucket = previousKey.slice(5);
            if (currentSections) {
                for (var b = currentResults.length - 1; b >= 0; b--) {
                    if (currentSections[b] === exhaustedBucket) {
                        nextIndex = b;
                        break;
                    }
                }
            }
            if (nextIndex === -1) {
                nextIndex = currentResults.length - 1; // the Load more row used up its rows: stay at the end of the list, not back at the top
            }
        }
        var pendingShorthand = shorthandActive && recordsStatus === 'pending';
        // On All, while parallel lookups are still in flight and no matched row has arrived yet (only the
        // explicit Ask/Web tab-switch shortcuts sit at the bottom), wait before auto-highlighting a shortcut
        // so the highlight lands once on the first matched row and never jumps.
        var anyAllPending = onAll && (recordsStatus === 'pending' || allDocsStatus === 'pending' || allGlossaryStatus === 'pending');
        var onlyShortcutsSoFar = anyAllPending && !currentResults.some(function (r) { return r.kind !== 'tab'; });
        // A highlighted group header is a manual highlight too: with no row selected (its group is
        // collapsed) a late refresh must not auto-pick a row and drop the header (issue #233).
        var headerHeld = activeHeaderKey !== null && !autoActive;
        if (nextIndex === -1 && currentResults.length > 0 && !pendingShorthand && !onlyShortcutsSoFar && !headerHeld) {
            nextIndex = 0;
            autoActive = true;
        }
        activeIndex = nextIndex;
    }

    // BEGIN highlight (extracted and run by tests/js/palette-highlight.test.js; keep it free of DOM and page globals)
    // Typed-text highlighting for result rows (issue #231). Case- and accent-insensitive; the fold keeps
    // one output character per input character so ranges found in the folded text index the original.
    function foldText(text) {
        var out = '';
        var s = String(text || '');
        for (var i = 0; i < s.length; i++) {
            var f = s.charAt(i).normalize('NFD').charAt(0).toLowerCase();
            out += f.length === 1 ? f : s.charAt(i);
        }
        return out;
    }
    // [start, end) ranges of the query words in text: word-prefix hits, else (per word) substring hits.
    function highlightRanges(text, query) {
        var hay = foldText(text);
        var terms = foldText(query).split(/\s+/).filter(function (t) { return t.length > 0; });
        var ranges = [];
        var isWordChar = function (c) { return /[a-z0-9]/.test(c); };
        terms.forEach(function (term) {
            var prefix = [];
            var any = [];
            var at = hay.indexOf(term);
            while (at !== -1) {
                any.push(at);
                if (at === 0 || !isWordChar(hay.charAt(at - 1))) { prefix.push(at); }
                at = hay.indexOf(term, at + 1);
            }
            (prefix.length > 0 ? prefix : any).forEach(function (pos) { ranges.push([pos, pos + term.length]); });
        });
        ranges.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
        var merged = [];
        ranges.forEach(function (r) {
            var last = merged[merged.length - 1];
            if (last && r[0] <= last[1]) { last[1] = Math.max(last[1], r[1]); } else { merged.push([r[0], r[1]]); }
        });
        return merged;
    }
    // Pieces [{t: text, m: matched?}] for text. With max, a title longer than max whose first match would
    // fall past the cut shows a window around that match, with an ellipsis on each cut side.
    function highlightSegments(text, query, max) {
        var s = String(text || '');
        var ranges = highlightRanges(s, query);
        var from = 0;
        var to = s.length;
        if (max && s.length > max && ranges.length > 0 && ranges[0][1] > max) {
            from = Math.max(0, ranges[0][0] - Math.floor(max / 3));
            var space = s.indexOf(' ', from);
            if (from > 0 && space !== -1 && space < ranges[0][0]) { from = space + 1; }
            to = Math.min(s.length, from + max);
        }
        var out = [];
        if (from > 0) { out.push({ t: '\u2026 ', m: false }); }
        var pos = from;
        ranges.forEach(function (r) {
            var a = Math.max(r[0], from);
            var b = Math.min(r[1], to);
            if (b <= a) { return; }
            if (a > pos) { out.push({ t: s.slice(pos, a), m: false }); }
            out.push({ t: s.slice(a, b), m: true });
            pos = b;
        });
        if (pos < to) { out.push({ t: s.slice(pos, to), m: false }); }
        if (to < s.length) { out.push({ t: ' \u2026', m: false }); }
        return out;
    }
    // END highlight

    var MARK_CLASS = 'bg-warn-soft text-ink rounded-sm no-underline';
    var TITLE_WINDOW = 70;

    // Fills el with text, query words wrapped in <mark>. Built from DOM nodes: server text is never HTML.
    function appendHighlighted(el, text, query, max) {
        highlightSegments(text, query, max).forEach(function (seg) {
            if (seg.m) {
                var mark = document.createElement('mark');
                mark.className = MARK_CLASS;
                mark.textContent = seg.t;
                el.appendChild(mark);
            } else {
                el.appendChild(document.createTextNode(seg.t));
            }
        });
    }

    // The text the rows were actually searched with: in shorthand mode (`t settings`) the leading
    // type letter is a selector, not part of the query, so it must not be highlighted.
    function currentQueryText() {
        if (!input) {
            return '';
        }
        var shorthand = shorthandActive ? parseShorthand(input.value) : null;
        return shorthand ? shorthand.query : input.value.trim();
    }

    // The match sits in a field the row does not show: say where, muted, under the title.
    function appendMatchLine(parent, row, query) {
        var field = row.matchedField;
        if (!field || field === 'title' || field === 'code') {
            return;
        }
        var line = document.createElement('div');
        line.className = 'text-xs text-ink-muted truncate';
        line.dataset.matchLine = 'true';
        if (row.snippet) {
            appendHighlighted(line, row.snippet, query, 120);
        } else if (field !== 'other') {
            line.textContent = 'matched in: ' + field;
        } else {
            line.textContent = 'matched in: another field';
        }
        parent.appendChild(line);
    }

    function createScreenRow(entry, index) {
        var li = document.createElement('li');
        li.id = 'command-palette-row-' + index;
        li.setAttribute('role', 'option');
        li.dataset.index = String(index);

        var left = document.createElement('div');
        left.className = 'min-w-0';
        var nameRow = document.createElement('div');
        nameRow.className = 'flex items-center gap-2 text-ink font-medium truncate';
        var nameSpan = document.createElement('span');
        nameSpan.className = PAL_LABEL_CLASS;
        appendHighlighted(nameSpan, entry.name, currentQueryText(), TITLE_WINDOW);
        nameRow.appendChild(nameSpan);
        if (entry.retired) {
            var retiredBadge = document.createElement('span');
            retiredBadge.className = 'px-1.5 py-0.5 text-[10px] uppercase rounded bg-bad-soft text-bad';
            retiredBadge.textContent = 'retired';
            nameRow.appendChild(retiredBadge);
        }
        left.appendChild(nameRow);

        if (entry.summary && heuresisOn) {
            // Heuresis: one line per row, the summary muted after the name (the footer shows it in full).
            var inlineSummary = document.createElement('span');
            inlineSummary.className = 'heuresis-summary';
            inlineSummary.textContent = entry.summary;
            nameRow.appendChild(inlineSummary);
        } else if (entry.summary) {
            var summaryEl = document.createElement('div');
            summaryEl.className = 'text-xs text-ink-muted truncate';
            summaryEl.textContent = entry.summary;
            left.appendChild(summaryEl);
        }
        li.appendChild(left);

        var sectionBadge = document.createElement('span');
        sectionBadge.className = 'text-[11px] uppercase tracking-wide text-ink-muted flex-shrink-0';
        sectionBadge.textContent = entry.sectionName || '';
        heuresisChip(sectionBadge);
        li.appendChild(sectionBadge);
        return li;
    }

    function createRecordRow(row, index) {
        var li = document.createElement('li');
        li.id = 'command-palette-row-' + index;
        li.setAttribute('role', 'option');
        li.dataset.index = String(index);

        var query = currentQueryText();
        var left = document.createElement('div');
        left.className = 'min-w-0 flex flex-col';
        var line = document.createElement('div');
        line.className = 'min-w-0 flex items-center gap-2';
        if (row.code) {
            // Short name (e.g. "850A"): its own chip, highlighted, since the long title may not contain it.
            var chip = document.createElement('span');
            chip.className = 'font-mono text-[11px] px-1 rounded-sm bg-surface-2 text-ink flex-shrink-0';
            chip.dataset.codeChip = 'true';
            appendHighlighted(chip, row.code, query);
            line.appendChild(chip);
        }
        var title = document.createElement('div');
        title.className = 'min-w-0 text-ink font-medium truncate ' + PAL_LABEL_CLASS;
        appendHighlighted(title, row.title, query, TITLE_WINDOW);
        line.appendChild(title);
        left.appendChild(line);
        appendMatchLine(left, row, query);
        li.appendChild(left);

        var typeBadge = document.createElement('span');
        typeBadge.className = 'text-[11px] uppercase tracking-wide text-ink-muted flex-shrink-0';
        typeBadge.textContent = row.context || row.type || '';
        heuresisChip(typeBadge);
        li.appendChild(typeBadge);
        return li;
    }

    // Heuresis: the right-hand section/type label becomes a coloured chip. The hue comes from the label text, so
    // "ADMIN" is the same colour in every list; the colours are theme tokens (heuresis.css), never literals.
    function heuresisChip(badge) {
        if (!heuresisOn || !badge.textContent) {
            return;
        }
        var text = badge.textContent.toUpperCase();
        var hash = 0;
        for (var i = 0; i < text.length; i++) {
            hash = (hash * 31 + text.charCodeAt(i)) % 997;
        }
        badge.className = 'heuresis-chip';
        badge.setAttribute('data-hue', String(hash % HEURESIS_CHIP_HUES));
    }

    // --- Record-kind colour and icon (oconeco-ui#234) ---
    // The row's / group's kind (the server's `type` key, mapped by an app through data-omnibar-kind-aliases='{"task":"item"}'
    // on the input) gets its icon in the kind's --kind-* colour. All of it comes from js/type-chip.js + css/type-chip.css and is
    // skipped when either is absent or the key is not a known kind, so an app or an older server sees no change. These helpers
    // only decorate an already-built row or header; they never change how rows are built, ordered or selected.
    var kindAliasesCache = null;
    function kindAliases() {
        if (kindAliasesCache === null) {
            kindAliasesCache = {};
            try {
                var optionsEl = document.getElementById('command-palette-input'); // the omnibar's other data-omnibar-* options live here too
                var raw = optionsEl && optionsEl.getAttribute('data-omnibar-kind-aliases');
                var parsed = raw ? JSON.parse(raw) : null;
                if (parsed && typeof parsed === 'object') { kindAliasesCache = parsed; }
            } catch (e) { /* a bad attribute means no aliases */ }
        }
        return kindAliasesCache;
    }

    /** Puts the kind's icon in front of a row. [textSaysKind]: the row already shows a type word, so the icon is silent for screen readers. */
    function decorateKindRow(li, item, textSaysKind) {
        var chips = window.OconecoTypeChip;
        if (!chips || !li || !li.firstChild) { return; }
        var key = chips.keyOf(item, kindAliases());
        var icon = key ? chips.chip(key, { aliases: kindAliases(), iconOnly: true, silent: !!textSaysKind }) : null;
        if (!icon) { return; }
        li.firstChild.classList.add('flex-1'); // keeps the title left and the badge right with a third item in the flex row
        li.insertBefore(icon, li.firstChild);
    }

    /** Colours a group header in its kind and puts the icon between the chevron and the label (the label stays the button's last child). */
    function decorateKindHeader(groupUl, key) {
        var chips = window.OconecoTypeChip;
        var header = groupUl && groupUl.parentNode && groupUl.parentNode.previousSibling;
        var button = header && header.querySelector && header.querySelector('button');
        if (!chips || !button || button.children.length < 2) { return; }
        var kind = chips.resolve(key, kindAliases());
        var icon = kind.known ? chips.chip(kind.key, { aliases: kindAliases(), iconOnly: true, silent: true }) : null;
        if (!icon) { return; }
        button.insertBefore(icon, button.lastChild);
        button.style.color = 'var(--kind-' + kind.key + ')';
        header.dataset.kind = kind.key;
        header.dataset.family = kind.family;
    }

    function isActionEntry(entry) {
        return !!entry && String(entry.kind || '').toUpperCase() === 'ACTION';
    }

    // A page action row (corpusminder#3408): "Suggest refactor — Concept Builder", its summary below.
    // Picking it opens that page and points at the control; the palette never runs the action.
    function createActionRow(entry, index) {
        var li = createScreenRow(entry, index);
        li.dataset.actionId = String(entry.id);
        var parent = entry.parentName || entry.parentLabel || '';
        if (parent) {
            var nameSpan = li.querySelector('span');
            var parentSpan = document.createElement('span');
            parentSpan.className = 'font-normal text-ink-muted';
            parentSpan.textContent = '— ' + parent;
            nameSpan.parentNode.insertBefore(parentSpan, nameSpan.nextSibling);
        }
        return li;
    }

    // --- Collapsible result groups (issue #228) ---
    // Each group header is a toggle button. The collapsed state is remembered per tab + group label in
    // localStorage (GROUP_STORE_KEY) and can be seeded by the app. The lib only reports a toggle (the
    // `onGroupToggle` option and the `oconeco:palette-group-toggle` DOM event); it sends nothing anywhere.
    // App options are read lazily from `window.ocPaletteOptions` = { onGroupToggle(detail), collapsedGroups:
    // [{tab, group}] }; when `collapsedGroups` is an array it is the initial state and localStorage is not read.
    var GROUP_STORE_KEY = 'oconeco.palette.collapsedGroups.v1';
    var GROUP_EVENT = 'oconeco:palette-group-toggle';
    var groupState = null; // { "tab\u001fgroup": true } -- loaded on first use, mutated on toggle
    var groupSeq = 0;

    function paletteOptions() {
        return (typeof window !== 'undefined' && window.ocPaletteOptions) || {};
    }

    function groupStateKey(tab, group) {
        return tab + '\u001f' + group;
    }

    function groupTabId() {
        return heuresisOn ? heuresisCurrentTab() : currentMode;
    }

    function loadGroupState() {
        if (groupState) {
            return groupState;
        }
        groupState = {};
        var fromApp = paletteOptions().collapsedGroups;
        if (Array.isArray(fromApp)) {
            fromApp.forEach(function (g) {
                if (g && typeof g.tab === 'string' && typeof g.group === 'string') {
                    groupState[groupStateKey(g.tab, g.group)] = true;
                }
            });
            return groupState;
        }
        try {
            var parsed = JSON.parse(localStorage.getItem(GROUP_STORE_KEY) || '{}');
            if (parsed && typeof parsed === 'object') {
                groupState = parsed;
            }
        } catch (e) {
            // localStorage unavailable or corrupt: groups start expanded
        }
        return groupState;
    }

    function saveGroupState() {
        try {
            localStorage.setItem(GROUP_STORE_KEY, JSON.stringify(groupState));
        } catch (e) {
            // not remembered across reloads; the in-memory state still holds for this page
        }
    }

    function createGroupHeader(label, key, labelHasCount, action) {
        var header = document.createElement('li');
        header.setAttribute('role', 'presentation'); // not an option: never focusable or selectable
        header.className = 'px-4 pt-2 pb-1 text-[11px] uppercase tracking-wide text-ink-muted border-t border-hairline';
        if (heuresisOn) {
            header.className = 'heuresis-group';
        }
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'oc-group-toggle';
        button.id = 'command-palette-group-toggle-' + (++groupSeq);
        button.style.cssText = 'display:flex;align-items:center;gap:.35rem;'
            + (heuresisOn ? 'flex:1;min-width:0;' : 'width:100%;')
            + 'padding:0;margin:0;border:0;'
            + 'background:none;font:inherit;color:inherit;letter-spacing:inherit;text-transform:inherit;text-align:left;cursor:pointer';
        var chevron = document.createElement('span');
        chevron.setAttribute('aria-hidden', 'true');
        var text = document.createElement('span');
        button.appendChild(chevron);
        button.appendChild(text);
        header.appendChild(button);
        if (action && action.label && typeof action.onClick === 'function') {
            var link = document.createElement('a');
            link.href = action.href || '#';
            link.className = 'heuresis-group-link';
            link.textContent = action.label;
            if (action.dataAttr) {
                link.setAttribute(action.dataAttr, '');
            }
            link.addEventListener('mousedown', function (event) { event.preventDefault(); });
            link.addEventListener('click', function (event) {
                event.preventDefault();
                action.onClick();
            });
            header.appendChild(link);
        }
        header.dataset.groupKey = key;
        header.dataset.groupLabel = label;
        header.dataset.groupHasCount = labelHasCount ? '1' : '';
        // Keep the input focused on a mouse click so typing carries on. Keyboard users reach a header from the input with ArrowUp/Down (every theme; see moveActive); Tab also reaches it in Heuresis only (elsewhere Tab cycles modes).
        button.addEventListener('mousedown', function (event) { event.preventDefault(); });
        button.addEventListener('click', function () { toggleGroup(header, null); });
        button.addEventListener('keydown', function (event) {
            if (!event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) { // Alt+Left/Right stay the Heuresis tab switch
                event.preventDefault();
                event.stopPropagation();
                toggleGroup(header, event.key === 'ArrowLeft');
            }
        });
        return header;
    }

    function groupRowCount(groupUl) {
        return groupUl.querySelectorAll('[role="option"]').length;
    }

    /** Paints one header and its group from the stored state (no event). A group with no rows is never collapsed and has no toggle, so its notice stays visible. */
    function paintGroup(header, collapsed) {
        var groupUl = header.nextSibling && header.nextSibling.querySelector('ul');
        if (!groupUl) {
            return;
        }
        var button = header.firstChild;
        var label = header.dataset.groupLabel;
        if (groupRowCount(groupUl) === 0) {
            groupUl.hidden = false;
            button.disabled = true;
            button.classList.remove('oc-group-toggle');
            button.classList.add('oc-group-static');
            button.style.cursor = 'default';
            button.removeAttribute('aria-expanded');
            button.removeAttribute('aria-controls');
            button.firstChild.textContent = '';
            button.lastChild.textContent = label;
            return;
        }
        button.disabled = false;
        button.classList.add('oc-group-toggle');
        button.classList.remove('oc-group-static');
        button.style.cursor = 'pointer';
        button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        button.setAttribute('aria-controls', groupUl.id);
        button.firstChild.textContent = collapsed ? '▸' : '▾';
        button.lastChild.textContent = collapsed && !header.dataset.groupHasCount
            ? label + ' (' + groupRowCount(groupUl) + ')' : label;
        groupUl.hidden = collapsed;
    }

    // Keyboard stop on a group header (issue #228, every theme). Focus stays in the input; the header is
    // exposed through aria-activedescendant like a row. Null when a row (or nothing) is the active stop.
    var activeHeader = null;
    // The highlighted header's group key. The element is replaced on every re-render, so identity is
    // kept by key and restored after the render (issue #233); a header that is gone clears the highlight.
    var activeHeaderKey = null;

    function currentActiveHeader() {
        if (activeHeader && !resultsList.contains(activeHeader)) {
            activeHeader = null; // the list re-rendered under it
        }
        return activeHeader;
    }

    function setActiveHeader(header) {
        var old = activeHeader;
        activeHeader = header;
        activeHeaderKey = header ? header.dataset.groupKey : null;
        if (old && old !== header && old.firstChild) {
            old.firstChild.style.outline = '';
        }
        if (header) {
            header.firstChild.style.outline = '2px solid currentColor';
            header.firstChild.style.outlineOffset = '1px';
            input.setAttribute('aria-activedescendant', header.firstChild.id);
            header.scrollIntoView && header.scrollIntoView({ block: 'nearest' });
        }
    }

    /** Header (with a toggle) and visible-row stops in list order. */
    function navStops() {
        var stops = [];
        Array.prototype.forEach.call(resultsList.querySelectorAll('[data-group-key], [role="option"]'), function (el) {
            if (el.dataset.groupKey !== undefined) {
                if (el.firstChild.classList.contains('oc-group-toggle')) {
                    stops.push({ header: el });
                }
            } else if (!el.closest('ul[hidden]')) {
                stops.push({ index: Number(el.dataset.index) });
            }
        });
        return stops;
    }

    function isRowCollapsed(index) {
        var el = index >= 0 ? document.getElementById('command-palette-row-' + index) : null;
        return !!(el && el.closest('ul[hidden]'));
    }

    /** Called after each render: applies remembered state to every header, then keeps the highlight on a visible row. */
    function applyCollapsedGroups() {
        var headers = resultsList.querySelectorAll('[data-group-key]');
        if (headers.length === 0) {
            restoreActiveHeader(headers);
            return;
        }
        var state = loadGroupState();
        var tab = groupTabId();
        Array.prototype.forEach.call(headers, function (header) {
            paintGroup(header, !!state[groupStateKey(tab, header.dataset.groupKey)]);
        });
        restoreActiveHeader(headers);
        if (!currentActiveHeader() && isRowCollapsed(activeIndex)) {
            var next = -1;
            for (var i = 0; i < currentResults.length; i++) {
                if (!isRowCollapsed(i)) {
                    next = i;
                    break;
                }
            }
            activeIndex = next;
            updateActiveHighlight();
            syncActiveDescendant();
        }
    }

    /**
     * After a render: puts the header highlight back on the same group's new header (by key, not index).
     * If that header is gone (or the user never moved the highlight) the header highlight is dropped, and
     * a manually placed highlight is cleared rather than left to fall onto whatever row index is current,
     * so Enter can never open a row the user did not highlight.
     */
    function restoreActiveHeader(headers) {
        if (activeHeaderKey === null) {
            return;
        }
        var found = null;
        if (!autoActive) {
            Array.prototype.forEach.call(headers, function (header) {
                if (header.dataset.groupKey === activeHeaderKey && header.firstChild.classList.contains('oc-group-toggle')) {
                    found = header;
                }
            });
        }
        if (found) {
            setActiveHeader(found);
        } else {
            activeHeader = null;
            activeHeaderKey = null;
            if (!autoActive) {
                activeIndex = -1;
            }
        }
        updateActiveHighlight();
    }

    /** Collapses (`force` true), expands (false) or flips (null) a group, then reports it once if it changed. */
    function toggleGroup(header, force) {
        var state = loadGroupState();
        var tab = groupTabId();
        var key = header.dataset.groupKey;
        var stateKey = groupStateKey(tab, key);
        var was = !!state[stateKey];
        var collapsed = force === null ? !was : force;
        if (collapsed === was) {
            return;
        }
        if (collapsed) {
            state[stateKey] = true;
        } else {
            delete state[stateKey];
        }
        saveGroupState();
        paintGroup(header, collapsed);
        if (collapsed && isRowCollapsed(activeIndex)) {
            applyCollapsedGroups();
        }
        var headers = resultsList.querySelectorAll('[data-group-key]');
        var detail = {
            tab: tab,
            group: key,
            collapsed: collapsed,
            query: input ? input.value : '',
            rowCount: groupRowCount(header.nextSibling.querySelector('ul')),
            groupOrder: Array.prototype.indexOf.call(headers, header)
        };
        var callback = paletteOptions().onGroupToggle;
        if (typeof callback === 'function') {
            try {
                callback(detail);
            } catch (e) {
                // an app callback must never break the palette
            }
        }
        header.dispatchEvent(new CustomEvent(GROUP_EVENT, { bubbles: true, detail: detail }));
    }

    /**
     * Appends a labelled header row plus a `role="group"` `<ul>` wrapper, and returns the wrapper. [key] is
     * the stable name the state is remembered under (defaults to [label]); pass it when [label] already ends
     * in a count ("Content (8+)") so a collapsed header does not add a second one.
     */
    function appendGroup(label, key, action) {
        resultsList.appendChild(createGroupHeader(label, key === undefined ? label : key, key !== undefined, action));
        var groupWrapper = document.createElement('li');
        groupWrapper.setAttribute('role', 'presentation');
        var group = document.createElement('ul');
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', label);
        group.id = 'command-palette-group-' + (++groupSeq);
        groupWrapper.appendChild(group);
        resultsList.appendChild(groupWrapper);
        return group;
    }

    function bindRow(li, result, index) {
        li.className = ROW_CLASS + (index === activeIndex ? ROW_ACTIVE_CLASS : ROW_IDLE_CLASS);
        var item = result && result.item;
        li.dataset.summary = (item && (item.summary || item.snippet || item.description)) || ''; // the Heuresis footer line
        li.addEventListener('mouseenter', function () {
            setActiveHeader(null);
            activeIndex = index;
            autoActive = false;
            updateActiveHighlight();
        });
        li.addEventListener('click', function (event) {
            navigateTo(result, event.ctrlKey || event.metaKey);
        });
    }

    // Ask mode's list (issue #2302): one actionable row, or a sign-in / hint line. The sign-in case never calls anything.
    function askAvailable() {
        return !anchorEl || anchorEl.getAttribute('data-omnibar-ask') !== 'signin';
    }

    function askRagTrackLabel() {
        if (forumPickerSelected !== null) {
            var allLabel = askScopeLabel({ allForums: true, forumIds: forumPickerSelected }, currentForumNames());
            return (allLabel || 'All forums') + ' (uses docs)';
        }
        var ds = document.body ? document.body.dataset : null;
        var fid = ds ? searchScope(ds).forumId : null;
        if (fid) {
            var forumName = currentForumNames()[fid] || ('Forum #' + fid);
            return 'Forum expert · ' + forumName + ' (uses docs)';
        }
        return 'Documents & forums (RAG)';
    }

    function renderAsk() {
        resultsList.innerHTML = '';
        beginFailureLive();
        emptyState.classList.add('hidden');
        var query = input.value.trim();
        currentResults = [];
        activeIndex = -1;
        var ragLabel = askRagTrackLabel();
        if (!askAvailable()) {
            appendSearchMessage('Sign in with a full account to ask questions.');
        } else if (query === '') {
            if (askGeneralMode) {
                appendSearchMessage('General LLM (no documents): type a question and press Enter.');
            } else {
                appendSearchMessage(ragLabel + ': type a question and press Enter.');
            }
        } else {
            var rowTitle = askGeneralMode
                ? 'General LLM (no docs) — Ask: ' + query
                : ragLabel + ' — Ask: ' + query;
            currentResults = [{ kind: 'ask', item: { title: rowTitle, query: query, noTools: askGeneralMode } }];
            activeIndex = 0;
            var li = createSearchRow(currentResults[0], 0);
            bindRow(li, currentResults[0], 0);
            resultsList.appendChild(li);
            var bar = document.createElement('li');
            bar.setAttribute('role', 'presentation');
            bar.className = 'px-4 py-2 text-xs text-ink-muted flex flex-wrap items-center gap-2';
            var hint = document.createElement('span');
            hint.textContent = askGeneralMode
                ? 'Enter asks the general LLM directly without searching your documents.'
                : 'Enter searches your documents and asks the LLM.';
            bar.appendChild(hint);
            var flipBtn = document.createElement('button');
            flipBtn.type = 'button';
            flipBtn.setAttribute('data-ask-mode-switch', askGeneralMode ? 'rag' : 'general');
            flipBtn.className = 'rounded-sm border border-line-strong px-2 py-0.5 text-xs font-medium text-ink hover:bg-surface-2';
            flipBtn.textContent = askGeneralMode ? 'Use forum/docs instead' : 'Use general LLM (no docs)';
            flipBtn.addEventListener('click', function () {
                askGeneralMode = !askGeneralMode;
                if (askGeneralMode) {
                    forumPickerSelected = null;
                }
                syncModeMenu();
                renderAsk();
                if (input) {
                    input.focus();
                }
            });
            bar.appendChild(flipBtn);
            resultsList.appendChild(bar);
        }
        syncActiveDescendant();
        if (statusEl) {
            statusEl.textContent = '';
        }
    }

    /** Forgets any glossary answer or request in flight (a mode change, or a query that no longer matches the answer). */
    function resetGlossary() {
        glossaryStatus = 'idle';
        glossaryAnswer = null;
        glossaryQuery = '';
    }

    /** One text block in the Glossary list (not selectable): [lead] in ink, [muted] under it. */
    function appendGlossaryBlock(lead, muted) {
        var li = document.createElement('li');
        li.setAttribute('role', 'presentation');
        li.className = 'px-4 py-3';
        var p = document.createElement('div');
        p.className = 'text-sm text-ink';
        p.textContent = lead;
        li.appendChild(p);
        if (muted) {
            var note = document.createElement('div');
            note.className = 'text-xs text-ink-muted mt-1';
            note.textContent = muted;
            li.appendChild(note);
        }
        resultsList.appendChild(li);
    }

    /** The one selectable "Define"/"Retry" row: Enter on it runs the lookup for [query]. */
    function appendGlossaryDefineRow(title, query) {
        currentResults = [{ kind: 'define', item: { title: title, query: query } }];
        activeIndex = 0;
        var li = createSearchRow(currentResults[0], 0);
        bindRow(li, currentResults[0], 0);
        resultsList.appendChild(li);
    }

    /**
     * Glossary mode's list: a "Define" row to press Enter on; then the matching concepts (selectable, Enter opens
     * the concept page), or the LLM's definition under the server's notice that it is not curated, or the server's
     * "none" notice. The answer is only shown while the input still holds the query it was asked for.
     */
    function renderGlossary() {
        emptyState.classList.add('hidden');
        var query = input.value.trim();
        currentResults = [];
        activeIndex = -1;
        if (signedOut) {
            appendSignedOutNotice();
        }
        if (query === '') {
            appendSearchMessage('Type a term and press Enter to see what it means here, from the concepts you can see.');
        } else if (query.length > GLOSSARY_MAX_CHARS) {
            appendSearchMessage('Keep the term under ' + GLOSSARY_MAX_CHARS + ' characters.');
        } else if (glossaryStatus === 'pending' && glossaryQuery === query) {
            appendSearchMessage('Looking it up…');
        } else if (glossaryStatus === 'error' && glossaryQuery === query) {
            // Keep a selectable row so Enter retries without editing the term first.
            appendGlossaryDefineRow('Retry: ' + query, query);
            if (!signedOut) {
                appendSearchMessage('Glossary is unavailable right now. Enter retries.');
            }
        } else if (glossaryStatus === 'ok' && glossaryAnswer && glossaryQuery === query) {
            var entries = glossaryAnswer.entries || [];
            if (entries.length > 0) {
                var wrapper = appendGroup('Defined here');
                entries.forEach(function (entry, i) {
                    var result = { kind: 'glossary', item: {
                        title: entry.label + (entry.hierarchy ? ' · ' + entry.hierarchy : ''),
                        snippet: entry.definition, summary: entry.definition, route: entry.url } };
                    currentResults.push(result);
                    var li = createSearchRow(result, i);
                    bindRow(li, result, i);
                    wrapper.appendChild(li);
                });
                activeIndex = 0;
                appendSearchMessage('Enter opens the concept. Esc closes.');
            } else if (glossaryAnswer.source === 'llm' && glossaryAnswer.llmDefinition) {
                appendGlossaryBlock(glossaryAnswer.llmDefinition,
                    glossaryAnswer.llmNotice || 'Not a curated definition: no concept you can see defines this term.');
            } else {
                appendSearchMessage(glossaryAnswer.notice || 'No concept you can see defines this term.');
            }
        } else {
            appendGlossaryDefineRow('Define: ' + query, query);
            appendSearchMessage('Enter looks the term up in the concepts you can see. If none define it, an LLM may answer, labelled as such.');
        }
        applyCollapsedGroups();
        syncActiveDescendant();
        if (statusEl) {
            statusEl.textContent = '';
        }
    }

    /** Runs the lookup for [query] (Enter on the Define row); one request at a time, a newer one wins. */
    function runGlossary(query) {
        if (query.length === 0 || query.length > GLOSSARY_MAX_CHARS) {
            return;
        }
        cancelSearch(); // aborts any request in flight and stales its response
        var mine = searchSeq;
        glossaryStatus = 'pending';
        glossaryAnswer = null;
        glossaryQuery = query;
        renderResults();
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        searchAbort = controller;
        var init = { method: 'GET', headers: { 'Accept': 'application/json' }, credentials: 'same-origin' };
        if (controller) {
            init.signal = controller.signal;
        }
        fetch(GLOSSARY_ENDPOINT + '?q=' + encodeURIComponent(query), init)
            .then(function (response) {
                if (!response.ok) {
                    throw requestError('glossary ', GLOSSARY_ENDPOINT, response.status);
                }
                return response.json();
            })
            .then(function (answer) {
                if (mine !== searchSeq || !isOpen || currentMode !== 'glossary') {
                    return;
                }
                glossaryAnswer = answer;
                glossaryStatus = 'ok';
                autoActive = true;
                renderResults();
            })
            .catch(function (e) {
                if (!(e && e.name === 'AbortError')) {
                    noteFailure(GLOSSARY_ENDPOINT, failureStatus(e));
                }
                if (mine !== searchSeq || !isOpen || currentMode !== 'glossary') {
                    return;
                }
                console.warn('omnibar glossary failed', e);
                glossaryStatus = 'error';
                renderResults();
            });
    }

    // --- Heuresis Recent tab (opt-in: data-omnibar-features="... heuresis recent") ---

    function cancelRecentTab() {
        if (recentTabAbort !== null) {
            recentTabAbort.abort();
            recentTabAbort = null;
        }
        recentTabSeq++;
    }

    function fetchRecentTab() {
        cancelRecentTab();
        var mine = recentTabSeq;
        recentTabStatus = 'pending';
        recentTabItems = [];
        syncRecentBar();
        renderResults();
        var url = buildRecentTabUrl(recentTabUrl, recentTabMode, RECENT_TAB_LIMIT);
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        recentTabAbort = controller;
        var init = { method: 'GET', headers: { 'Accept': 'application/json' }, credentials: 'same-origin' };
        if (controller) {
            init.signal = controller.signal;
        }
        fetch(url, init)
            .then(function (response) {
                if (!response.ok) {
                    throw requestError('recent ', recentTabUrl, response.status);
                }
                return response.json();
            })
            .then(function (data) {
                if (mine !== recentTabSeq || !isOpen || currentMode !== 'recent') {
                    return;
                }
                recentTabAbort = null;
                recentTabItems = normalizeRecentPayload(data);
                recentTabStatus = 'ok';
                autoActive = true;
                renderResults();
            })
            .catch(function (e) {
                if (!(e && e.name === 'AbortError')) {
                    noteFailure(recentTabUrl, failureStatus(e));
                }
                if (mine !== recentTabSeq || !isOpen || currentMode !== 'recent') {
                    return;
                }
                recentTabAbort = null;
                console.warn('omnibar recent failed', e);
                recentTabStatus = 'error';
                renderResults();
            });
    }

    function createRecentRow(item, index) {
        var li = document.createElement('li');
        li.id = 'command-palette-row-' + index;
        li.setAttribute('role', 'option');
        li.dataset.index = String(index);

        var query = currentQueryText();
        var left = document.createElement('div');
        left.className = 'min-w-0';
        var nameRow = document.createElement('div');
        nameRow.className = 'flex items-center gap-2 text-ink font-medium truncate';
        var nameSpan = document.createElement('span');
        nameSpan.className = PAL_LABEL_CLASS;
        appendHighlighted(nameSpan, item.label, query, TITLE_WINDOW);
        nameRow.appendChild(nameSpan);
        if (item.meta) {
            var inlineMeta = document.createElement('span');
            inlineMeta.className = 'heuresis-summary';
            appendHighlighted(inlineMeta, item.meta, query, 120);
            nameRow.appendChild(inlineMeta);
        }
        left.appendChild(nameRow);
        li.appendChild(left);

        var right = document.createElement('div');
        right.className = 'flex items-center gap-2 flex-shrink-0';
        var badgeText = formatRecentBadgeText(item, recentTabMode);
        if (badgeText) {
            var metaBadge = document.createElement('span');
            metaBadge.className = 'heuresis-recent-meta';
            metaBadge.textContent = badgeText;
            right.appendChild(metaBadge);
        }
        if (item.entityType) {
            var typeBadge = document.createElement('span');
            typeBadge.className = 'text-[11px] uppercase tracking-wide text-ink-muted flex-shrink-0';
            typeBadge.textContent = item.entityType;
            heuresisChip(typeBadge);
            right.appendChild(typeBadge);
        }
        li.appendChild(right);
        decorateKindRow(li, { type: item.entityType }, !!item.entityType);
        return li;
    }

    function renderRecent() {
        emptyState.classList.add('hidden');
        var query = input.value.trim();
        currentResults = [];
        activeIndex = -1;
        if (signedOut) {
            appendSignedOutNotice();
        }
        if (recentTabStatus === 'pending') {
            appendSearchMessage('Loading…');
        } else if (recentTabStatus === 'error') {
            if (!signedOut) {
                appendSearchMessage('Recent history is unavailable right now.');
            }
        } else {
            var filtered = filterRecentItems(recentTabItems, query);
            if (filtered.length === 0) {
                appendSearchMessage(query
                    ? 'No matching recent items.'
                    : (recentTabMode === 'most_used' ? 'No frequently visited items yet.' : 'No recent items yet.'));
            } else {
                filtered.forEach(function (item, i) {
                    var summaryParts = [];
                    if (item.meta) { summaryParts.push(item.meta); }
                    if (item.lastVisitedLabel) { summaryParts.push(item.lastVisitedLabel); }
                    if (item.visitCount != null && item.visitCount > 0) {
                        summaryParts.push(item.visitCount + (item.visitCount === 1 ? ' visit' : ' visits'));
                    }
                    var result = {
                        kind: 'recent',
                        item: {
                            title: item.label,
                            route: item.url,
                            summary: summaryParts.join(' · '),
                            type: item.entityType,
                            entityId: item.entityId,
                            meta: item.meta,
                            lastVisitedLabel: item.lastVisitedLabel,
                            visitCount: item.visitCount
                        }
                    };
                    currentResults.push(result);
                    var li = createRecentRow(item, i);
                    bindRow(li, result, i);
                    resultsList.appendChild(li);
                });
                activeIndex = 0;
                updateActiveHighlight();
            }
            if (heuresisRecentCount) {
                heuresisRecentCount.textContent = recentTabItems.length === 0
                    ? ''
                    : (query ? filtered.length + ' of ' + recentTabItems.length : String(recentTabItems.length) + (recentTabItems.length === 1 ? ' item' : ' items'));
            }
        }
        if (recentTabStatus !== 'ok' && heuresisRecentCount) {
            heuresisRecentCount.textContent = '';
        }
        syncRecentBar();
        syncActiveDescendant();
        if (statusEl) {
            statusEl.textContent = '';
        }
    }

    // A click is press + release on the same node. A lookup that lands in between would rebuild the list, the pressed node
    // would be replaced, and the browser would drop the click (oconeco-ui#439). So the list is held from pointerdown until the
    // click that belongs to the press has been handled. Mouse and touch differ: a touch tap may deliver its click in a later
    // task than pointerup, so pointerup alone must not end the hold. It starts a short fallback wait instead. When the click
    // arrives, the hold ends at its capture phase, so a rebuild the row's own handler asks for runs normally inside that
    // handler; a rebuild still waiting from the press is flushed one task later, after every handler has run (a synchronous
    // redraw from the capture listener would replace the row before its handler). A release that never produces a click (drag
    // off the row, long press, scroll) ends the hold when the wait runs out. pointercancel ends it at once: no click follows.
    var LIST_CLICK_WAIT_MS = 400;
    var listPressed = false; // a pointer is down in the list
    var listHoldTimer = null; // fallback wait after pointerup (or the zero-delay step after a click)
    var listFlushTimer = null; // the one-task step after a click
    var renderDeferred = false;

    function listHeld() {
        return listPressed || listHoldTimer !== null;
    }

    function clearListHoldTimer() {
        if (listHoldTimer !== null) {
            clearTimeout(listHoldTimer);
            listHoldTimer = null;
        }
    }

    // Ends the hold and runs the rebuild that was waiting, if any. Every path out of the hold goes through here.
    function clearListFlushTimer() {
        if (listFlushTimer !== null) {
            clearTimeout(listFlushTimer);
            listFlushTimer = null;
        }
    }

    function releaseListHold() {
        listPressed = false;
        clearListHoldTimer();
        clearListFlushTimer();
        if (renderDeferred) {
            renderDeferred = false;
            renderResults();
        }
    }

    // Drops the hold without rebuilding (the palette closed or opened: its own render follows).
    function resetListHold() {
        listPressed = false;
        clearListHoldTimer();
        clearListFlushTimer();
        renderDeferred = false;
    }

    function startListPress() {
        clearListHoldTimer(); // a press during the fallback wait takes over the hold: the old timer must not end it
        clearListFlushTimer(); // ... and so must a pending flush from the click before it
        listPressed = true;
    }

    function endListPress(event) {
        if (!listPressed) {
            return;
        }
        if (event && event.type === 'pointercancel') {
            releaseListHold();
            return;
        }
        listPressed = false;
        clearListHoldTimer();
        listHoldTimer = setTimeout(releaseListHold, LIST_CLICK_WAIT_MS); // no click came: do not hold the list forever
    }

    function watchListPress() {
        resultsList.addEventListener('pointerdown', function (event) {
            if (event.isPrimary !== false) {
                startListPress();
            }
        }, true);
        document.addEventListener('pointerup', endListPress, true);
        document.addEventListener('pointercancel', endListPress, true);
        // The click that follows the release. Capture phase, so the hold is over before the row's own handler runs; it does not
        // redraw itself. What is still waiting is flushed in a later task (unless a new press has started by then).
        document.addEventListener('click', function () {
            if (listHoldTimer !== null && !listPressed) {
                clearListHoldTimer();
                clearListFlushTimer();
                listFlushTimer = setTimeout(function () {
                    listFlushTimer = null;
                    if (!listHeld() && renderDeferred) {
                        releaseListHold();
                    }
                }, 0);
            }
        }, true);
        document.addEventListener('pointermove', function (event) { // a release the page never heard of: do not hold the list forever
            if (listPressed && event.buttons === 0) {
                endListPress(event);
            }
        }, true);
    }

    function renderResults() {
        if (listHeld()) {
            renderDeferred = true;
            return;
        }
        renderDeferred = false; // this rebuild covers whatever was waiting
        resultsList.innerHTML = '';
        beginFailureLive();
        syncSearchIn();

        if (currentMode === 'search') {
            renderSearch();
            return;
        }

        if (currentMode === 'glossary') {
            renderGlossary();
            return;
        }

        if (currentMode === 'recent') {
            renderRecent();
            return;
        }

        if (currentMode !== 'command') {
            renderAsk();
            return;
        }

        if (payloadFailure !== null) {
            appendPayloadFailure(); // says why the list is empty, with Try again (issue #416)
        } else if (signedOut) {
            appendSignedOutNotice(); // before any row, so an expired session never reads as "No matches."
        }

        var trimmedQuery = input.value.trim();
        var hasQuery = trimmedQuery !== '';
        var onAll = isHeuresisAllTab();
        var searchesRecords = shorthandActive || (entityJumpEnabled && hasQuery && trimmedQuery.length >= ENTITY_MIN_CHARS);
        var searchesAllDocs = onAll && features.search && trimmedQuery.length >= ENTITY_MIN_CHARS;
        var searchesAllGlossary = onAll && features.glossary && trimmedQuery.length >= ENTITY_MIN_CHARS && trimmedQuery.length <= GLOSSARY_MAX_CHARS;
        // "Nothing to show yet" (blank query, no recent picks) is not "No matches" (issue #876
        // self-review); and while a records/documents/glossary request is still pending the verdict isn't in,
        // so the empty message waits for it rather than flashing "No matches." and then filling in.
        var settled = (!searchesRecords || (recordsStatus !== 'pending' && recordsStatus !== 'idle'))
            && (!searchesAllDocs || (allDocsStatus !== 'pending' && allDocsStatus !== 'idle'))
            && (!searchesAllGlossary || (allGlossaryStatus !== 'pending' && allGlossaryStatus !== 'idle'));
        var lookupFailed = searchesRecords && recordsStatus === 'unavailable'; // the failure line says so: "No matches." would read as the answer
        emptyState.classList.toggle('hidden', currentResults.length > 0 || !hasQuery || !settled || signedOut || payloadFailure !== null
            || lookupFailed || (hasQuery && searchInNothing(searchInList)));
        emptyState.textContent = recordsStatus === 'ok' || recordsStatus === 'partial'
            ? 'No matching screens or records.'
            : 'No matches.';

        // Shorthand mode (issue #1367) renders two labelled groups, jump then screens -- the order
        // falls straight out of [rebuildResults]'s ordering, so this loop never has to special-case
        // it. Either group is created lazily, on its first row, same as ordinary mode's "Records"
        // group below: an empty side stays absent rather than showing a bare, rowless header.
        var jumpGroup = null;
        var screensGroup = null;
        var recordsGroup = null;
        var actionsGroup = null;
        var plannedGroups = {};
        var shortcutRuleDrawn = false;
        // The failed or partial lookup sits at the top, before any row, in the shared error style (oconeco-ui#412).
        appendRecordsFailure(searchesRecords);
        appendNothingSelected(hasQuery);
        // Where a planned row goes: its group's list in the grouped layout (or All's Documents/Glossary bands),
        // else straight into the results (null = legacy list).
        function plannedBox(index) {
            var section = currentSections ? currentSections[index] : null;
            if (!section) {
                return null;
            }
            if (section === 'DOCUMENTS') {
                if (!plannedGroups.DOCUMENTS) {
                    plannedGroups.DOCUMENTS = appendGroup('Documents', undefined, {
                        label: 'More documents',
                        href: '#heuresis-tab-content',
                        dataAttr: 'data-more-documents',
                        onClick: function () {
                            chooseHeuresisTab('content');
                            if (input) {
                                input.focus();
                            }
                        }
                    });
                    decorateKindHeader(plannedGroups.DOCUMENTS, 'document');
                }
                return plannedGroups.DOCUMENTS;
            }
            if (section === 'GLOSSARY') {
                if (!plannedGroups.GLOSSARY) {
                    plannedGroups.GLOSSARY = appendGroup('Glossary');
                    decorateKindHeader(plannedGroups.GLOSSARY, 'concept');
                }
                return plannedGroups.GLOSSARY;
            }
            if (currentLayout() !== 'grouped' || (section !== 'PLACE' && section !== 'CONTENT')) {
                return resultsList;
            }
            if (!plannedGroups[section]) {
                plannedGroups[section] = appendGroup(section === 'PLACE' ? 'Places' : 'Content');
                var header = plannedGroups[section].parentNode.previousSibling;
                header.dataset.family = section === 'PLACE' ? 'place' : 'content';
                header.firstChild.style.color = section === 'PLACE' ? 'var(--kind-forum)' : 'var(--kind-question)'; // the family's lead kind colour
            }
            return plannedGroups[section];
        }
        currentResults.forEach(function (result, index) {
            var box = plannedBox(index);
            if (result.kind === 'more') {
                var moreLi = createMoreRow(result, index);
                bindRow(moreLi, result, index);
                box.appendChild(moreLi);
                return;
            }
            if (result.kind === 'search' || result.kind === 'glossary') {
                var docLi = createSearchRow(result, index);
                decorateKindRow(docLi, result.item, false);
                bindRow(docLi, result, index);
                (box || resultsList).appendChild(docLi);
                return;
            }
            if (result.kind === 'tab') {
                if (!shortcutRuleDrawn && index > 0) {
                    var rule = document.createElement('li');
                    rule.setAttribute('role', 'presentation');
                    rule.className = 'border-t border-line-strong';
                    resultsList.appendChild(rule);
                    shortcutRuleDrawn = true;
                }
                var tabLi = createSearchRow(result, index);
                tabLi.dataset.allTabShortcut = result.item.tab;
                bindRow(tabLi, result, index);
                resultsList.appendChild(tabLi);
                return;
            }
            if (result.kind === 'action') {
                var actionLi = createActionRow(result.item, index);
                bindRow(actionLi, result, index);
                if (box) {
                    box.appendChild(actionLi);
                    return;
                }
                actionsGroup = actionsGroup || appendGroup('Actions');
                actionsGroup.appendChild(actionLi);
                return;
            }
            if (result.kind === 'web') {
                var webLi = createScreenRow(result.item, index);
                webLi.dataset.webHandoff = '';
                bindRow(webLi, result, index);
                resultsList.appendChild(webLi);
                return;
            }
            if (result.kind === 'screen') {
                var screenLi = createScreenRow(result.item, index);
                var screenItem = (result.item.type || result.item.kind)
                    && window.OconecoTypeChip
                    && window.OconecoTypeChip.keyOf(result.item, kindAliases())
                    ? result.item
                    : { kind: 'screen' };
                decorateKindRow(screenLi, screenItem, false);
                bindRow(screenLi, result, index);
                if (shorthandActive) {
                    screensGroup = screensGroup || appendGroup('Screens');
                    screensGroup.appendChild(screenLi);
                } else {
                    (box || resultsList).appendChild(screenLi);
                }
                return;
            }
            var recordLi = createRecordRow(result.item, index);
            decorateKindRow(recordLi, result.item, !result.item.context); // the badge shows context when set, so only then is the type word absent from the text
            bindRow(recordLi, result, index);
            if (box) {
                box.appendChild(recordLi);
                return;
            }
            if (shorthandActive) {
                jumpGroup = jumpGroup || appendGroup('Jump');
                jumpGroup.appendChild(recordLi);
                return;
            }
            recordsGroup = recordsGroup || appendGroup('Records');
            recordsGroup.appendChild(recordLi);
        });


        if (statusEl) {
            statusEl.textContent = recordResults.length > 0
                ? recordResults.length + (recordResults.length === 1 ? ' record' : ' records')
                : '';
        }
        applyCollapsedGroups();
        syncActiveDescendant();
        observeMoreRows();
    }

    /**
     * Toggles the active-row highlight class on the existing `<li>` elements in place (self-review,
     * issue #876), rather than calling [renderResults] (which wipes and rebuilds every row). A mouse
     * hover firing a full rebuild would replace the very row the pointer is over with a new element,
     * which a real browser can drop the pending click on (this test suite's HtmlUnit-based coverage
     * never caught it, since it only drives selection via the keyboard).
     */
    function updateActiveHighlight() {
        var items = resultsList.querySelectorAll('[role="option"]');
        for (var i = 0; i < items.length; i++) {
            var isActive = !currentActiveHeader() && Number(items[i].dataset.index) === activeIndex;
            items[i].className = ROW_CLASS + (isActive ? ROW_ACTIVE_CLASS : ROW_IDLE_CLASS);
        }
        // Enter retries only while nothing is selected, so the failure row's hint follows the selection (issue #416).
        var enterHint = document.getElementById('command-palette-load-enter-hint');
        if (enterHint) {
            enterHint.hidden = activeIndex >= 0;
        }
        syncHeuresisFoot();
    }

    /**
     * Server routes are same-origin paths; refuse anything else rather than navigate off-site. Control
     * characters are rejected outright because browsers strip tabs/newlines from URLs, which would turn
     * "/<tab>/host" into the protocol-relative "//host".
     */
    function isSafeRoute(route) {
        return typeof route === 'string' && /^\/(?![\/\\])[^\u0000-\u001f\u007f]*$/.test(route);
    }

    // A page action's route plus ?ocHighlight=<element id> (before any #fragment), which highlight.js
    // on the landing page reads. No id: the route unchanged (the page opens, nothing is pointed at).
    function withHighlight(route, id) {
        if (!id) {
            return route;
        }
        var hashAt = route.indexOf('#');
        var base = hashAt === -1 ? route : route.slice(0, hashAt);
        var fragment = hashAt === -1 ? '' : route.slice(hashAt);
        return base + (base.indexOf('?') === -1 ? '?' : '&') + 'ocHighlight=' + encodeURIComponent(id) + fragment;
    }

    // BEGIN via (extracted and run by tests/js/palette-score.test.js; keep it free of DOM and page globals)
    // Appends the ?via= tracking parameter to a route. A route may end in a #fragment (a page
    // action opens its page with a button focused: "/admin/batch#run-parity-check"); the query
    // string has to go BEFORE the fragment, or it becomes part of the fragment and the server
    // never sees it.
    function withVia(route, via) {
        var hashAt = route.indexOf('#');
        var base = hashAt === -1 ? route : route.slice(0, hashAt);
        var fragment = hashAt === -1 ? '' : route.slice(hashAt);
        var separator = base.indexOf('?') === -1 ? '?' : '&';
        return base + separator + 'via=' + via + fragment;
    }
    // END via

    function navigateTo(result, inNewTab) {
        if (!result) {
            return;
        }
        if (result.kind === 'more') {
            loadMore(result.item.bucket); // Enter and a click on a Load more row fetch rows, never navigate
            return;
        }
        if (result.kind === 'tab') {
            chooseHeuresisTab(result.item.tab);
            if (input) {
                input.focus();
            }
            return;
        }
        if (result.kind === 'ask') {
            openAskPanel(result.item.query, result.item.noTools);
            return;
        }
        if (result.kind === 'define') {
            runGlossary(result.item.query);
            return;
        }
        reportPick(result);
        var route = result.item.route;
        if (result.kind === 'search' && typeof route === 'string' && /^https?:\/\//i.test(route)) {
            // An external engine's link (the "Web & other" group): never in this tab, never with an opener.
            window.open(route, '_blank', 'noopener');
            return;
        }
        if (!isSafeRoute(route)) {
            return;
        }
        // Search rows and the Discover row carry no ?via= marker: PageVisitSource has no value for them
        // (the Referer heuristic files them as LINK), and 'PALETTE' would count them as picked screens.
        if (result.kind === 'action') {
            route = withHighlight(route, result.item.highlight);
            if (result.item.highlight && window.ocHighlight) {
                window.ocHighlight.rememberHint(result.item.highlight, result.item.requires);
            }
        }
        var url = result.kind === 'search' || result.kind === 'discover' || result.kind === 'glossary' || result.kind === 'web' || result.kind === 'recent'
            ? route
            : withVia(route, result.kind === 'record' ? 'PALETTE_ENTITY' : 'PALETTE');
        if (inNewTab) {
            window.open(url, '_blank', 'noopener');
        } else {
            window.location.href = url;
        }
    }

    // --- Search mode request and rendering (issue #2150) ---

    function csrfHeaders() {
        var token = document.querySelector('meta[name="_csrf"]');
        var header = document.querySelector('meta[name="_csrf_header"]');
        var h = {};
        if (token && header) {
            h[header.content] = token.content;
        }
        return h;
    }

    function cancelSearch() {
        if (searchTimer !== null) {
            clearTimeout(searchTimer);
            searchTimer = null;
        }
        if (searchAbort !== null) {
            searchAbort.abort(); // the previous keystroke's request is dead weight: stop it, not just ignore it
            searchAbort = null;
        }
        searchSeq++; // any response still in flight is now stale
        semanticInFlight = false; // commitSemantic sets it again right after its own cancelSearch()
    }

    function scheduleSearch() {
        cancelSearch();
        var query = input.value.trim();
        if (contentRecordsApply()) {
            scheduleRecords(query); // the Content tab's records: their own request, never blocks the search
        } else if (recordsStatus !== 'idle' || recordResults.length > 0) {
            cancelRecordRequest();
            resetPaging();
            recordsStatus = 'idle';
            recordResults = [];
        }
        semanticDone = ''; // this keyword search replaces any semantic answer on screen
        if (query !== searchCommitted) {
            searchCommitted = '';
        }
        if (query.length < SEARCH_MIN_CHARS) {
            searchGroups = [];
            visibleSearchGroups = [];
            searchResultTotal = 0;
            searchStatus = 'idle';
            searchDiscoverUrl = null;
            searchFragmentId = null;
            searchNote = null;
            searchWebNotice = null;
            if (currentMode === 'search') {
                currentResults = [];
                activeIndex = -1;
                renderResults();
            }
            return;
        }
        var mine = searchSeq;
        searchStatus = 'pending';
        if (currentMode === 'search') {
            currentResults = [];
            activeIndex = -1;
            renderResults();
        }
        searchTimer = setTimeout(function () {
            searchTimer = null;
            runSearch(query, mine);
        }, SEARCH_DEBOUNCE_MS);
    }

    // Semantic search costs an embedding call per request, so it is sent only on Enter (or when the box is
    // ticked on a search already committed with Enter); as-you-type calls always omit it.
    var semanticOn = false; // the "Meaning, not just words" checkbox (Content tab only)
    var semanticDone = ''; // the query whose semantic answer is on screen
    var semanticInFlight = false; // a meaning-based request is running: Enter must not start (and pay for) a second one
    var searchCommitted = ''; // the query Enter was last pressed on in Search mode

    function semanticApplies(query) {
        return heuresisOn && heuresisCurrentTab() === 'content' && query.length >= SEARCH_MIN_CHARS;
    }

    function commitSemantic(query) {
        cancelSearch();
        semanticDone = '';
        searchStatus = 'pending'; // no keyword rows to open while the meaning-based answer is on its way
        semanticInFlight = true;
        if (currentMode === 'search') {
            currentResults = [];
            activeIndex = -1;
            renderResults();
        }
        runSearch(query, searchSeq, true);
    }

    function runSearch(query, mine, semantic) {
        var body = buildSearchBody(searchScope(document.body ? document.body.dataset : null), query, webOnly, !!semantic);
        var headers = Object.assign({ 'Content-Type': 'application/json' }, csrfHeaders());
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        searchAbort = controller;
        var init = { method: 'POST', headers: headers, credentials: 'same-origin', body: JSON.stringify(body) };
        if (controller) {
            init.signal = controller.signal;
        }
        fetch(SEARCH_ENDPOINT, init)
            .then(function (response) {
                if (!response.ok) {
                    throw requestError('omnibar search ', SEARCH_ENDPOINT, response.status);
                }
                return response.json();
            })
            .then(function (answer) {
                if (mine !== searchSeq || !isOpen) {
                    return; // a newer keystroke, a mode change or a close got there first
                }
                if (semantic) {
                    semanticInFlight = false;
                }
                applySearchAnswer(answer);
                if (semantic) {
                    semanticDone = query; // only a landed answer counts: a failed one lets the next Enter retry
                }
            })
            .catch(function (e) {
                if (!(e && e.name === 'AbortError')) {
                    noteFailure(SEARCH_ENDPOINT, failureStatus(e)); // counted even when a newer keystroke superseded it
                }
                if (mine !== searchSeq || !isOpen) {
                    return;
                }
                console.warn('omnibar search failed', e);
                if (semantic) {
                    semanticInFlight = false;
                }
                searchStatus = 'error';
                if (currentMode === 'search' || signedOut) {
                    renderResults();
                }
            });
    }

    /** Content tab (frozen Search, not Web): the content-kind records ride under the search groups, from the entities endpoint. */
    function contentRecordsApply() {
        return heuresisOn && frozen && currentMode === 'search' && !webOnly && entityJumpEnabled;
    }

    function resultRecordIdentity(result, aliases) {
        if (!result || !result.item) {
            return null;
        }
        if (result.kind === 'search') {
            return recordIdentity(result.item, result.item.group, aliases);
        }
        if (result.kind === 'record') {
            return recordIdentity(result.item, null, aliases);
        }
        return null;
    }

    /**
     * Search mode's selectable list: [exact record matches], the server's search rows, [content records and their
     * Load more row], then "Open in Discover". Records wait for the search answer (nothing is selectable that is not drawn).
     * Duplicate records across both endpoints follow top-to-bottom precedence (issue #260): exact pinned records win
     * over search-group rows, which win over the trailing entity-records tail.
     */
    function rebuildSearchResults() {
        var aliases = kindAliases();
        var previousRow = !autoActive && activeIndex >= 0 && activeIndex < currentResults.length ? currentResults[activeIndex] : null;
        var previousKey = previousRow ? rowKey(previousRow) : null;
        var previousId = previousRow ? resultRecordIdentity(previousRow, aliases) : null;
        searchPinnedCount = 0;
        visibleSearchGroups = [];
        searchResultTotal = 0;
        lastPlan = [];
        if (searchStatus !== 'ok') {
            currentResults = [];
            activeIndex = -1;
            return;
        }
        var budget = currentLayout() === 'flat' ? layoutShown.flat : layoutShown.CONTENT;
        var plan = dedupeContentSearch(searchGroups, recordResults, contentRecordsApply(), budget, recordMore.CONTENT, aliases);
        visibleSearchGroups = plan.groups;
        searchResultTotal = plan.total;
        if (plan.section) {
            lastPlan = [plan.section];
        }
        searchPinnedCount = plan.pinned.length;
        currentResults = plan.pinned.concat(flattenSearchGroups(visibleSearchGroups, searchDiscoverUrl).filter(function (r) { return r.kind !== 'discover'; }), plan.tail);
        if (searchDiscoverUrl) {
            currentResults.push({ kind: 'discover', item: { title: 'Open in Discover →', route: searchDiscoverUrl } });
        }
        var next = -1;
        if (previousKey !== null) {
            for (var i = 0; i < currentResults.length; i++) {
                if (rowKey(currentResults[i]) === previousKey) {
                    next = i;
                    break;
                }
            }
            if (next === -1 && previousId) {
                for (var j = 0; j < currentResults.length; j++) {
                    var candidateId = resultRecordIdentity(currentResults[j], aliases);
                    if (candidateId && candidateId.key === previousId.key) {
                        next = j;
                        break;
                    }
                }
            }
            if (next === -1 && previousKey.indexOf('more:') === 0) {
                next = Math.max(0, currentResults.length - (searchDiscoverUrl ? 2 : 1)); // the Load more row is used up: stay near the end
            }
        }
        if (next === -1 && currentResults.length > 0) {
            next = 0;
            autoActive = true;
        }
        activeIndex = next;
    }

    function applySearchAnswer(answer) {
        var verdict = answer.verdict === 'search' ? 'search' : 'command';
        if (!frozen) {
            autoVerdict = verdict;
            if (verdict === 'command') {
                return; // stay in Command: nothing here to search, the command list already shows
            }
            // The router says Search: flip the chip. Command-mode state is dropped so no leftover
            // Command row can be acted on while the search list is what is on screen.
            cancelRecordRequest();
            currentMode = 'search';
            screenResults = [];
            recordResults = [];
            recordsStatus = 'idle';
            updateModeChip();
        }
        searchGroups = answer.groups || [];
        searchDiscoverUrl = answer.discoverUrl || null;
        searchFragmentId = typeof answer.fragmentId === 'number' ? answer.fragmentId : null;
        searchNote = answer.errors && answer.errors.length > 0 ? answer.errors.join('; ') : null;
        searchWebNotice = normalizeWebNotice(answer.webNotice);
        searchStatus = 'ok';
        autoActive = true;
        rebuildSearchResults();
        renderResults();
    }

    // Tells the server which suggestion ended the typing burst. Best-effort telemetry: keepalive so it survives
    // the navigation that follows, no retry, never blocks or surfaces an error. The server accepts one pick per
    // fragment (a second is a 404), so the id is spent here.
    function reportPick(result) {
        var activeFragmentId = currentMode === 'search' ? searchFragmentId : allDocFragmentId;
        var report = pickReport(result, activeFragmentId);
        if (!report) {
            return;
        }
        if (currentMode === 'search') {
            searchFragmentId = null;
        } else {
            allDocFragmentId = null;
        }
        var headers = Object.assign({ 'Content-Type': 'application/json' }, csrfHeaders());
        try {
            fetch(SEARCH_ENDPOINT + report.path, { method: 'POST', headers: headers, credentials: 'same-origin', body: JSON.stringify(report.body), keepalive: true })
                .catch(function () { /* best-effort */ });
        } catch (e) { /* best-effort */ }
    }

    function logModeOverride(modeUsed) {
        var body = new URLSearchParams();
        body.set('autoVerdict', autoVerdict);
        body.set('modeUsed', modeUsed);
        body.set('q', input.value.trim());
        autoVerdict = null; // once per query: cycling on through the modes is not three overrides
        var headers = Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, csrfHeaders());
        fetch(SEARCH_OVERRIDE_ENDPOINT, { method: 'POST', headers: headers, credentials: 'same-origin', body: body.toString(), keepalive: true })
            .catch(function () { /* best-effort, never blocks the user */ });
    }

    function createSearchRow(result, index) {
        var li = document.createElement('li');
        li.id = 'command-palette-row-' + index;
        li.setAttribute('role', 'option');
        li.dataset.index = String(index);
        var left = document.createElement('div');
        left.className = 'min-w-0 flex flex-col';
        var title = document.createElement('div');
        title.className = result.kind === 'discover' || result.kind === 'ask' || result.kind === 'define' || result.kind === 'tab' ? 'text-accent font-medium truncate ' + PAL_LABEL_CLASS : 'text-ink font-medium truncate ' + PAL_LABEL_CLASS;
        if (result.kind === 'tab') {
            title.textContent = result.item.title;
        } else {
            appendHighlighted(title, result.item.title, currentQueryText(), TITLE_WINDOW);
        }
        if (result.item.code) {
            var codeLine = document.createElement('div');
            codeLine.className = 'min-w-0 flex items-center gap-2';
            var codeChip = document.createElement('span');
            codeChip.className = 'font-mono text-[11px] px-1 rounded-sm bg-surface-2 text-ink flex-shrink-0';
            codeChip.dataset.codeChip = 'true';
            appendHighlighted(codeChip, result.item.code, currentQueryText());
            title.classList.add('min-w-0');
            codeLine.appendChild(codeChip);
            codeLine.appendChild(title);
            left.appendChild(codeLine);
        } else {
            left.appendChild(title);
        }
        if (result.item.domain) {
            var site = document.createElement('div');
            site.className = 'text-xs text-accent truncate';
            site.textContent = result.item.domain;
            left.appendChild(site);
        }
        if (result.item.snippet) {
            var snippet = document.createElement('div');
            snippet.className = 'text-xs text-ink-muted truncate';
            appendHighlighted(snippet, result.item.snippet, currentQueryText(), 160);
            left.appendChild(snippet);
        }
        li.appendChild(left);
        return li;
    }

    function appendSearchMessage(text) {
        var li = document.createElement('li');
        li.setAttribute('role', 'presentation');
        li.className = 'px-4 py-3 text-xs text-ink-muted';
        li.textContent = text;
        resultsList.appendChild(li);
    }

    // The "Web" group's explanatory row (issue #2303): shown only on a forced web run that found no web
    // rows, so it sits under its own Web header. Not selectable; its link goes to the template settings.
    function appendWebNotice(notice) {
        var wrapper = appendGroup('Web');
        var li = document.createElement('li');
        li.setAttribute('role', 'presentation');
        li.className = 'px-4 py-3 text-xs text-ink-muted';
        li.appendChild(document.createTextNode(notice.message));
        if (notice.settingsUrl) {
            li.appendChild(document.createTextNode(' '));
            var link = document.createElement('a');
            link.href = notice.settingsUrl;
            link.className = 'text-accent hover:underline';
            link.textContent = 'Open search templates →';
            li.appendChild(link);
        }
        wrapper.appendChild(li);
    }

    /** Draws currentResults[index] (a record row or a Load more row) into [box]. */
    function appendRecordRowAt(box, index) {
        var result = currentResults[index];
        var li;
        if (result.kind === 'more') {
            li = createMoreRow(result, index);
        } else {
            li = createRecordRow(result.item, index);
            decorateKindRow(li, result.item, !result.item.context);
        }
        bindRow(li, result, index);
        box.appendChild(li);
    }

    function renderSearch() {
        resultsList.innerHTML = '';
        beginFailureLive();
        var hasQuery = input.value.trim().length >= SEARCH_MIN_CHARS;
        emptyState.classList.add('hidden');
        if (signedOut) {
            appendSignedOutNotice();
        }
        // The Content tab's record lookup failed or came back partial: say so first, so "No results" never reads as the answer (oconeco-ui#434).
        var lookupFailed = hasQuery && contentRecordsApply() && !signedOut && input.value.trim().length >= ENTITY_MIN_CHARS
            && (recordsStatus === 'unavailable' || recordsStatus === 'partial');
        var retrying = hasQuery && retryRecordsPending();
        if (lookupFailed) {
            appendRecordsFailure(true);
        } else if (retrying) {
            var wait = document.createElement('li');
            wait.id = 'command-palette-records-retrying';
            wait.className = 'px-4 py-2 text-sm text-ink-muted';
            wait.textContent = 'Searching…';
            wait.addEventListener('mousedown', function (e) { e.preventDefault(); }); // a repeat click lands here: keep focus in the search box
            resultsList.appendChild(wait);
        }
        if (!hasQuery) {
            appendSearchMessage('Type to search. Content, concepts, forums and terms appear here, grouped.');
        } else if (searchStatus === 'pending' || searchStatus === 'idle') {
            appendSearchMessage('Searching…');
        } else if (searchStatus === 'error') {
            if (!signedOut) {
                appendSearchMessage('Search is unavailable right now.');
            }
        } else {
            var flatIndex = 0;
            for (; flatIndex < searchPinnedCount; flatIndex++) { // exact short-name / id matches sit above every group
                appendRecordRowAt(resultsList, flatIndex);
            }
            visibleSearchGroups.forEach(function (group) {
                var wrapper = appendGroup(groupLabel(group), group.label);
                decorateKindHeader(wrapper, group.key);
                group.items.forEach(function () {
                    var result = currentResults[flatIndex];
                    var li = createSearchRow(result, flatIndex);
                    decorateKindRow(li, result.item, false);
                    bindRow(li, result, flatIndex);
                    wrapper.appendChild(li);
                    flatIndex++;
                });
            });
            var contentBox = null;
            while (flatIndex < currentResults.length && currentResults[flatIndex].kind !== 'discover') {
                if (!contentBox) {
                    contentBox = currentLayout() === 'grouped' ? appendGroup('Content') : resultsList;
                    if (contentBox !== resultsList) {
                        var contentHeader = contentBox.parentNode.previousSibling;
                        contentHeader.dataset.family = 'content';
                        contentHeader.firstChild.style.color = 'var(--kind-question)';
                    }
                }
                appendRecordRowAt(contentBox, flatIndex);
                flatIndex++;
            }
            if (searchWebNotice) {
                appendWebNotice(searchWebNotice);
            }
            if (visibleSearchGroups.length === 0 && !searchWebNotice && !lookupFailed && !retrying && !currentResults.some(function (r) { return r.kind === 'record'; })) {
                appendSearchMessage(searchNote ? 'No results. ' + searchNote : 'No results for this query.');
            } else if (searchNote) {
                appendSearchMessage(searchNote);
            }
            var discover = currentResults[flatIndex];
            if (discover && discover.kind === 'discover') {
                var discoverLi = createSearchRow(discover, flatIndex);
                bindRow(discoverLi, discover, flatIndex);
                var rule = document.createElement('li');
                rule.setAttribute('role', 'presentation');
                rule.className = 'border-t border-line-strong';
                resultsList.appendChild(rule);
                resultsList.appendChild(discoverLi);
            }
        }
        if (statusEl) {
            var countText = searchResultTotal + (searchResultTotal === 1 ? ' result' : ' results');
            if (searchStatus !== 'ok' || ((lookupFailed || retrying) && searchResultTotal === 0)) {
                statusEl.textContent = ''; // a failed lookup with nothing found is not "0 results"; the failure line (role status) already speaks (oconeco-ui#434)
            } else {
                statusEl.textContent = lookupFailed ? countText + ' shown, some missing' : countText; // never a complete-sounding count over a failed or partial lookup
            }
        }
        applyCollapsedGroups();
        syncActiveDescendant();
        observeMoreRows();
    }

    // --- Records (entity jump) request: debounced, one in flight, last keystroke wins ---

    var debounceTimer = null;
    var inFlight = null; // AbortController, where the browser has one
    var requestSeq = 0; // guards against a response for an older query landing after a newer one

    function cancelRecordRequest() {
        if (debounceTimer !== null) {
            clearTimeout(debounceTimer);
            debounceTimer = null;
        }
        if (inFlight) {
            inFlight.abort();
            inFlight = null;
        }
        requestSeq++;
        retryRecordsWaiting = false; // an edit, a close or a new lookup ends the wait for the Try again answer; retryRecords() sets it again after this (oconeco-ui#439)
    }

    function applyRecords(status, rows) {
        retryRecordsWaiting = false;
        recordsStatus = status;
        recordResults = rows;
        if (currentMode === 'search') {
            rebuildSearchResults(); // the Content tab: records land under the search groups
        } else {
            rebuildResults();
        }
        renderResults();
    }

    // BEGIN entity-url
    function entityUrl(query, forumId, page) {
        var url = ENTITY_ENDPOINT + '?q=' + encodeURIComponent(query) + (forumId ? '&forumId=' + forumId : '');
        if (page && page.limit) { url += '&limit=' + page.limit; } // paging (issue #232): an older server ignores all three
        if (page && page.offset !== undefined) { url += '&offset=' + page.offset; } // offset=0 counts: any offset puts the server in paged mode (it sends hasMore)
        if (page && page.group) { url += '&group=' + encodeURIComponent(page.group); }
        return url;
    }
    // END entity-url

    // BEGIN search-in (pure: tests/js/search-in.test.js runs this block alone; keep it free of DOM and page globals)
    // The "Search in" row (oconeco-ui#172): GET/PUT /api/v1/me/palette-types speak {types:[{key,label,defaultOn,on}]}
    // out and {types:{key:boolean}} in. The PUT replaces every earlier choice, so it always carries every kind.
    var SEARCH_IN_ENDPOINT = '/api/v1/me/palette-types';
    // `?pages=true` asks the server to list the Pages kind (corpusminder-spring PR #5599, for issue #5584). Without it the list is unchanged, and a
    // PUT without it replaces a saved Pages choice, so every call carries it (oconeco-ui#412).
    var SEARCH_IN_URL = SEARCH_IN_ENDPOINT + '?pages=true';
    var WEB_KIND = 'Web'; // the one toggle with no server results: it only shows the hand-off row
    var PAGES_KIND = 'Pages'; // screens and actions, matched in the browser; the server only stores the choice

    /** The options the API sent, minus anything malformed. Pages, when sent, comes first. */
    function searchInOptions(body) {
        var list = ((body && body.types) || []).filter(function (o) { return o && typeof o.key === 'string' && o.key; })
            .map(function (o) { return { key: o.key, label: String(o.label || o.key), defaultOn: !!o.defaultOn, on: !!o.on }; });
        return list.filter(function (o) { return o.key === PAGES_KIND; }).concat(list.filter(function (o) { return o.key !== PAGES_KIND; }));
    }

    /** The PUT body for [options]: every kind's current state. */
    function searchInBody(options) {
        var types = {};
        options.forEach(function (o) { types[o.key] = !!o.on; });
        return { types: types };
    }

    /** [options] with [key] flipped (a new list; unknown key = unchanged). */
    function searchInFlip(options, key) {
        return options.map(function (o) {
            return o.key === key ? { key: o.key, label: o.label, defaultOn: o.defaultOn, on: !o.on } : o;
        });
    }

    /** [options] after a bulk action: all | none | invert. Web is a hand-off, not a filter, so All and Invert leave it alone. */
    function searchInBulk(options, action) {
        return options.map(function (o) {
            var on = o.on;
            if (action === 'none') {
                on = false;
            } else if (o.key !== WEB_KIND) {
                on = action === 'all' ? true : !o.on;
            }
            return { key: o.key, label: o.label, defaultOn: o.defaultOn, on: on };
        });
    }

    function searchInWebOn(options) {
        return !!options && options.some(function (o) { return o.key === WEB_KIND && o.on; });
    }

    /** Screens and actions show unless the app lists a Pages kind and it is off (an app without the row never filters them). */
    function searchInPagesOn(options) {
        return !options || !options.some(function (o) { return o.key === PAGES_KIND && !o.on; });
    }

    /** True when a Search in row exists and every kind in it, Pages and Web included, is off. */
    function searchInNothing(options) {
        return !!options && options.length > 0 && !options.some(function (o) { return o.on; });
    }

    /** "forums", "forums and comments", "forums, comments and tasks": the record kinds a lookup was meant to cover. */
    function searchedKindsText(options) {
        var names = (options || []).filter(function (o) { return o.on && o.key !== PAGES_KIND && o.key !== WEB_KIND; })
            .map(function (o) { return o.label.toLowerCase(); });
        if (names.length === 0) {
            return 'records';
        }
        return names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
    }

    /** Why a record lookup failed, in plain words: 401 = signed out, a timeout or no answer, else the server's own trouble. */
    function lookupFailureReason(status) {
        if (status === 401) {
            return 'you’re signed out.';
        }
        if (status === 0 || status === 408 || status === 502 || status === 503 || status === 504) {
            return 'the search server didn’t answer in time.';
        }
        return 'the search server had a problem.';
    }

    /**
     * The server's `failures` ([{type, reason, fallback}], omitted when nothing failed) as [{label, reason, fallback}].
     * `type` is the palette kind key; its label comes from the Search in options when one matches (case-insensitive), else
     * the type in lower case. `reason` is off | timeout | down; `fallback` means name matching stood in for that kind.
     */
    function partialFailures(body, options) {
        var raw = body && body.failures;
        if (!Array.isArray(raw)) {
            return [];
        }
        var out = [];
        raw.forEach(function (f) {
            var type = f && typeof f.type === 'string' ? f.type : '';
            if (!type) {
                return;
            }
            var opt = (options || []).filter(function (o) { return o.key.toLowerCase() === type.toLowerCase(); })[0];
            out.push({ label: (opt && opt.label ? opt.label : type).toLowerCase(), reason: f.reason, fallback: f.fallback === true });
        });
        return out;
    }

    function joinNames(names) {
        return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
    }

    /** One failure reason in plain words. */
    function failureReasonText(reason) {
        return reason === 'off' ? 'search isn’t turned on for it'
            : reason === 'timeout' ? 'the search server didn’t answer in time'
            : reason === 'down' ? 'the search server is down'
            : 'the search server had a problem';
    }

    /**
     * The line for a failed or partial lookup that names its kinds, or '' when `failures` is empty (the caller then keeps its
     * generic wording). Kinds matched by name only (`fallback`) were not "unsearchable": they get their own sentence.
     */
    function failuresText(failures, partial) {
        var failed = (failures || []).filter(function (f) { return !f.fallback; });
        var nameOnly = (failures || []).filter(function (f) { return f.fallback; }).map(function (f) { return f.label; });
        var parts = [];
        if (failed.length > 0) {
            var groups = [];
            failed.forEach(function (f) {
                var g = groups.filter(function (x) { return x.reason === f.reason; })[0];
                if (!g) {
                    groups.push(g = { reason: f.reason, labels: [] });
                }
                g.labels.push(f.label);
            });
            parts.push(groups.length === 1
                ? 'couldn’t search ' + joinNames(groups[0].labels) + ': ' + failureReasonText(groups[0].reason) + '.'
                : 'couldn’t search ' + groups.map(function (g) { return joinNames(g.labels) + ' (' + failureReasonText(g.reason) + ')'; }).join('; ') + '.');
        }
        // (name-only kinds are reported in their own sentence below)
        var nameSentence = nameOnly.length > 0 ? (joinNames(nameOnly) + ' were matched by name only.').replace(/^./, function (c) { return c.toUpperCase(); }) : '';
        var failedSentence = parts.length > 0 ? parts[0] : '';
        if (failedSentence) {
            failedSentence = partial ? 'Some results are missing: ' + failedSentence : failedSentence.replace(/^./, function (c) { return c.toUpperCase(); });
        }
        return [failedSentence, nameSentence].filter(function (t) { return t; }).join(' ');
    }

    /** Where the Web hand-off row goes: Discover with the typed text. A same-origin page, never a web engine. */
    function webHandoffUrl(query) {
        return '/discover?q=' + encodeURIComponent(query);
    }
    // END search-in

    function fetchRecords(query) {
        var seq = ++requestSeq;
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        inFlight = controller;
        var options = { credentials: 'same-origin' };
        if (controller) {
            options.signal = controller.signal;
        }
        // Issue corpusminder#2702: the forum the user is looking at boosts that forum's records (and its sub-forums') server-side.
        var forumScope = searchScope(document.body ? document.body.dataset : null).forumId;
        recordsQuery = query;
        var pageSize = !heuresisOn ? 0 : currentLayout() === 'grouped' ? GROUPED_REQUEST : FLAT_PAGE;
        var firstPage = pageSize ? { limit: pageSize, offset: 0 } : null;
        var tabOnly = tabGroup();
        if (firstPage && tabOnly) {
            firstPage.group = tabOnly; // each tab asks for its own group only: Places = PLACE, Content = CONTENT
        }
        var url = entityUrl(query, forumScope, firstPage);
        fetch(url, options)
            .then(function (response) {
                if (!response.ok) {
                    throw requestError('Palette entity request failed: ', ENTITY_ENDPOINT, response.status);
                }
                return response.json();
            })
            .then(function (body) {
                if (seq !== requestSeq || !isOpen) {
                    return;
                }
                inFlight = null;
                var status = body && body.status === 'partial' ? 'partial'
                    : body && body.status === 'ok' ? 'ok' : 'unavailable';
                recordsFailureStatus = -1; // an answer that says neither ok nor partial: the server had a problem
                recordsFailures = status === 'ok' ? [] : partialFailures(body, searchInList);
                recordMore = status === 'unavailable' ? { ALL: false, PLACE: false, CONTENT: false } : tabMore(parseHasMore(body));
                applyRecords(status, status === 'unavailable' ? [] : ((body && body.results) || []));
            })
            .catch(function (e) {
                var aborted = e && e.name === 'AbortError';
                if (!aborted) {
                    noteFailure(e && e.endpoint ? e.endpoint : ENTITY_ENDPOINT, failureStatus(e)); // counted even when superseded: the server did fail
                }
                if (seq !== requestSeq || !isOpen || aborted) {
                    return; // superseded or closed: not an error
                }
                inFlight = null;
                recordsFailureStatus = failureStatus(e);
                recordsFailures = [];
                applyRecords('unavailable', []);
            });
    }

    function scheduleRecords(query) {
        cancelRecordRequest();
        resetPaging();
        if (!entityJumpEnabled || query.length < ENTITY_MIN_CHARS) {
            recordsStatus = 'idle';
            recordResults = [];
            return;
        }
        recordsStatus = 'pending';
        recordResults = [];
        debounceTimer = setTimeout(function () {
            debounceTimer = null;
            fetchRecords(query);
        }, ENTITY_DEBOUNCE_MS);
    }

    /**
     * Keyboard jump shorthand (issue #1364): `<f|t|q|a|c> <id-or-text>`, recognised only in Command
     * mode frozen (never the unfrozen auto-mode `/` opens -- the #1338 classifier owns that).
     */
    function parseShorthand(value) {
        if (!frozen) {
            return null;
        }
        var m = SHORTHAND_PATTERN.exec(value);
        if (!m) {
            return null;
        }
        return { docType: SHORTHAND_TYPES[m[1]], query: m[2].trim() };
    }

    function fetchShorthand(docType, query) {
        var seq = ++requestSeq;
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        inFlight = controller;
        var options = { credentials: 'same-origin' };
        if (controller) {
            options.signal = controller.signal;
        }
        var url = SHORTHAND_ENDPOINT + '?type=' + encodeURIComponent(docType) + '&q=' + encodeURIComponent(query);
        fetch(url, options)
            .then(function (response) {
                if (!response.ok) {
                    throw requestError('Palette shorthand request failed: ', SHORTHAND_ENDPOINT, response.status);
                }
                return response.json();
            })
            .then(function (body) {
                if (seq !== requestSeq || !isOpen) {
                    return;
                }
                inFlight = null;
                var status = body && body.status === 'ok' ? 'ok' : 'unavailable';
                recordsFailureStatus = -1;
                recordsFailures = [];
                applyRecords(status, status === 'ok' ? ((body && body.results) || []) : []);
            })
            .catch(function (e) {
                var aborted = e && e.name === 'AbortError';
                if (!aborted) {
                    noteFailure(e && e.endpoint ? e.endpoint : SHORTHAND_ENDPOINT, failureStatus(e)); // counted even when superseded: the server did fail
                }
                if (seq !== requestSeq || !isOpen || aborted) {
                    return; // superseded or closed: not an error
                }
                inFlight = null;
                recordsFailureStatus = failureStatus(e);
                recordsFailures = [];
                applyRecords('unavailable', []);
            });
    }

    /** Only ever called with the flag on (issue #1367): [recomputeCommandResults] gates that. */
    function scheduleShorthand(shorthand) {
        cancelRecordRequest();
        recordsStatus = 'pending';
        recordResults = [];
        debounceTimer = setTimeout(function () {
            debounceTimer = null;
            fetchShorthand(shorthand.docType, shorthand.query);
        }, ENTITY_DEBOUNCE_MS);
    }

    function isHeuresisAllTab() {
        return heuresisOn && !frozen && currentMode === 'command' && heuresisOnly === null;
    }

    function cancelAllDocuments() {
        if (allDocsTimer !== null) {
            clearTimeout(allDocsTimer);
            allDocsTimer = null;
        }
        if (allDocsTimeout !== null) {
            clearTimeout(allDocsTimeout);
            allDocsTimeout = null;
        }
        if (allDocsAbort !== null) {
            allDocsAbort.abort();
            allDocsAbort = null;
        }
        allDocsSeq++;
    }

    function cancelAllGlossary() {
        if (allGlossaryTimer !== null) {
            clearTimeout(allGlossaryTimer);
            allGlossaryTimer = null;
        }
        if (allGlossaryTimeout !== null) {
            clearTimeout(allGlossaryTimeout);
            allGlossaryTimeout = null;
        }
        if (allGlossaryAbort !== null) {
            allGlossaryAbort.abort();
            allGlossaryAbort = null;
        }
        allGlossarySeq++;
    }

    function resetAllExtras() {
        cancelAllDocuments();
        cancelAllGlossary();
        allExtrasQuery = '';
        allDocRows = [];
        allDocFragmentId = null;
        allDocsStatus = 'idle';
        allGlossaryRows = [];
        allGlossaryStatus = 'idle';
    }

    function fetchAllDocuments(query, mine) {
        var body = buildSearchBody(searchScope(document.body ? document.body.dataset : null), query, false, false);
        var headers = Object.assign({ 'Content-Type': 'application/json' }, csrfHeaders());
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        allDocsAbort = controller;
        var timedOut = false;
        allDocsTimeout = setTimeout(function () {
            allDocsTimeout = null;
            if (mine !== allDocsSeq || !isOpen || !isHeuresisAllTab()) {
                return;
            }
            timedOut = true;
            if (controller) {
                controller.abort();
            }
            allDocsAbort = null;
            allDocRows = [];
            allDocFragmentId = null;
            allDocsStatus = 'dropped';
            rebuildResults();
            renderResults();
        }, ALL_DOCUMENTS_TIMEOUT_MS);
        var init = { method: 'POST', headers: headers, credentials: 'same-origin', body: JSON.stringify(body) };
        if (controller) {
            init.signal = controller.signal;
        }
        fetch(SEARCH_ENDPOINT, init)
            .then(function (response) {
                if (!response.ok) {
                    throw requestError('omnibar all documents ', SEARCH_ENDPOINT, response.status);
                }
                return response.json();
            })
            .then(function (answer) {
                if (mine !== allDocsSeq || timedOut || !isOpen || !isHeuresisAllTab()) {
                    return;
                }
                if (allDocsTimeout !== null) {
                    clearTimeout(allDocsTimeout);
                    allDocsTimeout = null;
                }
                allDocsAbort = null;
                allDocRows = extractAllDocuments(answer, ALL_DOCUMENTS_CAP);
                allDocFragmentId = typeof (answer && answer.fragmentId) === 'number' ? answer.fragmentId : null;
                allDocsStatus = 'ok';
                rebuildResults();
                renderResults();
            })
            .catch(function (e) {
                var aborted = e && e.name === 'AbortError';
                if (!aborted && !timedOut) {
                    noteFailure(SEARCH_ENDPOINT, failureStatus(e));
                }
                if (mine !== allDocsSeq || timedOut || !isOpen || !isHeuresisAllTab() || aborted) {
                    return;
                }
                if (allDocsTimeout !== null) {
                    clearTimeout(allDocsTimeout);
                    allDocsTimeout = null;
                }
                allDocsAbort = null;
                allDocRows = [];
                allDocFragmentId = null;
                allDocsStatus = 'dropped';
                rebuildResults();
                renderResults();
            });
    }

    function fetchAllGlossary(query, mine) {
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        allGlossaryAbort = controller;
        var timedOut = false;
        allGlossaryTimeout = setTimeout(function () {
            allGlossaryTimeout = null;
            if (mine !== allGlossarySeq || !isOpen || !isHeuresisAllTab()) {
                return;
            }
            timedOut = true;
            if (controller) {
                controller.abort();
            }
            allGlossaryAbort = null;
            allGlossaryRows = [];
            allGlossaryStatus = 'dropped';
            rebuildResults();
            renderResults();
        }, ALL_DOCUMENTS_TIMEOUT_MS);
        var init = { method: 'GET', headers: { 'Accept': 'application/json' }, credentials: 'same-origin' };
        if (controller) {
            init.signal = controller.signal;
        }
        fetch(GLOSSARY_ENDPOINT + '?q=' + encodeURIComponent(query) + '&llm=false', init)
            .then(function (response) {
                if (!response.ok) {
                    throw requestError('all glossary ', GLOSSARY_ENDPOINT, response.status);
                }
                return response.json();
            })
            .then(function (answer) {
                if (mine !== allGlossarySeq || timedOut || !isOpen || !isHeuresisAllTab()) {
                    return;
                }
                if (allGlossaryTimeout !== null) {
                    clearTimeout(allGlossaryTimeout);
                    allGlossaryTimeout = null;
                }
                allGlossaryAbort = null;
                allGlossaryRows = extractAllGlossary(answer, ALL_GLOSSARY_CAP);
                allGlossaryStatus = 'ok';
                rebuildResults();
                renderResults();
            })
            .catch(function (e) {
                var aborted = e && e.name === 'AbortError';
                if (!aborted && !timedOut) {
                    noteFailure(GLOSSARY_ENDPOINT, failureStatus(e));
                }
                if (mine !== allGlossarySeq || timedOut || !isOpen || !isHeuresisAllTab() || aborted) {
                    return;
                }
                if (allGlossaryTimeout !== null) {
                    clearTimeout(allGlossaryTimeout);
                    allGlossaryTimeout = null;
                }
                allGlossaryAbort = null;
                allGlossaryRows = [];
                allGlossaryStatus = 'dropped';
                rebuildResults();
                renderResults();
            });
    }

    function scheduleAllExtras(query) {
        if (!isHeuresisAllTab() || query.length < ENTITY_MIN_CHARS) {
            resetAllExtras();
            return;
        }
        if (query === allExtrasQuery) {
            return;
        }
        resetAllExtras();
        allExtrasQuery = query;
        if (features.search) {
            var docSeq = allDocsSeq;
            allDocsStatus = 'pending';
            allDocsTimer = setTimeout(function () {
                allDocsTimer = null;
                fetchAllDocuments(query, docSeq);
            }, ENTITY_DEBOUNCE_MS);
        }
        if (features.glossary && query.length <= GLOSSARY_MAX_CHARS) {
            var glSeq = allGlossarySeq;
            allGlossaryStatus = 'pending';
            allGlossaryTimer = setTimeout(function () {
                allGlossaryTimer = null;
                fetchAllGlossary(query, glSeq);
            }, ENTITY_DEBOUNCE_MS);
        }
    }

    /**
     * Recomputes and re-renders Command mode's results from the current input value. The letter
     * grammar is gated on `entityJumpEnabled` here, not just in [scheduleShorthand] (issue #1367):
     * with the flag off it must be fully inert, not just network-free, so a flag-off viewer's
     * typing behaves exactly as it did before #1364 ever existed (full raw text runs the ordinary
     * screens search, no jump group, no "unavailable" line).
     */
    /** Re-scores the screens and actions for the typed text with no request: a Pages & commands change needs no server round trip. */
    function recomputeScreens() {
        var shorthand = parseShorthand(input.value);
        var shorthandNow = !!shorthand && entityJumpEnabled;
        screenResults = shorthandNow
            ? (ALL_DIGITS_PATTERN.test(shorthand.query) ? [] : computeResults(shorthand.query))
            : computeResults(input.value);
        rebuildResults();
        renderResults();
    }

    function recomputeCommandResults(keepSelection) {
        var shorthand = parseShorthand(input.value);
        shorthandActive = !!shorthand && entityJumpEnabled;
        var trimmed = input.value.trim();
        if (shorthandActive) {
            // Screens are scored against the text after the letter the same way an ordinary query
            // would be, so "c corpora" still lists the Corpora screen alongside the Comment jump
            // search (issue #1367) -- but only for a name/title remainder. An all-digit remainder is
            // a bare id, same split as the server's own digit-vs-text branch (EntityJumpPaletteService
            // KDoc): matching it against free-text screen fields would be pure noise (a navigation
            // entry's description can itself mention an unrelated issue number, e.g. "issue #913").
            screenResults = ALL_DIGITS_PATTERN.test(shorthand.query) ? [] : computeResults(shorthand.query);
            resetAllExtras();
            scheduleShorthand(shorthand);
        } else {
            screenResults = computeResults(input.value);
            scheduleRecords(trimmed);
            scheduleAllExtras(trimmed);
        }
        if (!keepSelection) {
            // A new query starts a new list: the highlight resets to the top row, as before.
            currentResults = [];
            activeIndex = -1;
            autoActive = true;
        }
        rebuildResults();
        renderResults();
    }

    /** Shared by a live 'input' event and a reopen-with-preserved-query: strip a prefix, then recompute/render. */
    function processQueryChange() {
        if (checkPrefix()) {
            return; // setMode already recomputed/re-rendered for the new mode.
        }
        if (!frozen) {
            processAutoQuery();
        } else if (currentMode === 'command') {
            recomputeCommandResults();
        } else if (currentMode === 'search') {
            scheduleSearch();
        } else if (currentMode === 'glossary') {
            // Typing makes the shown answer stale: drop it (and any request in flight) back to the Define row.
            if (glossaryQuery !== input.value.trim()) {
                cancelSearch();
                resetGlossary();
            }
            renderResults();
        } else if (currentMode === 'recent') {
            autoActive = true;
            renderResults();
        } else {
            renderResults();
        }
    }

    /**
     * Auto (unfrozen) mode, issue #2150: Command until the query matches no screen; then, from 2
     * characters, the Discover router decides. The chip only flips to Search when the answer says
     * so (applySearchAnswer); a query that matches a screen again flips it straight back.
     */
    function processAutoQuery() {
        if (heuresisOn) {
            // Issue #321: Heuresis's All tab always returns every opted-in group in fixed order
            // (Places & Content records, top 3 Documents, top 1-2 Glossary entries, and explicit
            // Ask/Web tab-switch rows); it never flips mode or replaces records with search.
            autoVerdict = null;
            if (currentMode !== 'command') {
                currentMode = 'command';
                updateModeChip();
            }
            recomputeCommandResults();
            return;
        }
        var value = input.value.trim();
        var shorthand = entityJumpEnabled && !!parseShorthand(input.value);
        // A question-shaped query picks Ask, whatever the screens say (issue #2302); the record-jump
        // grammar stays Command. The chip flips back on its own when the text stops being a question.
        if (features.ask && !shorthand && isQuestionShaped(value)) {
            cancelSearch();
            cancelRecordRequest();
            autoVerdict = 'ask';
            if (currentMode !== 'ask') {
                screenResults = [];
                recordResults = [];
                recordsStatus = 'idle';
                currentMode = 'ask';
                updateModeChip();
            }
            renderResults();
            return;
        }
        if (currentMode === 'ask') {
            currentMode = 'command';
            currentResults = [];
            activeIndex = -1;
            updateModeChip();
        }
        var screenCount = value === '' ? 0 : computeResults(input.value).length;
        if (!features.search || !shouldAutoSearch(value, screenCount, shorthand)) {
            cancelSearch();
            autoVerdict = value === '' ? null : 'command';
            if (currentMode === 'search') {
                currentMode = 'command';
                updateModeChip();
            }
            recomputeCommandResults();
            return;
        }
        autoVerdict = null; // unknown until the router answers
        if (currentMode !== 'search') {
            recomputeCommandResults(); // keep the (empty) command list current meanwhile
        }
        scheduleSearch();
    }

    function handleInput() {
        if (!isOpen) {
            // The input keeps focus after Esc/outside-click close it, and a keystroke landing there
            // (the browser already put the character in the value by the time this fires) is a
            // request to see the list again, not a dead end (self-review, issue #1350): reopen in
            // the same mode, keeping what was just typed.
            openOmnibar({ mode: currentMode, frozen: frozen, preserveQuery: true });
            return;
        }
        processQueryChange();
    }

    function moveActive(delta) {
        var stops = navStops();
        if (stops.length === 0) {
            return;
        }
        // Stops are the visible rows plus the toggle headers; rows inside a collapsed group are skipped.
        var here = currentActiveHeader();
        var at = -1;
        for (var i = 0; i < stops.length; i++) {
            if (here ? stops[i].header === here : stops[i].index === activeIndex) {
                at = i;
                break;
            }
        }
        var stop = stops[at < 0 ? (delta > 0 ? 0 : stops.length - 1) : (at + delta + stops.length) % stops.length];
        autoActive = false;
        if (stop.header) {
            setActiveHeader(stop.header);
            updateActiveHighlight();
            syncHeuresisFoot();
            return;
        }
        setActiveHeader(null);
        activeIndex = stop.index;
        updateActiveHighlight();
        syncActiveDescendant();
        var activeEl = resultsList.querySelector('[data-index="' + activeIndex + '"]');
        if (activeEl && activeEl.scrollIntoView) {
            activeEl.scrollIntoView({ block: 'nearest' });
        }
    }

    function handlePaletteKeydown(event) {
        if (!isOpen) {
            // The input stays focused after Esc/outside-click close it (so a keyboard user isn't
            // kicked out of the header entirely), but once closed this listener must get out of
            // the way: an ordinary Tab needs to move focus on to the next header element, not get
            // reinterpreted as a mode-cycle (self-review, issue #1350). ArrowDown is the one
            // exception -- an explicit request to see the list again, so it still reopens it.
            if (event.key === 'ArrowDown') {
                event.preventDefault();
                openOmnibar({ mode: currentMode, frozen: frozen, preserveQuery: true });
            }
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            closeOmnibar();
        } else if (event.key === 'Tab' && heuresisOn) {
            // In the dialog Tab is an ordinary Tab between its controls (Q4); Alt+Left/Right switch tabs.
            return;
        } else if (event.key === 'Tab' && !event.shiftKey && MODE_ORDER.length > 1) {
            // Tab cycles the mode and freezes it (section 7); it never leaves the omnibar.
            event.preventDefault();
            cycleMode();
        } else if (event.key === 'Tab' && MODE_ORDER.length === 1) {
            // Command only: nothing to cycle, so Tab is an ordinary Tab (no preventDefault) and closes the list behind it.
            closeOmnibar();
        } else if (currentActiveHeader() && (event.key === 'Enter'
            || (!event.altKey && !event.ctrlKey && !event.metaKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')))) {
            // A group header is the active stop: Left collapses, Right expands, a plain Enter flips it.
            // Enter with any modifier (Ctrl/Cmd, Shift, Alt) opens nothing: a header is not a result (issue #233).
            event.preventDefault();
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) {
                return;
            }
            toggleGroup(activeHeader, event.key === 'Enter' ? null : event.key === 'ArrowLeft');
        } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            moveActive(1);
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            moveActive(-1);
        } else if (event.key === 'Enter') {
            event.preventDefault();
            if (currentMode === 'command' && payloadFailure !== null && activeIndex < 0) {
                retryPayload(); // the failure row shows and nothing is selected: Enter is Try again
                return;
            }
            var modifier = event.ctrlKey || event.metaKey;
            if (currentMode === 'search') {
                var committed = input.value.trim();
                searchCommitted = committed;
                if (semanticInFlight) {
                    return; // the meaning-based answer is still on its way: a second Enter neither re-asks nor opens a row
                }
                if (semanticOn && semanticDone !== committed && semanticApplies(committed)) {
                    commitSemantic(committed); // first Enter asks for meaning-based results; the next one opens a row
                    return;
                }
            }
            var target = enterTarget(currentResults, activeIndex, autoActive, currentMode, modifier);
            if (target) {
                navigateTo(target, modifier);
            }
        }
    }

    // --- Heuresis dialog (working title; proposal docs/proposals/2026-11-30-omnibar-tabs.md, step 1) ---
    // Opt-in through data-omnibar-features="... heuresis". The header input becomes a launcher: a click
    // or a keystroke in it opens a floating, non-modal <dialog> (show(), not showModal(), so the page stays
    // readable behind it) that holds its own input, a tab strip and the app's existing results list
    // (#command-palette-overlay is moved into it, ids kept). Every other omnibar behaviour (matching,
    // Search, Ask, records, Enter) is unchanged: the code above simply works on the dialog's input.
    // The tab strip drags the dialog; its bottom-right corner resizes it (CSS resize). Position, size and
    // the last tab are saved per user through the panel prefs endpoint (PanelState leftPx/topPx/widthPx/
    // heightPx/tab, panel id "heuresis"), read back from the launcher's data-heuresis-state JSON. No
    // localStorage. Keys: Alt+Left/Right switch tabs, Tab moves between the dialog's controls, Esc closes.

    var HEURESIS_PANEL_ID = 'heuresis';
    var heuresisOn = false;
    var heuresisOnly = null; // the tab's row filter: 'places' (Places tab: container records only), 'jump' (`g f`: jump rows only), else null; see HEURESIS_TABS
    var HEURESIS_CHIP_HUES = 6; // data-hue 0..5, one colour token each in heuresis.css
    var heuresisDialog = null;
    var heuresisLauncher = null; // the header's #command-palette-input once the dialog owns typing
    var heuresisTabButtons = {};
    var heuresisFoot = null;
    var heuresisSaved = {}; // the viewer's saved state: leftPx, topPx, widthPx, heightPx, tab, semantic, askIn
    var searchInRow = null; // the "Search in" toggle row (oconeco-ui#172); hidden until the saved choice has loaded
    var searchInList = null; // [{key,label,defaultOn,on}] or null (not loaded, or this caller has no person: API key)
    var searchInLocked = false; // a GUEST can read the choice but not save it
    var searchInLoading = false;
    var searchInSaving = false; // one PUT in flight at a time (oconeco-ui#174)
    var searchInDirty = false; // the choice changed since the PUT in flight was sent
    var searchInConfirmed = null; // the list the server last confirmed
    var heuresisAskInBox = null; // the "Ask opens in" setting (Ask tab only, when the app has an Ask page)
    var heuresisLayoutBox = null; // the Flat / Grouped result layout toggle (every list tab; issue #232)
    var heuresisLayoutButtons = {};
    var heuresisSemanticBox = null; // the "Meaning, not just words" label (Content tab only)
    var heuresisRecentBar = null; // the Recent / Most used mode toggle bar (Recent tab only)
    var heuresisRecentButtons = {};
    var heuresisRecentCount = null;
    var heuresisReturnFocus = null;
    var heuresisSizeTimer = null;

    function heuresisSave(field, value) {
        if (heuresisSaved[field] === value) {
            return;
        }
        heuresisSaved[field] = value;
        var meta = document.querySelector('meta[name="oconeco-panel-prefs-url"]');
        if (!meta || !meta.content) {
            return;
        }
        var body = { panelId: HEURESIS_PANEL_ID };
        body[field] = value;
        var headers = csrfHeaders();
        headers['Content-Type'] = 'application/json';
        fetch(meta.content, { method: 'PUT', credentials: 'same-origin', headers: headers, body: JSON.stringify(body) })
            .catch(function () { /* a lost save only costs the remembered box or tab */ });
    }

    function heuresisCurrentTab() {
        return heuresisTabFor(currentMode, frozen, heuresisOnly, webOnly);
    }

    function heuresisTabOpts(tabId) {
        if (tabId === 'pages' || tabId === 'records') {
            tabId = 'places'; // saved before issue #232 renamed Pages & Actions and folded Records into Places and Content
        }
        var tab = heuresisTabs(features).filter(function (t) { return t.id === tabId; })[0] || HEURESIS_TABS[0];
        return { mode: tab.mode, frozen: tab.frozen, only: tab.only || null, web: !!tab.web };
    }

    /** Sets the tab's row filter and redraws the Command list if it changed. */
    function setHeuresisOnly(only) {
        only = only || null;
        if (heuresisOnly === only) {
            return;
        }
        heuresisOnly = only;
        if (only !== null) {
            resetAllExtras();
        }
        if (isOpen && currentMode === 'command') {
            recomputeCommandResults();
        }
        syncHeuresisTabs();
    }

    /** Marks the current tab selected and remembers it for the next Ctrl+K (Q3). */
    function syncHeuresisTabs() {
        if (!heuresisOn) {
            return;
        }
        var current = heuresisCurrentTab();
        Object.keys(heuresisTabButtons).forEach(function (id) {
            var on = id === current;
            heuresisTabButtons[id].setAttribute('aria-selected', on ? 'true' : 'false');
            heuresisTabButtons[id].tabIndex = on ? 0 : -1;
        });
        if (heuresisSemanticBox) {
            heuresisSemanticBox.hidden = current !== 'content';
        }
        if (heuresisAskModeBox) {
            heuresisAskModeBox.hidden = current !== 'ask';
            if (!heuresisAskModeBox.hidden) {
                syncAskModeSelect();
            }
        }
        if (heuresisAskInBox) {
            heuresisAskInBox.hidden = current !== 'ask';
        }
        if (heuresisLayoutBox) {
            heuresisLayoutBox.hidden = current === 'ask' || current === 'glossary' || current === 'web' || current === 'recent';
        }
        if (heuresisRecentBar) {
            heuresisRecentBar.hidden = current !== 'recent';
            if (!heuresisRecentBar.hidden) {
                syncRecentBar();
            }
        }
        if (isOpen) {
            heuresisSave('tab', current);
        }
    }

    /** Sets the forced-web flag; on a live Search list it re-runs the query (setMode is a no-op for Content <-> Web). */
    function setWebOnly(on) {
        if (webOnly === on) {
            return;
        }
        webOnly = on;
        syncWebToggle();
        if (isOpen && currentMode === 'search') {
            scheduleSearch();
        }
    }

    function chooseHeuresisTab(tabId) {
        forumPickerSelected = null;
        var opts = heuresisTabOpts(tabId);
        if (isOpen) {
            if (opts.web) {
                setWebOnly(true);
                setMode(opts.mode, opts.frozen); // clears the row filter when the mode changes
            } else {
                // Mode first: leaving Web for Ask must not save a transient Content tab (the flag
                // clears while the mode is still Search, which reads as Content).
                setMode(opts.mode, opts.frozen);
                setWebOnly(false);
            }
            setHeuresisOnly(opts.only);
            syncHeuresisTabs(); // setMode is a no-op when the mode is unchanged (Pages <-> Records)
        } else {
            openOmnibar({ mode: opts.mode, frozen: opts.frozen, only: opts.only, web: opts.web });
        }
    }

    function placeHeuresis() {
        var g = heuresisGeometry(heuresisSaved, window.innerWidth, window.innerHeight);
        heuresisDialog.style.left = g.leftPx + 'px';
        heuresisDialog.style.top = g.topPx + 'px';
        heuresisDialog.style.width = g.widthPx + 'px';
        heuresisDialog.style.height = g.heightPx + 'px';
    }

    /** The footer: the highlighted row's summary on the left, the Enter hint on the right. */
    function syncHeuresisFoot() {
        if (!heuresisFoot) {
            return;
        }
        var active = currentActiveHeader() ? null : resultsList.querySelector('[data-index="' + activeIndex + '"]');
        heuresisFoot.firstChild.textContent = active ? (active.dataset.summary || '') : '';
    }

    function startHeuresisDrag(event) {
        if (event.button !== 0 || event.target.closest('button, input, a')) {
            return;
        }
        event.preventDefault();
        var startX = event.clientX;
        var startY = event.clientY;
        var rect = heuresisDialog.getBoundingClientRect();
        function move(e) {
            var g = heuresisGeometry({ leftPx: rect.left + e.clientX - startX, topPx: rect.top + e.clientY - startY,
                widthPx: rect.width, heightPx: rect.height }, window.innerWidth, window.innerHeight);
            heuresisDialog.style.left = g.leftPx + 'px';
            heuresisDialog.style.top = g.topPx + 'px';
        }
        function up() {
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerup', up);
            heuresisSave('leftPx', parseInt(heuresisDialog.style.left, 10));
            heuresisSave('topPx', parseInt(heuresisDialog.style.top, 10));
        }
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', up);
    }

    function noteHeuresisResize() {
        if (!isOpen) {
            return;
        }
        clearTimeout(heuresisSizeTimer);
        heuresisSizeTimer = setTimeout(function () {
            var rect = heuresisDialog.getBoundingClientRect();
            heuresisSave('widthPx', Math.round(rect.width));
            heuresisSave('heightPx', Math.round(rect.height));
        }, 400);
    }

    /** Alt+Left/Right switch tabs and Esc closes, from anywhere in the dialog. */
    function handleHeuresisKeydown(event) {
        if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
            event.preventDefault(); // Alt+Left is the browser's Back otherwise
            var next = heuresisStep(heuresisTabs(features), heuresisCurrentTab(), event.key === 'ArrowRight' ? 1 : -1);
            chooseHeuresisTab(next);
            if (heuresisTabButtons[next] && document.activeElement && document.activeElement.getAttribute('role') === 'tab') {
                heuresisTabButtons[next].focus();
            }
        } else if (event.key === 'Escape' && isOpen) {
            event.preventDefault();
            closeOmnibar();
        } else if (!event.altKey && event.target.getAttribute('role') === 'tab' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
            // A focused tab answers plain arrows too (WAI-ARIA tabs pattern).
            event.preventDefault();
            var to = heuresisStep(heuresisTabs(features), heuresisCurrentTab(), event.key === 'ArrowRight' ? 1 : -1);
            chooseHeuresisTab(to);
            heuresisTabButtons[to].focus();
        }
    }

    /** Typing into the header launcher moves the text into the dialog, on the last tab used. */
    function handleLauncherInput() {
        var text = heuresisLauncher.value;
        heuresisLauncher.value = '';
        var opts = isOpen ? { mode: currentMode, frozen: frozen } : heuresisTabOpts(heuresisSaved.tab);
        if (!isOpen) {
            openOmnibar(opts);
        }
        input.value = text;
        input.dispatchEvent(new Event('input'));
    }

    function buildHeuresis() {
        heuresisLauncher = input;
        try {
            heuresisSaved = JSON.parse(heuresisLauncher.getAttribute('data-heuresis-state') || '{}') || {};
        } catch (e) {
            heuresisSaved = {};
        }
        heuresisLauncher.setAttribute('aria-haspopup', 'dialog');
        heuresisLauncher.setAttribute('aria-controls', 'heuresis-dialog');
        heuresisLauncher.removeAttribute('aria-autocomplete');
        heuresisLauncher.removeAttribute('role'); // a plain text box now: what is typed moves into the dialog
        heuresisLauncher.setAttribute('aria-expanded', 'false');

        heuresisDialog = document.createElement('dialog');
        heuresisDialog.id = 'heuresis-dialog';
        heuresisDialog.className = 'heuresis';
        heuresisDialog.setAttribute('aria-label', 'Search');

        var head = document.createElement('div');
        head.className = 'heuresis-head';
        head.setAttribute('data-heuresis-drag', '');
        var strip = document.createElement('div');
        strip.setAttribute('role', 'tablist');
        strip.setAttribute('aria-label', 'What to look for');
        heuresisTabs(features).forEach(function (tab) {
            var b = document.createElement('button');
            b.type = 'button';
            b.setAttribute('role', 'tab');
            b.id = 'heuresis-tab-' + tab.id;
            b.setAttribute('data-heuresis-tab', tab.id);
            b.setAttribute('aria-controls', 'command-palette-overlay');
            b.textContent = tab.label;
            b.addEventListener('click', function () {
                chooseHeuresisTab(tab.id);
                input.focus();
            });
            heuresisTabButtons[tab.id] = b;
            strip.appendChild(b);
        });
        head.appendChild(strip);
        if (features.search) {
            heuresisSemanticBox = document.createElement('label');
            heuresisSemanticBox.className = 'heuresis-semantic';
            heuresisSemanticBox.hidden = true;
            var semanticCheck = document.createElement('input');
            semanticCheck.type = 'checkbox';
            semanticCheck.id = 'heuresis-semantic';
            semanticCheck.checked = semanticOn = heuresisSaved.semantic === true;
            heuresisSemanticBox.appendChild(semanticCheck);
            heuresisSemanticBox.appendChild(document.createTextNode(' Meaning, not just words'));
            heuresisSemanticBox.title = 'Match by meaning as well as words (applies when you press Enter)';
            semanticCheck.addEventListener('change', function () {
                semanticOn = semanticCheck.checked;
                heuresisSave('semantic', semanticOn);
                var q = input.value.trim();
                if (isOpen && currentMode === 'search' && q === searchCommitted && semanticApplies(q)) {
                    if (semanticOn) {
                        commitSemantic(q); // a search the user already committed: re-run it by meaning
                    } else {
                        scheduleSearch();
                    }
                }
                input.focus();
            });
            head.appendChild(heuresisSemanticBox);
        }
        if (features.ask) {
            heuresisAskModeBox = document.createElement('label');
            heuresisAskModeBox.className = 'heuresis-semantic';
            heuresisAskModeBox.hidden = true;
            heuresisAskModeBox.appendChild(document.createTextNode('Mode '));
            heuresisAskModeSelect = document.createElement('select');
            heuresisAskModeSelect.id = 'heuresis-ask-mode';
            [
                ['rag', 'Forum expert (uses docs)'],
                ['all-forums', 'All forums (uses docs)'],
                ['general', 'General LLM (no docs)']
            ].forEach(function (pair) {
                var option = document.createElement('option');
                option.value = pair[0];
                option.textContent = pair[1];
                heuresisAskModeSelect.appendChild(option);
            });
            syncAskModeSelect();
            heuresisAskModeSelect.addEventListener('change', function () {
                var v = heuresisAskModeSelect.value;
                if (v === 'general') {
                    askGeneralMode = true;
                    forumPickerSelected = null;
                } else if (v === 'all-forums') {
                    askGeneralMode = false;
                    forumPickerSelected = [];
                } else {
                    askGeneralMode = false;
                    forumPickerSelected = null;
                }
                syncModeMenu();
                if (isOpen && currentMode === 'ask') {
                    renderAsk();
                }
                input.focus();
            });
            heuresisAskModeBox.appendChild(heuresisAskModeSelect);
            head.appendChild(heuresisAskModeBox);
        }
        if (features.ask && askPageTemplate()) {
            heuresisAskInBox = document.createElement('label');
            heuresisAskInBox.className = 'heuresis-semantic';
            heuresisAskInBox.hidden = true;
            heuresisAskInBox.appendChild(document.createTextNode('Ask opens in '));
            var askInSelect = document.createElement('select');
            askInSelect.id = 'heuresis-ask-in';
            [['page', 'Full page'], ['panel', 'Side panel']].forEach(function (pair) {
                var option = document.createElement('option');
                option.value = pair[0];
                option.textContent = pair[1];
                askInSelect.appendChild(option);
            });
            askInSelect.value = askOpenIn();
            askInSelect.addEventListener('change', function () {
                askOpenInChoice = askInSelect.value === 'panel' ? 'panel' : 'page';
                heuresisSave('askIn', askOpenInChoice);
                input.focus();
            });
            heuresisAskInBox.appendChild(askInSelect);
            head.appendChild(heuresisAskInBox);
        }
        heuresisLayoutBox = buildLayoutToggle();
        head.appendChild(heuresisLayoutBox);
        var grip = document.createElement('span');
        grip.className = 'heuresis-grip';
        grip.setAttribute('aria-hidden', 'true');
        head.appendChild(grip);
        var close = document.createElement('button');
        close.type = 'button';
        close.className = 'heuresis-close';
        close.setAttribute('aria-label', 'Close (Esc)');
        close.textContent = '×';
        close.addEventListener('click', closeOmnibar);
        head.appendChild(close);
        head.addEventListener('pointerdown', startHeuresisDrag);
        heuresisDialog.appendChild(head);

        var row = document.createElement('div');
        row.className = 'heuresis-input-row';
        var dialogInput = document.createElement('input');
        dialogInput.id = 'heuresis-input';
        dialogInput.type = 'text';
        dialogInput.autocomplete = 'off';
        dialogInput.spellcheck = false;
        dialogInput.setAttribute('role', 'combobox');
        dialogInput.setAttribute('aria-expanded', 'false');
        dialogInput.setAttribute('aria-autocomplete', 'list');
        dialogInput.setAttribute('aria-controls', 'command-palette-results');
        dialogInput.setAttribute('aria-label', 'Search');
        row.appendChild(dialogInput);
        heuresisDialog.appendChild(row);
        if (features.jump) { // the kinds are the record kinds, so an app without record search has nothing to toggle
            heuresisDialog.appendChild(buildSearchIn());
        }
        if (features.recent) {
            heuresisDialog.appendChild(buildRecentBar());
        }

        overlay.className = 'heuresis-results';
        resultsList.classList.remove('max-h-80');
        heuresisDialog.appendChild(overlay);

        heuresisFoot = document.createElement('div');
        heuresisFoot.className = 'heuresis-foot';
        heuresisFoot.appendChild(document.createElement('span'));
        var hint = document.createElement('span');
        hint.textContent = 'Alt+←/→ tabs · Enter ↵';
        heuresisFoot.appendChild(hint);
        heuresisDialog.appendChild(heuresisFoot);

        document.body.appendChild(heuresisDialog);
        document.body.dispatchEvent(new CustomEvent('htmx:load', { detail: { elt: heuresisDialog } })); // hover-card.js binds the triggers
        heuresisDialog.addEventListener('keydown', handleHeuresisKeydown); // keymap-exempt: the dialog's own tab keys and Esc while focus is inside it
        // 'close' is dispatched as a later task: if the dialog was reopened in between (Esc, then a quick
        // keystroke in the launcher), the late event must not shut the new one.
        heuresisDialog.addEventListener('close', function () {
            if (!heuresisDialog.open) {
                closeOmnibar();
            }
        });
        if (typeof ResizeObserver === 'function') {
            new ResizeObserver(noteHeuresisResize).observe(heuresisDialog);
        }

        // The header input is a launcher only (Q6): typing or clicking opens the dialog.
        heuresisLauncher.addEventListener('click', function () {
            if (!isOpen) {
                openOmnibar(heuresisTabOpts(heuresisSaved.tab));
            }
        });
        heuresisLauncher.addEventListener('input', handleLauncherInput);
        heuresisLauncher.addEventListener('keydown', function (event) { // keymap-exempt: launcher's own Enter/ArrowDown
            if (event.key === 'Enter' || event.key === 'ArrowDown') {
                event.preventDefault();
                openOmnibar(heuresisTabOpts(heuresisSaved.tab));
            }
        });
        input = dialogInput;
    }

    // --- Recent / Most used toggle bar (Heuresis Recent tab) ---

    function syncRecentBar() {
        Object.keys(heuresisRecentButtons).forEach(function (mode) {
            heuresisRecentButtons[mode].setAttribute('aria-pressed', mode === recentTabMode ? 'true' : 'false');
        });
    }

    function chooseRecentMode(mode) {
        var next = mode === 'most_used' ? 'most_used' : 'recent';
        if (recentTabMode === next) {
            return;
        }
        recentTabMode = next;
        syncRecentBar();
        if (isOpen && currentMode === 'recent') {
            fetchRecentTab();
        }
    }

    function buildRecentBar() {
        heuresisRecentBar = document.createElement('div');
        heuresisRecentBar.className = 'heuresis-searchin';
        heuresisRecentBar.setAttribute('data-heuresis-recent-bar', '');
        heuresisRecentBar.setAttribute('role', 'group');
        heuresisRecentBar.setAttribute('aria-label', 'Recent items sort');
        heuresisRecentBar.hidden = true;

        var buttonsWrap = document.createElement('span');
        buttonsWrap.className = 'heuresis-searchin-kinds';
        [['recent', 'Recent'], ['most_used', 'Most used']].forEach(function (pair) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'heuresis-searchin-kind';
            b.id = 'heuresis-recent-mode-' + pair[0];
            b.setAttribute('data-recent-mode', pair[0]);
            b.textContent = pair[1];
            b.addEventListener('mousedown', function (event) { event.preventDefault(); }); // keep typing focus in #heuresis-input
            b.addEventListener('click', function () { chooseRecentMode(pair[0]); });
            heuresisRecentButtons[pair[0]] = b;
            buttonsWrap.appendChild(b);
        });
        heuresisRecentBar.appendChild(buttonsWrap);

        heuresisRecentCount = document.createElement('span');
        heuresisRecentCount.className = 'heuresis-recent-count';
        heuresisRecentCount.setAttribute('data-heuresis-recent-count', '');
        heuresisRecentBar.appendChild(heuresisRecentCount);

        syncRecentBar();
        return heuresisRecentBar;
    }

    // --- Flat / Grouped layout toggle (issue #232) ---

    function syncLayoutToggle() {
        var layout = currentLayout();
        Object.keys(heuresisLayoutButtons).forEach(function (key) {
            heuresisLayoutButtons[key].setAttribute('aria-pressed', key === layout ? 'true' : 'false');
        });
    }

    /** Switching layouts keeps the query: the records are asked for again, since the first page is a different size (20 flat, 50 grouped). */
    function chooseLayout(layout) {
        if (currentLayout() === layout) {
            return;
        }
        heuresisSave('layout', layout);
        syncLayoutToggle();
        if (!isOpen) {
            return;
        }
        if (currentMode === 'command') {
            recomputeCommandResults();
        } else if (currentMode === 'search') {
            rebuildSearchResults();
            renderResults();
        }
    }

    function buildLayoutToggle() {
        var box = document.createElement('span');
        box.className = 'heuresis-semantic';
        box.setAttribute('role', 'group');
        box.setAttribute('aria-label', 'Result layout');
        box.appendChild(document.createTextNode('Layout '));
        [['flat', 'Flat', 'One list, best matches first'], ['grouped', 'Grouped', 'Places, then Content, with a few rows each']].forEach(function (pair) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'heuresis-searchin-kind';
            b.id = 'heuresis-layout-' + pair[0];
            b.setAttribute('data-layout', pair[0]);
            b.title = pair[2];
            b.textContent = pair[1];
            b.addEventListener('mousedown', function (event) { event.preventDefault(); }); // typing carries on
            b.addEventListener('click', function () { chooseLayout(pair[0]); });
            heuresisLayoutButtons[pair[0]] = b;
            box.appendChild(b);
        });
        syncLayoutToggle();
        return box;
    }

    // --- "Search in" row (oconeco-ui#172) ---

    function searchInVisible() {
        return !!searchInRow && !!searchInList && isOpen && currentMode === 'command';
    }

    /** Shows or hides the row for the current tab, and redraws its buttons from [searchInList]. */
    function syncSearchIn() {
        if (!searchInRow) {
            return;
        }
        searchInRow.hidden = !searchInVisible();
        if (searchInRow.hidden) {
            return;
        }
        var buttons = searchInRow.querySelector('[data-search-in-kinds]');
        var sameKinds = buttons.children.length === searchInList.length && searchInList.every(function (option, i) {
            return buttons.children[i].getAttribute('data-search-in') === option.key;
        });
        if (!sameKinds) {
            // Built once: replacing a button inside its own click would detach the click target, and the
            // document's outside-click handler would then read the click as outside the dialog and close it.
            buttons.innerHTML = '';
            searchInList.forEach(function (option) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'heuresis-searchin-kind';
                b.setAttribute('data-search-in', option.key);
                b.addEventListener('click', function () { toggleSearchIn(option.key); });
                buttons.appendChild(b);
            });
        }
        searchInList.forEach(function (option, i) {
            var b = buttons.children[i];
            b.setAttribute('aria-pressed', option.on ? 'true' : 'false');
            b.textContent = option.label;
            b.title = searchInLocked ? 'Sign in with an account to save this choice' : (option.on ? 'Searching ' : 'Not searching ') + option.label;
            b.disabled = searchInLocked;
            // The Web hand-off row is listed on the All tab only, so the switch does nothing on Places (#175).
            b.hidden = option.key === WEB_KIND && heuresisOnly !== null;
        });
        Array.prototype.forEach.call(searchInRow.querySelectorAll('[data-search-in-bulk]'), function (b) { b.disabled = searchInLocked; });
        searchInRow.querySelector('[data-search-in-note]').textContent = searchInLocked ? 'Sign in with an account to save this choice.' : '';
    }

    function buildSearchIn() {
        searchInRow = document.createElement('div');
        searchInRow.className = 'heuresis-searchin';
        searchInRow.setAttribute('role', 'group');
        searchInRow.setAttribute('aria-label', 'Search in');
        searchInRow.hidden = true;
        var lead = document.createElement('span');
        lead.className = 'heuresis-searchin-lead';
        lead.textContent = 'Search in';
        var bulk = document.createElement('span');
        bulk.className = 'heuresis-searchin-bulk';
        [['all', 'All'], ['none', 'None'], ['invert', 'Invert']].forEach(function (pair) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'heuresis-searchin-bulk-btn';
            b.setAttribute('data-search-in-bulk', pair[0]);
            b.textContent = pair[1];
            var cardId = 'heuresis-searchin-bulk-card-' + pair[0];
            b.setAttribute('data-hover-card-trigger', cardId); // a hover card, never title= (policy section 5)
            var card = document.createElement('div');
            card.id = cardId;
            card.className = 'hidden fixed z-50 rounded-md border border-line-strong bg-surface px-2 py-1 text-xs shadow-lg';
            card.setAttribute('popover', 'auto');
            card.setAttribute('role', 'tooltip');
            card.textContent = pair[0] === 'all' ? 'Search in every kind' : pair[0] === 'none' ? 'Search in no kind' : 'Swap which kinds are searched';
            bulk.appendChild(card);
            b.addEventListener('click', function () { bulkSearchIn(pair[0]); });
            bulk.appendChild(b);
        });
        var kinds = document.createElement('span');
        kinds.className = 'heuresis-searchin-kinds';
        kinds.setAttribute('data-search-in-kinds', '');
        var note = document.createElement('span');
        note.className = 'heuresis-searchin-note';
        note.setAttribute('data-search-in-note', '');
        note.setAttribute('role', 'status');
        searchInRow.appendChild(lead);
        searchInRow.appendChild(bulk);
        searchInRow.appendChild(kinds);
        searchInRow.appendChild(note);
        return searchInRow;
    }

    /** Reads the saved choice once per page load; a 403 (an API key has no person) or any failure leaves the row hidden. */
    function loadSearchIn() {
        if (!searchInRow || searchInList || searchInLoading) {
            return;
        }
        searchInLoading = true;
        fetch(SEARCH_IN_URL, { credentials: 'same-origin', headers: { 'Accept': 'application/json' } })
            .then(function (response) { return response.ok ? response.json() : null; })
            .then(function (body) {
                var list = searchInOptions(body);
                searchInList = list.length > 0 ? list : null;
                searchInLoading = false;
                syncSearchIn();
                if (searchInList && (searchInWebOn(searchInList) || !searchInPagesOn(searchInList)) && isOpen && currentMode === 'command') {
                    recomputeScreens();
                }
            })
            .catch(function () { searchInLoading = false; /* a row that cannot load stays hidden: lookups use the shipped defaults */ });
    }

    /**
     * Flips one kind: shown at once, saved server-side, and the next lookup runs with the new choice.
     * Saves are serialized (oconeco-ui#174): one PUT in flight at a time, and toggles made meanwhile collapse into
     * one follow-up PUT of the latest full state, so the server's last write is always the newest choice.
     */
    function toggleSearchIn(key) {
        if (searchInList) {
            changeSearchIn(searchInFlip(searchInList, key));
        }
    }

    /** All / None / Invert: one click is one change and so one save (oconeco-ui#412). */
    function bulkSearchIn(action) {
        if (searchInList) {
            changeSearchIn(searchInBulk(searchInList, action));
        }
    }

    function changeSearchIn(next) {
        if (!searchInList || searchInLocked) {
            return;
        }
        if (!searchInSaving) {
            searchInConfirmed = searchInList; // what the server holds right now: where a failed save puts the row back
        }
        searchInList = next;
        searchInDirty = true;
        syncSearchIn();
        if (isOpen && currentMode === 'command') {
            recomputeScreens(); // Pages and Web need no server round trip; the other kinds follow once the save lands
        }
        if (!searchInSaving) {
            flushSearchIn();
        }
    }

    /** Sends the current choice; when the answer lands, sends again if the choice moved meanwhile. */
    function flushSearchIn() {
        searchInSaving = true;
        searchInDirty = false;
        var headers = csrfHeaders();
        headers['Content-Type'] = 'application/json';
        headers['Accept'] = 'application/json';
        fetch(SEARCH_IN_URL, { method: 'PUT', credentials: 'same-origin', headers: headers, body: JSON.stringify(searchInBody(searchInList)) })
            .then(function (response) {
                if (response.status === 403) {
                    searchInLocked = true; // a GUEST: the choice cannot be saved, so put it back and say why
                    searchInDirty = false;
                    searchInList = searchInConfirmed;
                    syncSearchIn();
                    if (isOpen && currentMode === 'command') {
                        recomputeScreens(); // the optimistic change emptied the screens: score them again for the restored choice
                    }
                    return null;
                }
                if (!response.ok) {
                    throw new Error('palette-types PUT ' + response.status);
                }
                return response.json();
            })
            .then(function (body) {
                if (!body) {
                    return; // refused
                }
                var list = searchInOptions(body);
                if (list.length > 0) {
                    searchInConfirmed = list;
                }
                if (searchInDirty) {
                    return; // a newer choice is waiting: its answer is the one that counts
                }
                if (list.length > 0) {
                    searchInList = list;
                    syncSearchIn();
                }
                if (isOpen && currentMode === 'command' && input.value.trim() !== '') {
                    recomputeCommandResults(); // the next lookup, no reload
                }
            })
            .catch(function () {
                if (searchInDirty) {
                    return; // the newer full state is sent next and supersedes this failed one
                }
                searchInList = searchInConfirmed; // not saved: show what the server still has
                syncSearchIn();
                if (isOpen && currentMode === 'command') {
                    recomputeScreens(); // the optimistic change emptied the screens: score them again for the restored choice
                }
                searchInRow.querySelector('[data-search-in-note]').textContent = 'Could not save. Try again.';
            })
            .then(function () {
                searchInSaving = false;
                if (searchInDirty && !searchInLocked) {
                    flushSearchIn();
                }
            });
    }

    /** Moves focus to the first Search-in toggle (keymap action omnibar.search-in, Alt+Down). */
    function focusSearchIn() {
        if (!searchInVisible()) {
            return;
        }
        var first = searchInRow.querySelector('[data-search-in-kinds] button:not([disabled]):not([hidden])') || searchInRow.querySelector('button:not([disabled])');
        if (first) {
            first.focus();
        }
    }

    function showHeuresis() {
        heuresisReturnFocus = document.activeElement === heuresisLauncher ? heuresisLauncher
            : (document.activeElement && document.activeElement !== document.body ? document.activeElement : null);
        placeHeuresis();
        if (!heuresisDialog.open) {
            heuresisDialog.show();
        }
        heuresisLauncher.setAttribute('aria-expanded', 'true');
        syncHeuresisTabs();
        loadSearchIn();
    }

    function hideHeuresis() {
        var hadFocus = heuresisDialog.contains(document.activeElement);
        if (heuresisDialog.open) {
            heuresisDialog.close();
        }
        heuresisLauncher.setAttribute('aria-expanded', 'false');
        if (hadFocus && heuresisReturnFocus && heuresisReturnFocus.isConnected) {
            heuresisReturnFocus.focus();
        }
        heuresisReturnFocus = null;
    }

    // --- Ask panel (issue #2302) ---

    // Markdown on/off for Ask answers (oconeco-ui#249): saved on the heuresis panel as `askMarkdown`; default on.
    function askMarkdownOn() {
        if (typeof heuresisSaved === 'object' && heuresisSaved && typeof heuresisSaved.askMarkdown === 'boolean') {
            return heuresisSaved.askMarkdown;
        }
        return metaContent('oconeco-ask-markdown') !== 'off';
    }

    function askShowAnswer(el, raw) {
        if (window.OconecoMarkdown) {
            window.OconecoMarkdown.show(el, raw, askMarkdownOn());
        } else {
            el.textContent = raw; // markdown-lite.js not loaded: plain text, as before
        }
    }

    /** A finished answer (done, stopped or dropped) is shown as markdown; while streaming it was plain text. */
    function askFinishAnswer() {
        if (askAnswerEl && askAnswerEl.oconecoRaw) {
            askShowAnswer(askAnswerEl, askAnswerEl.oconecoRaw);
        }
    }

    function syncAskMarkdownBtn() {
        if (!askMdBtn) {
            return;
        }
        var on = askMarkdownOn();
        askMdBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        askMdBtn.textContent = on ? 'Markdown: on' : 'Markdown: off';
    }

    function toggleAskMarkdown() {
        heuresisSave('askMarkdown', !askMarkdownOn());
        syncAskMarkdownBtn();
        if (askLog) {
            askLog.querySelectorAll('[data-ask-answer]').forEach(function (el) {
                if (el.oconecoRaw !== undefined && el !== askStreamingEl()) {
                    askShowAnswer(el, el.oconecoRaw);
                }
            });
        }
    }

    function askStreamingEl() {
        return askSource ? askAnswerEl : null;
    }

    var ASK_BTN_CLASS = 'shrink-0 text-xs font-medium px-2 py-1 rounded-sm border border-line-strong text-ink hover:bg-surface-2';

    function buildAskPanel() {
        var panel = document.createElement('aside');
        panel.id = 'omnibar-ask-panel';
        panel.setAttribute('role', 'complementary');
        panel.setAttribute('aria-label', 'Ask');
        panel.className = 'hidden fixed top-11 bottom-0 right-0 z-50 w-full sm:w-96 flex flex-col bg-surface border-l border-line-strong shadow-2xl';

        var head = document.createElement('div');
        head.className = 'flex flex-wrap items-center gap-2 px-3 py-2 border-b border-line-strong';
        var title = document.createElement('span');
        title.className = 'text-sm font-medium text-ink';
        title.textContent = MODE_META.ask.icon + ' Ask';
        askDiscoverLink = document.createElement('a');
        askDiscoverLink.className = 'ml-auto text-xs text-accent hover:underline';
        askDiscoverLink.textContent = 'Open in Discover →';
        askDiscoverLink.href = '/discover';
        var close = document.createElement('button');
        close.type = 'button';
        close.setAttribute('aria-label', 'Close the Ask panel (Esc)');
        close.title = 'Close (Esc)';
        close.className = 'text-ink-muted hover:text-ink px-1';
        close.textContent = '×';
        close.addEventListener('click', closeAskPanel);
        head.appendChild(title);
        head.appendChild(askDiscoverLink);
        askMdBtn = document.createElement('button');
        askMdBtn.type = 'button';
        askMdBtn.id = 'omnibar-ask-markdown';
        askMdBtn.className = ASK_BTN_CLASS;
        askMdBtn.setAttribute('aria-label', 'Show answers as formatted markdown or as plain text');
        askMdBtn.addEventListener('click', toggleAskMarkdown);
        syncAskMarkdownBtn();
        askDiscoverLink.classList.remove('ml-auto');
        askMdBtn.classList.add('ml-auto');
        head.appendChild(askMdBtn);
        if (askPageTemplate()) {
            askFullPageBtn = document.createElement('button');
            askFullPageBtn.type = 'button';
            askFullPageBtn.id = 'omnibar-ask-fullpage';
            askFullPageBtn.className = ASK_BTN_CLASS;
            askFullPageBtn.textContent = 'Full page';
            askFullPageBtn.setAttribute('aria-label', 'Full page: open this conversation as a page');
            askFullPageBtn.setAttribute('data-hover-card-trigger', 'omnibar-ask-fullpage-card'); // a hover card, never title= (policy section 5)
            askFullPageBtn.addEventListener('click', handOverToAskPage);
            head.appendChild(askFullPageBtn);
        }
        head.appendChild(close);

        askScopeEl = document.createElement('div');
        askScopeEl.id = 'omnibar-ask-scope';
        askScopeEl.setAttribute('data-ask-scope', '');
        askScopeEl.className = 'hidden px-3 py-1 border-b border-line-strong bg-surface-2 text-xs text-ink-muted flex items-center gap-1';

        askLog = document.createElement('div');
        askLog.setAttribute('role', 'log');
        askLog.setAttribute('aria-live', 'polite');
        askLog.className = 'flex-1 overflow-y-auto px-3 py-2 space-y-3 text-sm text-ink';

        // The working indicator sits at the top of the answer area (oconeco-ui#204), not under it.
        askWorkEl = document.createElement('div');
        askWorkEl.id = 'ask-working';
        if (window.OconecoWorking) {
            askWork = window.OconecoWorking.mount(askWorkEl, { onStop: stopAskAnswer });
        }

        var form = document.createElement('form');
        form.className = 'border-t border-line-strong p-2 flex items-end gap-2';
        // A single-line input inside the form: Enter submits natively, so no raw keydown listener is needed.
        askInput = document.createElement('input');
        askInput.type = 'text';
        askInput.autocomplete = 'off';
        askInput.placeholder = 'Follow-up question…';
        askInput.setAttribute('aria-label', 'Follow-up question');
        askInput.className = 'flex-1 min-w-0 text-sm text-ink bg-surface border border-line-strong rounded-sm px-2 py-1';
        askSendBtn = document.createElement('button');
        askSendBtn.type = 'submit';
        askSendBtn.className = ASK_BTN_CLASS;
        askSendBtn.textContent = 'Send';
        form.appendChild(askInput);
        form.appendChild(askSendBtn);
        form.addEventListener('submit', function (event) {
            event.preventDefault();
            sendAskFollowUp();
        });

        panel.appendChild(head);
        panel.appendChild(askScopeEl);
        panel.appendChild(askWorkEl);
        panel.appendChild(askLog);
        panel.appendChild(form);
        if (askFullPageBtn) {
            var card = document.createElement('div');
            card.id = 'omnibar-ask-fullpage-card';
            card.className = 'hidden fixed z-50 rounded-md border border-line-strong bg-surface px-2 py-1 text-xs shadow-lg';
            card.setAttribute('popover', 'auto');
            card.setAttribute('role', 'tooltip');
            card.textContent = 'Open this conversation as a page';
            panel.appendChild(card);
        }
        document.body.appendChild(panel);
        askPanel = panel;
        // hover-card.js binds triggers when htmx loads new content (its onLoad hook): announce the panel the same way.
        document.body.dispatchEvent(new CustomEvent('htmx:load', { detail: { elt: panel } }));
    }

    function isAskPanelOpen() {
        return !!askPanel && !askPanel.classList.contains('hidden');
    }

    function setAskBusy(busy) {
        askBusy = busy;
        if (askSendBtn) {
            askSendBtn.disabled = busy;
        }
        if (askInput) {
            askInput.disabled = busy;
        }
    }

    /** Starts the working line for a new wait (a question or a follow-up). */
    function askWorkStart(text) {
        if (askWork) {
            askWork.start(text);
        }
    }

    /** A new step (or the same step again: any event counts as a sign of life). `d.step` / `d.maxSteps` give n of N when sent. */
    function askWorkStep(text, d) {
        if (!askWork) {
            return;
        }
        var count = d && typeof d.step === 'number' ? { n: d.step, of: typeof d.maxSteps === 'number' ? d.maxSteps : 0 } : null;
        if (askWork.state !== 'running') {
            askWork.start(text);
        } else {
            askWork.step(text, count);
        }
    }

    function askWorkEnd() {
        if (askWork) {
            askWork.hide();
        }
    }

    /** Stop (button or Esc): drops the stream and frees the panel. The server is not told, so it may still finish the answer. */
    function stopAskAnswer() {
        askStoppedRun = askRun; // also covers a Stop during the POST, before any stream exists
        closeAskStream();
        askFinishAnswer();
        askWorkEnd();
        setAskBusy(false);
        addAskNote('Stopped. Send a follow-up when you are ready.');
        if (isAskPanelOpen() && askInput) {
            askInput.focus();
        }
    }

    /** Esc in the Ask panel: stops a running answer first, closes the panel when nothing is running. */
    function onAskEscape() {
        if (askWork && askWork.canStop()) {
            askWork.stop();
            // keymap.js pops the layer before calling us; the panel is still open, so it keeps its Esc
            if (window.keymap) {
                window.keymap.pushLayer('omnibar-ask-panel', onAskEscape);
            }
            return;
        }
        closeAskPanel();
    }

    function addAskTurn(userText) {
        var q = document.createElement('div');
        q.className = 'ml-6 rounded-sm bg-surface-2 px-2 py-1 text-ink whitespace-pre-wrap break-words';
        q.textContent = userText;
        askAnswerEl = document.createElement('div');
        askAnswerEl.className = 'text-ink whitespace-pre-wrap break-words';
        askAnswerEl.setAttribute('data-ask-answer', '');
        askLog.appendChild(q);
        askLog.appendChild(askAnswerEl);
        askLog.scrollTop = askLog.scrollHeight;
    }

    function addAskNote(text) {
        var note = document.createElement('div');
        note.className = 'text-xs text-ink-muted';
        note.textContent = text;
        askLog.appendChild(note);
        askLog.scrollTop = askLog.scrollHeight;
    }

    function closeAskStream() {
        if (askSource) {
            askSource.close();
            askSource = null;
        }
    }

    function closeAskPanel() {
        if (!isAskPanelOpen()) {
            return;
        }
        askPanel.classList.add('hidden');
        askHandOverPending = false; // closing the panel cancels a "Full page" still waiting for its session id
        if (askFullPageBtn) {
            askFullPageBtn.disabled = false;
        }
        // Esc goes through the shared registry's layer stack (keymap.js), never a raw keydown listener.
        if (window.keymap) {
            window.keymap.popLayer('omnibar-ask-panel');
        }
        if (input) {
            input.focus();
        }
        // The stream and the session are kept: an answer still arriving lands in the (hidden) log.
    }

    /**
     * Undoes everything Ask sets before it navigates away: the progress cursor, a pending hand-over, the panel's busy
     * state and working indicator, and a disabled Full page button. Called before each navigation (so a cancelled one
     * leaves nothing stuck) and on a bfcache restore (Back from the Ask page), where the old page comes back as it was left.
     */
    function resetAskNavigationState() {
        if (document.body) {
            document.body.style.cursor = '';
        }
        askHandOverPending = false;
        closeAskStream();
        setAskBusy(false);
        askWorkEnd();
        if (askFullPageBtn) {
            askFullPageBtn.disabled = askSessionId === null; // no session, nothing to hand over
        }
    }

    /** A restored panel must not show a cut-off answer as if it were complete: say where the rest went. */
    function noteAnswerInterrupted(movedToPage) {
        var url = askSessionId !== null ? askPageUrl(askSessionId) : null;
        var note = document.createElement('div');
        note.className = 'text-xs text-ink-muted';
        note.setAttribute('data-ask-interrupted', '');
        note.appendChild(document.createTextNode(movedToPage
            ? 'Answer interrupted: it moved to the full page. '
            : 'Answer interrupted: the page was left while it was still streaming. '));
        if (url) {
            var link = document.createElement('a');
            link.href = url;
            link.className = 'underline';
            link.textContent = 'Open it';
            note.appendChild(link);
        }
        askLog.appendChild(note);
        askLog.scrollTop = askLog.scrollHeight;
    }

    window.addEventListener('pageshow', function (event) {
        if (event.persisted) {
            // Full page clears the busy flag before leaving (askMovedMidAnswer remembers it); any other route
            // (a link, the address bar) leaves askBusy set, so a still-busy panel was cut off too (oconeco-ui#240).
            var movedToPage = askMovedMidAnswer;
            var interrupted = movedToPage || askBusy;
            askMovedMidAnswer = false;
            resetAskNavigationState();
            if (interrupted && askLog) {
                noteAnswerInterrupted(movedToPage);
            }
        }
    });

    function showAskPanel() {
        if (!askPanel) {
            buildAskPanel();
        }
        askPanel.classList.remove('hidden');
        if (window.keymap) {
            window.keymap.pushLayer('omnibar-ask-panel', onAskEscape);
        }
    }

    /** Handles one answer's SSE stream until `done`; a dropped connection is reported, never silently retried. */
    function streamAnswer(sessionId) {
        closeAskStream();
        if (typeof EventSource === 'undefined') {
            addAskNote('This browser cannot stream answers.');
            setAskBusy(false);
            return;
        }
        var source = new EventSource(AGENT_ENDPOINT + '/' + sessionId + '/events', { withCredentials: true });
        askSource = source;
        var answered = false;
        function onJson(handler) {
            return function (event) {
                try {
                    handler(JSON.parse(event.data));
                } catch (e) {
                    /* a malformed frame is skipped */
                }
            };
        }
        source.addEventListener('status', onJson(function (d) { askWorkStep(d.message === 'connected' ? 'Thinking' : d.message, d); }));
        source.addEventListener('tool_call', onJson(function (d) { askWorkStep('Looking things up (' + d.toolName + ')', d); }));
        // A (re)connect replays the answer from its first token (the Ask page contract): start the answer node over.
        source.addEventListener('open', function () { if (askAnswerEl && askPageTemplate()) { askAnswerEl.textContent = ''; askAnswerEl.oconecoRaw = ''; } }); // only apps with an Ask page have the replay contract
        source.addEventListener('token', onJson(function (d) {
            if (!answered && askWork) {
                askWorkStep('Writing the answer', null);
            } else if (askWork) {
                askWork.beat();
            }
            answered = true;
            if (askAnswerEl) {
                if (window.OconecoMarkdown) {
                    window.OconecoMarkdown.stream(askAnswerEl, d.content);
                } else {
                    askAnswerEl.textContent += d.content;
                }
                askLog.scrollTop = askLog.scrollHeight;
            }
        }));
        source.addEventListener('error', onJson(function (d) {
            if (d && d.message) {
                addAskNote('The answer failed: ' + d.message);
            }
        }));
        source.addEventListener('done', onJson(function (d) {
            closeAskStream();
            askFinishAnswer();
            askWorkEnd();
            setAskBusy(false);
            if (d && d.answeredAtCap) {
                addAskNote('Stopped searching at the step limit and answered from what was found.');
            }
            if (!answered && d && d.status !== 'ERROR') {
                addAskNote('No answer came back.');
            }
            if (isAskPanelOpen() && askInput) {
                askInput.focus();
            }
        }));
        // EventSource fires a bare 'error' (no data) on a dropped connection and would reconnect forever.
        source.onerror = function () {
            if (askSource === source && source.readyState === 2) {
                closeAskStream();
                askFinishAnswer();
                askWorkEnd();
                setAskBusy(false);
                addAskNote('The connection dropped. Send a follow-up to try again.');
            }
        };
    }

    function currentForumNames() {
        var names = Object.assign({}, forumLabelsById);
        var ds = document.body ? document.body.dataset : null;
        if (ds) {
            var fid = searchScope(ds).forumId;
            var bodyName = (ds.forumName || ds.forumLabel || '').trim();
            if (fid && bodyName) {
                names[fid] = bodyName;
            }
        }
        return names;
    }

    function updateAskScope(payload) {
        if (!askScopeEl) {
            return;
        }
        var label = askScopeLabel(payload, currentForumNames());
        if (!label) {
            askScopeEl.textContent = '';
            askScopeEl.classList.add('hidden');
            return;
        }
        askScopeEl.textContent = '';
        var prefix = document.createElement('span');
        prefix.textContent = payload && payload.noTools === true ? 'Mode:' : 'Scope:';
        var value = document.createElement('span');
        value.className = 'font-medium text-ink';
        value.setAttribute('data-ask-scope-label', '');
        value.textContent = label;
        askScopeEl.appendChild(prefix);
        askScopeEl.appendChild(value);
        askScopeEl.classList.remove('hidden');
    }

    function addAskForumForbiddenNote(message, query) {
        var note = document.createElement('div');
        note.className = 'text-xs text-ink-muted flex flex-wrap items-center gap-2';
        note.setAttribute('data-ask-forum-forbidden', '');
        var text = document.createElement('span');
        text.className = 'text-bad';
        text.textContent = message;
        note.appendChild(text);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = ASK_BTN_CLASS;
        btn.setAttribute('data-ask-retry-all-forums', '');
        btn.textContent = 'Ask all forums';
        btn.addEventListener('click', function () {
            btn.disabled = true;
            forumPickerSelected = [];
            syncModeMenu();
            openAskPanel(query);
        });
        note.appendChild(btn);
        askLog.appendChild(note);
        askLog.scrollTop = askLog.scrollHeight;
    }

    function askFailureText(response) {
        if (response.status === 503) {
            return 'Ask is not switched on for this server.';
        }
        if (response.status === 401) {
            noteFailure(AGENT_ENDPOINT, 401);
            return 'You’ve been signed out. Sign in again to ask questions.';
        }
        if (response.status === 403) {
            return 'Sign in with a full account to ask questions.';
        }
        if (response.status === 429) {
            return 'Too many questions just now. Try again later.';
        }
        if (response.status === 409) {
            return 'The previous answer is still running.';
        }
        return 'Ask failed (' + response.status + ').';
    }

    function askFailureError(response, payload) {
        // The server answers "no access to this forum" and "limited/guest account" with the same 403 and no error code (issue #359), so one message covers both.
        if (response.status === 403 && payload && payload.forumId) {
            var target = askScopeLabel(payload, currentForumNames()) || ('Forum #' + payload.forumId);
            var forumErr = new Error('You can’t ask in ' + target + '. You may need access to it, or a full account.');
            forumErr.status = 403;
            forumErr.offerAllForums = true;
            return forumErr;
        }
        var err = new Error(askFailureText(response));
        err.status = response.status;
        err.offerAllForums = false;
        return err;
    }

    function postJson(url, payload) {
        return fetch(url, {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json', 'Accept': 'application/json' }, csrfHeaders()),
            credentials: 'same-origin',
            body: JSON.stringify(payload)
        });
    }

    /** Moves the panel's session to the Ask page: no new question, the page re-attaches to the same session. */
    function handOverToAskPage() {
        if (!askPageTemplate()) {
            return;
        }
        if (askSessionId === null) {
            askHandOverPending = true; // the session is still being created: go as soon as it has an id
            if (askFullPageBtn) {
                askFullPageBtn.disabled = true;
            }
            return;
        }
        askMovedMidAnswer = askBusy; // still streaming: a restore must say the answer was cut off
        resetAskNavigationState(); // the panel keeps no live state behind us; a cancelled navigation leaves it idle
        window.location.assign(askPageUrl(askSessionId));
    }

    function askPayload(query, noToolsOverride) {
        var noTools = typeof noToolsOverride === 'boolean' ? noToolsOverride : askGeneralMode;
        return buildAskBody(
            query,
            askContext(document.body ? document.body.dataset : null, window.location.pathname),
            noTools ? null : forumPickerSelected,
            noTools
        );
    }

    /** Page mode: creates the session, then lands on its page, where the answer streams. A failure falls back to the panel to say why. */
    function startAskOnPage(query, noToolsOverride) {
        closeOmnibar();
        var payload = askPayload(query, noToolsOverride);
        var body = document.body;
        if (body) {
            body.style.cursor = 'progress';
        }
        postJson(AGENT_ENDPOINT, payload)
            .then(function (response) {
                if (!response.ok) {
                    throw askFailureError(response, payload);
                }
                return response.json();
            })
            .then(function (created) {
                if (body) { body.style.cursor = ''; } // cleared first, so Back (bfcache) or a cancelled navigation never shows a stuck cursor
                closeAskPanel();
                window.location.assign(askPageUrl(created.sessionId));
            })
            .catch(function (e) {
                if (body) {
                    body.style.cursor = '';
                }
                if (isNetworkFetchError(e)) {
                    noteFailure(AGENT_ENDPOINT, 0);
                }
                showAskPanel();
                askSessionId = null;
                askLog.innerHTML = '';
                updateAskScope(payload);
                askDiscoverLink.href = discoverAskUrl(query, payload.allForums ? payload.pageContext : searchScope(document.body ? document.body.dataset : null), payload.noTools === true);
                if (askFullPageBtn) {
                    askFullPageBtn.disabled = true; // nothing to hand over: the session was never created
                }
                addAskTurn(query);
                setAskBusy(false);
                if (e && e.offerAllForums) {
                    addAskForumForbiddenNote(e.message, query);
                } else {
                    addAskNote(askErrorText(e));
                }
            });
    }

    /** A new question: starts a new agent session, with the page context, and streams its answer. */
    function openAskPanel(query, noToolsOverride) {
        query = String(query || '').trim();
        if (query === '' || !askAvailable()) {
            return;
        }
        if (askOpensOnPage()) {
            startAskOnPage(query, noToolsOverride);
            return;
        }
        closeOmnibar();
        closeAskStream();
        showAskPanel();
        var payload = askPayload(query, noToolsOverride);
        askSessionId = null;
        askStarting = true;
        var run = ++askRun;
        askHandOverPending = false;
        if (askFullPageBtn) {
            askFullPageBtn.disabled = false;
        }
        askLastQuery = query;
        askLog.innerHTML = '';
        updateAskScope(payload);
        askDiscoverLink.href = discoverAskUrl(query, payload.allForums ? payload.pageContext : searchScope(document.body ? document.body.dataset : null), payload.noTools === true);
        addAskTurn(query);
        setAskBusy(true);
        askWorkStart('Starting');
        postJson(AGENT_ENDPOINT, payload)
            .then(function (response) {
                if (!response.ok) {
                    throw askFailureError(response, payload);
                }
                return response.json();
            })
            .then(function (created) {
                if (run !== askRun) {
                    return; // a newer question owns the panel now
                }
                var serverForumName = created && (created.forumName || created.forumLabel);
                if (payload.forumId && typeof serverForumName === 'string' && serverForumName.trim() !== '') {
                    forumLabelsById[payload.forumId] = serverForumName.trim();
                    updateAskScope(payload);
                }
                askSessionId = created.sessionId; // kept even after Stop, so a follow-up continues this session
                if (askStoppedRun === run) {
                    return;
                }
                if (askHandOverPending) {
                    handOverToAskPage();
                    return;
                }
                streamAnswer(askSessionId);
            })
            .catch(function (e) {
                if (run !== askRun) {
                    return; // replaced by a newer question: it owns the panel
                }
                if (isNetworkFetchError(e)) {
                    noteFailure(AGENT_ENDPOINT, 0);
                }
                askHandOverPending = false; // the button stays disabled: there is no session to hand over until the next question
                if (askFullPageBtn) {
                    askFullPageBtn.disabled = true;
                }
                var stopped = askStoppedRun === run;
                if (!stopped) {
                    askWorkEnd();
                    setAskBusy(false);
                }
                // A start that failed after Stop still says why; the panel is already free.
                if (e && e.offerAllForums) {
                    addAskForumForbiddenNote(e.message, query);
                } else {
                    addAskNote(askErrorText(e));
                }
            })
            .finally(function () {
                if (run === askRun) {
                    askStarting = false; // a failed or stopped start must not block the next question
                }
            });
        if (askInput) {
            askInput.value = '';
        }
    }

    /** A follow-up typed in the panel: continues the same agent session. */
    function sendAskFollowUp() {
        var text = askInput ? askInput.value.trim() : '';
        if (text === '' || askBusy) {
            return;
        }
        if (askSessionId === null) {
            if (askStarting) {
                // Stop was pressed while the first question was still being sent: the session id has not come back yet.
                addAskNote('Still starting the last question. Try again in a moment.');
                return;
            }
            // The start failed: there is no session to continue, so this question starts fresh.
            openAskPanel(text);
            return;
        }
        askInput.value = '';
        addAskTurn(text);
        setAskBusy(true);
        var run = ++askRun;
        askWorkStart('Thinking');
        postJson(AGENT_ENDPOINT + '/' + askSessionId + '/messages', { message: text })
            .then(function (response) {
                if (!response.ok) {
                    throw new Error(askFailureText(response));
                }
                if (run !== askRun || askStoppedRun === run) {
                    return; // stopped before the server answered: no stream
                }
                streamAnswer(askSessionId);
            })
            .catch(function (e) {
                if (run !== askRun || askStoppedRun === run) {
                    return;
                }
                if (isNetworkFetchError(e)) {
                    noteFailure(AGENT_ENDPOINT, 0);
                }
                askWorkEnd();
                setAskBusy(false);
                addAskNote(askErrorText(e));
            });
    }

    /**
     * Opens the always-visible inline omnibar's results popover. Already open: re-applies the
     * requested mode/frozen state and refocuses instead of resetting the typed query -- a caller
     * that wants an actual toggle-closed (Ctrl-K/Ctrl-J while open) checks `isOpen` itself and calls
     * [closeOmnibar] directly rather than going through here.
     *
     * `opts.preserveQuery` is what a reopen-on-interaction caller passes (typing, a click on the
     * input, an explicit ArrowDown, or the mode chip): the input already holds whatever was typed
     * before the list closed, and resetting it to '' here would throw that keystroke away the
     * moment the list reopens (self-review, issue #1350). A fresh open from a shortcut or trigger
     * button omits it, since there the input is guaranteed empty already.
     */
    function openOmnibar(opts) {
        opts = opts || {};
        var mode = !isModeAllowed(opts.mode) ? 'command' : opts.mode;
        var isFrozen = !!opts.frozen;
        var hasPrefill = typeof opts.prefill === 'string';
        if (!opts.preserveQuery || mode !== 'ask' || !isFrozen) {
            forumPickerSelected = null;
        }
        // The tab's row filter: given by the caller, kept by a reopen that keeps the query, else cleared.
        var only = 'only' in opts ? (opts.only || null) : (opts.preserveQuery ? heuresisOnly : null);
        if ('web' in opts) {
            setWebOnly(!!opts.web); // a Heuresis tab: Web on, every other tab off
        } else if (!isOpen && !opts.preserveQuery) {
            setWebOnly(false); // a fresh open from any other entry point never inherits a stale Web flag
        }
        if (isOpen) {
            setMode(mode, isFrozen, opts.prefill);
            setHeuresisOnly(only);
            input.focus();
            return;
        }
        isOpen = true;
        if (window.keymap) {
            window.keymap.pushLayer('omnibar', closeOmnibar);
        }
        currentMode = mode;
        frozen = isFrozen;
        heuresisOnly = only;
        if (heuresisOn) {
            showHeuresis();
        } else {
            overlay.classList.remove('hidden');
        }
        input.setAttribute('aria-expanded', 'true');
        updateModeChip();
        if (hasPrefill) {
            applyPrefill(opts.prefill);
        } else if (!opts.preserveQuery) {
            input.value = '';
        }
        screenResults = [];
        recordResults = [];
        recordsStatus = 'idle';
        currentResults = [];
        activeIndex = -1;
        autoActive = true;
        if (currentMode === 'recent') {
            fetchRecentTab();
        } else if (opts.preserveQuery || hasPrefill) {
            processQueryChange();
        } else {
            renderResults();
        }
        input.focus();

        // Always fetched regardless of the opening mode: a user who opens Ask/Search first (Ctrl-J,
        // `#`/`?`, the header button) and then switches to Command (Tab, `>`) needs the payload
        // already in flight, not missing -- Command mode would otherwise render an empty list until
        // the *next* open (self-review, issue #1350).
        Promise.all([loadPayload(), loadRecent()]).then(function (loaded) {
            recentEntryIds = loaded[1] || [];
            if (isOpen && currentMode === 'command') {
                recomputeCommandResults(input.value.trim() !== '');
            } else if (isOpen && contentRecordsApply() && recordsStatus === 'idle' && input.value.trim().length >= ENTITY_MIN_CHARS) {
                // Saved Content tab opened on a cold cache: typing before /api/nav/palette resolved ran
                // scheduleSearch while entityJumpEnabled was still false, so start the records lookup now.
                scheduleRecords(input.value.trim());
            }
        });
    }

    function closeOmnibar() {
        if (!isOpen) {
            return;
        }
        isOpen = false;
        resetListHold(); // a press cut short by closing must not leave the list held after reopening (oconeco-ui#439)
        if (window.keymap) {
            window.keymap.popLayer('omnibar');
        }
        cancelRecordRequest(); // Esc/close also aborts the in-flight record request (design 4.6)
        setFailureLive(''); // a screen reader must not find the old error on the page after the palette closed (oconeco-ui#443)
        cancelSearch(); // ... and the pending or in-flight search (issue #2150)
        resetAllExtras();
        cancelRecentTab();
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
        if (heuresisOn) {
            hideHeuresis();
        } else {
            overlay.classList.add('hidden');
        }
    }

    // htmx.onLoad fires once for document.body on initial load, then again for each
    // swapped-in fragment (issue #1065); the palette's markup is static chrome in
    // layouts/main.html and never swapped, so the `el !== document.body` guard keeps this
    // running exactly once, as it did under DOMContentLoaded. issue #1090: "htmx:load" can
    // itself fire more than once for document.body (htmx's own native one-time dispatch,
    // plus layouts/main.html's late re-trigger needed for an HtmlUnit test-harness timing
    // gap), so a second `initialized` guard is needed too -- otherwise a second firing would
    // stack a second trigger-click/overlay-click/input/keydown listener on the same elements.
    var paletteInitialized = false;
    htmx.onLoad(function (el) {
        if (el !== document.body || paletteInitialized) {
            return;
        }
        paletteInitialized = true;

        overlay = document.getElementById('command-palette-overlay');
        input = document.getElementById('command-palette-input');
        resultsList = document.getElementById('command-palette-results');
        if (resultsList) {
            watchListPress();
        }
        emptyState = document.getElementById('command-palette-empty');
        statusEl = document.getElementById('command-palette-status');
        modeChip = document.getElementById('command-palette-mode-chip');
        modeLive = document.getElementById('command-palette-mode-live');
        // Screen readers often skip a live region that appears together with its text, so the failure is spoken
        // through this one element that is in the page from the start; the visible list line carries no role (oconeco-ui#432).
        failureLive = document.getElementById('command-palette-failure-live');
        if (!failureLive && overlay && overlay.parentNode) {
            failureLive = document.createElement('p');
            failureLive.id = 'command-palette-failure-live';
            failureLive.className = 'sr-only';
            failureLive.setAttribute('role', 'status');
            failureLive.setAttribute('aria-live', 'polite');
            failureLive.setAttribute('aria-atomic', 'true');
            overlay.parentNode.insertBefore(failureLive, overlay);
        }
        anchorEl = document.getElementById('command-palette-anchor');
        if (!overlay || !input || !resultsList || !emptyState) {
            return;
        }

        // Opt-in modes and the per-app cache key come from the input's own attributes (see the file header).
        features = parseFeatures(input.getAttribute('data-omnibar-features'));
        MODE_ORDER = enabledModes(features);
        PREFIX_MODES = enabledPrefixes(features);
        storageKey = input.getAttribute('data-omnibar-storage-key') || DEFAULT_STORAGE_KEY;
        recentTabUrl = input.getAttribute('data-recent-url') || DEFAULT_RECENT_TAB_URL;

        resumeEntry = buildResumeEntry();
        autoPlaceholder = input.getAttribute('placeholder');
        modeMenu = document.getElementById('command-palette-mode-menu');
        if (modeMenu && features.ask) {
            var askAllItem = modeMenu.querySelector('[data-omnibar-mode="ask-all"]');
            if (askAllItem) {
                askAllItem.removeAttribute('disabled');
                askAllItem.removeAttribute('aria-disabled');
                // Same role as the sibling radio entries, so aria-checked is valid on it.
                askAllItem.setAttribute('role', 'menuitemradio');
                if (askAllItem.getAttribute('title')) {
                    askAllItem.removeAttribute('title');
                }
                Array.prototype.slice.call(askAllItem.querySelectorAll('span')).forEach(function (span) {
                    if (span.textContent.toLowerCase().indexOf('coming soon') !== -1) {
                        span.remove();
                    }
                });
            }
        }
        heuresisOn = features.heuresis;
        if (heuresisOn) {
            // The header chip and its mode menu give way to the dialog's tab strip.
            if (modeChip) {
                modeChip.hidden = true;
            }
            modeChip = null;
            modeMenu = null;
            buildHeuresis(); // from here on `input` is the dialog's own input
        }
        updateModeChip();

        // Both the header trigger and the sidebar command button (issue #1099) share this
        // attribute and open the one omnibar identically, frozen to Command mode; there is no
        // second search engine. Delegated on document rather than bound per-element: the sidebar
        // button lives inside #sidebar-nav-region, which the Focused/Complete toggle replaces
        // wholesale via hx-swap="outerHTML" (issue #875) -- a direct listener on the old node
        // would be thrown away with it, and htmx.onLoad's one-time `paletteInitialized` guard
        // above means nothing would ever re-bind it (self-review, issue #1099).
        document.addEventListener('click', function (event) {
            var trigger = event.target.closest('[data-command-palette-trigger]');
            if (!trigger) {
                return;
            }
            var requestedTab = heuresisOn ? trigger.getAttribute('data-heuresis-tab') : null;
            if (requestedTab) {
                var validTab = heuresisTabs(features).filter(function (t) { return t.id === requestedTab; })[0];
                if (validTab) {
                    chooseHeuresisTab(validTab.id);
                    input.focus();
                    return;
                }
            }
            openOmnibar({ mode: 'command', frozen: true });
        });

        // The omnibar is always visible now, not a backdrop-covered modal (issue #1350): a click
        // anywhere outside its anchor closes it, same as Esc, except for the trigger buttons
        // above -- those are handled by the listener above regardless of click order.
        document.addEventListener('click', function (event) {
            if (!isOpen) {
                return;
            }
            if (event.target && event.target.isConnected === false) {
                return; // a row the palette itself re-drew in its own click handler (Load more): not an outside click
            }
            if (anchorEl && anchorEl.contains(event.target)) {
                return;
            }
            if (heuresisDialog && heuresisDialog.contains(event.target)) {
                return;
            }
            if (modeMenu && modeMenu.contains(event.target)) {
                return;
            }
            if (forumPicker && forumPicker.el.contains(event.target)) {
                return;
            }
            if (event.target.closest && event.target.closest('[data-command-palette-trigger]')) {
                return;
            }
            closeOmnibar();
        });

        // A click on the always-visible input opens or reopens it, keeping whatever mode/query it
        // already had. This is deliberately bound to 'click', not 'focus': opening on plain focus
        // would make Tab-ing through the header open the list and then trap the very next Tab as a
        // mode-cycle instead of moving on, on every page (self-review, issue #1350). openOmnibar's
        // own input.focus() call fires a 'focus' event, never 'click', so there is no re-entry here.
        input.addEventListener('click', function () {
            if (!isOpen) {
                openOmnibar({ mode: currentMode, frozen: frozen, preserveQuery: true });
            }
        });

        if (MODE_ORDER.length === 1) {
            // Command only: there is nothing to switch to, so the chip (if the markup has one) is a plain label.
            modeMenu = null;
        } else if (modeChip && modeMenu && typeof modeMenu.showPopover === 'function') {
            // Dropdown chip: the browser opens/closes the popover (Esc and outside click included).
            modeChip.setAttribute('popovertarget', modeMenu.id);
            modeChip.setAttribute('aria-haspopup', 'menu');
            modeMenu.addEventListener('beforetoggle', function (event) {
                if (event.newState === 'open') {
                    placeModeMenu();
                    syncModeMenu();
                }
            });
            modeMenu.addEventListener('click', function (event) {
                var item = event.target.closest('[data-omnibar-mode]');
                if (item && !item.disabled && item.getAttribute('aria-disabled') !== 'true') {
                    chooseMenuMode(item.getAttribute('data-omnibar-mode'));
                }
            });
        } else if (modeChip) {
            modeMenu = null; // no menu markup (or no popover support): the chip cycles, as before
            modeChip.addEventListener('click', cycleMode);
        }
        if ((modeChip || heuresisOn) && features.search) {
            // Web toggle (issue #2303): built here so the header markup in each app stays unchanged.
            // Visible only in Search mode; a button, so Enter/Space work once it has focus.
            webToggle = document.createElement('button');
            webToggle.type = 'button';
            webToggle.id = 'command-palette-web-toggle';
            webToggle.textContent = 'Web';
            webToggle.title = 'Also search the web (Ctrl+Shift+F)';
            if (heuresisOn) {
                heuresisDialog.querySelector('.heuresis-close').insertAdjacentElement('beforebegin', webToggle);
            } else {
                modeChip.insertAdjacentElement('afterend', webToggle);
            }
            webToggle.addEventListener('click', toggleWeb);
            syncWebToggle();
        }

        input.addEventListener('input', handleInput);
        input.addEventListener('keydown', handlePaletteKeydown); // keymap-exempt: omnibar input's own arrows/Enter/Escape while it has focus

        // Ctrl-K/Ctrl-J/`/` via the shared registry (issue #1067, #1350); Escape-to-close while
        // the omnibar is open stays on handlePaletteKeydown above (input-scoped, widget-internal).
        if (window.keymap) {
            window.keymap.register({
                id: 'nav.command-palette',
                scope: 'global',
                keys: ['$mod+K'],
                label: heuresisOn ? 'Open search on the last tab used' : 'Open omnibar in Command mode',
                handler: function (event) {
                    event.preventDefault();
                    // Heuresis: Ctrl+K reopens the last tab used, All the first time (Q3).
                    isOpen ? closeOmnibar() : openOmnibar(heuresisOn ? heuresisTabOpts(heuresisSaved.tab) : { mode: 'command', frozen: true });
                }
            });
            if (features.ask) {
                window.keymap.register({
                    id: 'omnibar.ask',
                    scope: 'global',
                    keys: ['$mod+J'],
                    label: 'Open omnibar in Ask mode',
                    handler: function (event) {
                        event.preventDefault();
                        isOpen ? closeOmnibar() : openOmnibar({ mode: 'ask', frozen: true });
                    }
                });
            }
            if (features.search) {
                window.keymap.register({
                    id: 'omnibar.web-toggle',
                    scope: 'global',
                    keys: ['$mod+Shift+F'],
                    label: heuresisOn ? 'Search content (again: toggle web results)' : 'Omnibar Search mode: toggle web results',
                    handler: function (event) {
                        if (isOpen && currentMode === 'search') {
                            event.preventDefault();
                            toggleWeb();
                        } else if (heuresisOn) {
                            // Heuresis step 2: the key that toggles web on Content also opens Content
                            event.preventDefault();
                            chooseHeuresisTab('content');
                        }
                    }
                });
            }
            window.keymap.register({
                id: 'search.focus-header',
                scope: 'global',
                keys: ['/'],
                label: 'Open the omnibar',
                handler: function (event) {
                    event.preventDefault();
                    openOmnibar({ mode: 'command', frozen: false });
                }
            });

            if (heuresisOn && features.jump) {
                window.keymap.register({
                    id: 'omnibar.search-in',
                    scope: 'global',
                    keys: ['Alt+ArrowDown'],
                    label: 'Jump to the "Search in" kinds while the search is open',
                    allowWhileTyping: true,
                    handler: function (event) {
                        if (searchInVisible()) {
                            event.preventDefault();
                            focusSearchIn();
                        }
                    }
                });
            }

            // Keyboard jump shorthand openers (issue #1364): each opens Command mode frozen with
            // "<letter> " prefilled -- tinykeys' own typing-target guard (keymap.js) already keeps
            // these from firing while an input/textarea/select/contenteditable has focus.
            // Only for an app that opted into "jump": without the record endpoints these would open a dead prefix.
            (features.jump ? SHORTHAND_OPENERS : []).forEach(function (opener) {
                window.keymap.register({
                    id: opener.id,
                    scope: 'global',
                    keys: ['g ' + opener.key],
                    label: opener.label,
                    handler: function (event) {
                        event.preventDefault();
                        openOmnibar({ mode: 'command', frozen: true, prefill: opener.key + ' ', only: heuresisOn ? 'jump' : null });
                    }
                });
            });
        }
    });
})();

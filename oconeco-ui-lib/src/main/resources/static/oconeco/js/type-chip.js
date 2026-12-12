/* Record-kind chips for client code (oconeco-ui#234). The JS twin of oconeco/type-chip.html + RecordKinds:
 * one icon, one `--kind-*` colour pair (themes.css, picked by css/type-chip.css from data-kind) and one label
 * per kind of record. Optional: command-palette.js uses it when it is loaded and draws nothing extra when not.
 *
 *   OconecoTypeChip.resolve(key, aliases)   -> { key, label, family, icon, known }  (never throws; unknown is neutral)
 *   OconecoTypeChip.chip(key, opts)         -> <span class="type-chip"> (or null when the key is not a known kind and
 *                                              opts.neutral is not set). opts: { aliases, bare, iconOnly, label }
 *   OconecoTypeChip.keyOf(obj, aliases)     -> the first present of obj.type / obj.kind / obj.group if it is a known kind, else ''
 *   OconecoTypeChip.KINDS                   -> the map, Places first (a node test keeps it equal to RecordKinds.kt and
 *                                              to the paths in entity-icons.html)
 *
 * `aliases` maps an app's own key to a kind key ({ task: 'item' }); keys are normalized (lower case, runs of
 * non-alphanumerics folded to `_`) the same way as RecordKinds.normalize. `iconOnly` draws just the coloured icon,
 * with the label as sr-only text (add `silent: true` for aria-hidden when the surrounding text already names the kind);
 * without iconOnly the label is visible.
 * The icon markup below is static, trusted text (never server data); labels go in via textContent.
 */
(function (root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) { module.exports = api; }
    if (root) { root.OconecoTypeChip = api; }
})(typeof window !== 'undefined' ? window : null, function () {
    'use strict';

    var SVGNS = 'http://www.w3.org/2000/svg';

    // BEGIN kinds (generated from RecordKinds.kt and entity-icons.html; tests/js/type-chip.test.js checks both)
    var KINDS = {
        forum: { label: 'Forum', family: 'place', icon: '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v10l-4-4h-6a2 2 0 0 1-2-2v-1"/>' },
        corpus: { label: 'Corpus', family: 'place', icon: '<path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/>' },
        topic: { label: 'Topic', family: 'place', icon: '<line x1="4" x2="20" y1="9" y2="9"/><line x1="4" x2="20" y1="15" y2="15"/><line x1="10" x2="8" y1="3" y2="21"/><line x1="16" x2="14" y1="3" y2="21"/>' },
        hierarchy: { label: 'Concept hierarchy', family: 'place', icon: '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"/><path d="M12 12V8"/>' },
        desk: { label: 'Swarm desk', family: 'place', icon: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>' },
        collection: { label: 'Collection', family: 'place', icon: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>' },
        vocabulary: { label: 'Vocabulary', family: 'place', icon: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>' },
        screen: { label: 'Screen', family: 'place', icon: '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>' },
        document: { label: 'Document', family: 'content', icon: '<path d="M20 7h-3a2 2 0 0 1-2-2V2"/><path d="M9 18a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h7l4 4v10a2 2 0 0 1-2 2Z"/><path d="M3 7.6v12.8A1.6 1.6 0 0 0 4.6 22h9.8"/>' },
        question: { label: 'Question', family: 'content', icon: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 1 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>' },
        answer: { label: 'Answer', family: 'content', icon: '<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>' },
        comment: { label: 'Comment', family: 'content', icon: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>' },
        item: { label: 'Item', family: 'content', icon: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>' },
        concept: { label: 'Concept node', family: 'content', icon: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>' },
        term: { label: 'Term', family: 'content', icon: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/>' },
        web: { label: 'Web', family: 'content', icon: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>' },
    };
    // END kinds

    var BUILT_IN_ALIASES = {
        concept_node: 'concept', concept_hierarchy: 'hierarchy', swarm_desk: 'desk', web_result: 'web', documents: 'document', page: 'screen'
    };

    function normalize(key) {
        return String(key == null ? '' : key).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    }

    function resolve(key, aliases) {
        var raw = String(key == null ? '' : key).trim();
        var n = normalize(raw);
        var target = n;
        var folded = null;
        if (aliases && typeof aliases === 'object') {
            Object.keys(aliases).forEach(function (a) {
                if (normalize(a) === n) { folded = aliases[a]; }
            });
        }
        target = folded != null ? normalize(folded) : (BUILT_IN_ALIASES[n] || n);
        if (Object.prototype.hasOwnProperty.call(KINDS, target)) {
            var k = KINDS[target];
            return { key: target, label: k.label, family: k.family, icon: k.icon, known: true };
        }
        return { key: n || 'other', label: raw || 'Other', family: 'neutral', icon: '<circle cx="12" cy="12" r="4" fill="currentColor"/>', known: false };
    }

    function chip(key, opts) {
        opts = opts || {};
        var kind = resolve(key, opts.aliases);
        if (!kind.known && !opts.neutral) { return null; }
        var el = document.createElement('span');
        el.className = 'type-chip' + (opts.bare || opts.iconOnly ? ' type-chip-bare' : '');
        if (kind.known) { el.setAttribute('data-kind', kind.key); }
        el.setAttribute('data-family', kind.family);
        var svg = document.createElementNS(SVGNS, 'svg');
        svg.setAttribute('xmlns', SVGNS);
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        svg.innerHTML = kind.icon;
        el.appendChild(svg);
        if (opts.iconOnly) {
            if (opts.silent) {
                el.setAttribute('aria-hidden', 'true'); // the surrounding text already names the kind
            } else {
                var sr = document.createElement('span');
                sr.className = 'sr-only';
                sr.textContent = opts.label || kind.label;
                el.appendChild(sr);
            }
            return el;
        }
        var text = document.createElement('span');
        text.textContent = opts.label || kind.label;
        el.appendChild(text);
        return el;
    }

    function keyOf(obj, aliases) {
        if (!obj) { return ''; }
        var fields = ['type', 'kind', 'group'];
        for (var i = 0; i < fields.length; i++) {
            var v = obj[fields[i]];
            if (typeof v === 'string' && v) { return resolve(v, aliases).known ? v : ''; } // the first field present decides
        }
        return '';
    }

    return { KINDS: KINDS, resolve: resolve, chip: chip, keyOf: keyOf, normalize: normalize };
});

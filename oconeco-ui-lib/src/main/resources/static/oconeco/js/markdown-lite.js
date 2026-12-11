/**
 * markdown-lite.js -- a small markdown renderer for Ask answers (oconeco-ui#249).
 *
 *   OconecoMarkdown.render(text, container)   replaces container's children with the rendered nodes
 *   OconecoMarkdown.toNodes(text)             -> DocumentFragment
 *   OconecoMarkdown.safeHref(url)             -> the url when http(s) or site-relative, else null
 *
 * Safety: every node is built with createElement / createTextNode. Model text is NEVER assigned to innerHTML, so
 * `<img src=x onerror=...>` in an answer is shown as the characters it is. Links keep only http(s) and site-relative
 * hrefs ("/x", not "//host"); anything else (javascript:, data:, mailto:) renders as its plain text.
 *
 * Supported: headings (# to ######), paragraphs, **bold**, *italic* / _italic_, `inline code`, fenced code blocks,
 * bullet (-, *, +) and numbered (1.) lists nested one level by indent, and [text](url) links. Everything else is text.
 * Styling classes are the lib's theme tokens only (no literal palette colours).
 */
(function (root) {
    'use strict';

    var CLS = {
        h: ['text-base font-semibold text-ink mt-2', 'text-base font-semibold text-ink mt-2', 'text-sm font-semibold text-ink mt-2', 'text-sm font-semibold text-ink mt-1', 'text-sm font-medium text-ink', 'text-sm font-medium text-ink-muted'],
        p: 'text-ink break-words',
        code: 'rounded-sm bg-surface-2 px-1 font-mono text-[0.9em] text-ink',
        pre: 'overflow-x-auto rounded-sm border border-line-strong bg-surface-2 p-2 font-mono text-xs text-ink whitespace-pre',
        ul: 'list-disc pl-5 space-y-0.5 text-ink',
        ol: 'list-decimal pl-5 space-y-0.5 text-ink',
        a: 'text-accent underline hover:no-underline'
    };

    function safeHref(url) {
        var u = String(url || '').trim();
        if (/^https?:\/\/[^\s]+$/i.test(u)) { return u; }
        if (/^\/(?![\/\\])[^\s]*$/.test(u)) { return u; }
        return null;
    }

    function el(tag, cls) {
        var n = document.createElement(tag);
        if (cls) { n.className = cls; }
        return n;
    }

    /** Inline spans into parent: `code` first (its content is literal), then links, bold, italic. */
    function inline(text, parent) {
        var re = /`([^`\n]+)`|\[([^\]\n]+)\]\(([^)\s]*)\)|\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|\*([^*\s][^*\n]*?)\*|(?<![\w])_([^_\s][^_\n]*?)_(?![\w])/g;
        var last = 0;
        var m;
        while ((m = re.exec(text)) !== null) {
            if (m.index > last) { parent.appendChild(document.createTextNode(text.slice(last, m.index))); }
            if (m[1] !== undefined) {
                var c = el('code', CLS.code);
                c.textContent = m[1];
                parent.appendChild(c);
            } else if (m[2] !== undefined) {
                var href = safeHref(m[3]);
                if (href) {
                    var a = el('a', CLS.a);
                    a.setAttribute('href', href);
                    if (/^https?:/i.test(href)) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); }
                    inline(m[2], a);
                    parent.appendChild(a);
                } else {
                    parent.appendChild(document.createTextNode(m[0])); // an unsafe link stays as the characters the model wrote
                }
            } else if (m[4] !== undefined || m[5] !== undefined) {
                var b = el('strong', 'font-semibold');
                inline(m[4] !== undefined ? m[4] : m[5], b);
                parent.appendChild(b);
            } else {
                var i = el('em');
                inline(m[6] !== undefined ? m[6] : m[7], i);
                parent.appendChild(i);
            }
            last = re.lastIndex;
        }
        if (last < text.length) { parent.appendChild(document.createTextNode(text.slice(last))); }
    }

    var FENCE = /^\s*(```|~~~)\s*([\w+-]*)\s*$/;
    var HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
    var ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

    function toNodes(text) {
        var frag = document.createDocumentFragment();
        var lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
        var i = 0;
        var para = [];

        function flushPara() {
            if (para.length === 0) { return; }
            var p = el('p', CLS.p);
            inline(para.join(' '), p);
            frag.appendChild(p);
            para = [];
        }

        while (i < lines.length) {
            var line = lines[i];
            var f = FENCE.exec(line);
            if (f) {
                flushPara();
                var body = [];
                i++;
                while (i < lines.length && lines[i].trim() !== f[1]) { body.push(lines[i]); i++; }
                i++; // the closing fence (an unclosed block runs to the end, as while streaming)
                var pre = el('pre', CLS.pre);
                var code = el('code');
                code.textContent = body.join('\n');
                pre.appendChild(code);
                frag.appendChild(pre);
                continue;
            }
            if (line.trim() === '') { flushPara(); i++; continue; }
            var h = HEADING.exec(line);
            if (h) {
                flushPara();
                var level = h[1].length;
                var hn = el('h' + Math.min(level + 1, 6), CLS.h[level - 1]); // answers sit under the page's own h1
                inline(h[2], hn);
                frag.appendChild(hn);
                i++;
                continue;
            }
            var it = ITEM.exec(line);
            if (it) {
                flushPara();
                i = list(lines, i, frag);
                continue;
            }
            para.push(line.trim());
            i++;
        }
        flushPara();
        return frag;
    }

    /** One list starting at lines[i]; items indented deeper than the first form one nested level. Returns the next line index. */
    function list(lines, i, parent) {
        var first = ITEM.exec(lines[i]);
        var baseIndent = first[1].length;
        var ordered = /\d/.test(first[2]);
        var top = el(ordered ? 'ol' : 'ul', ordered ? CLS.ol : CLS.ul);
        var current = null;
        var nested = null;
        while (i < lines.length) {
            var m = ITEM.exec(lines[i]);
            if (!m) { break; }
            var indent = m[1].length;
            if (indent <= baseIndent) {
                current = el('li');
                inline(m[3], current);
                top.appendChild(current);
                nested = null;
            } else if (current) {
                if (!nested) {
                    nested = el(/\d/.test(m[2]) ? 'ol' : 'ul', /\d/.test(m[2]) ? CLS.ol : CLS.ul);
                    current.appendChild(nested);
                }
                var sub = el('li');
                inline(m[3], sub); // one nested level: deeper items flatten into it
                nested.appendChild(sub);
            } else {
                break;
            }
            i++;
        }
        parent.appendChild(top);
        return i;
    }

    function render(text, container) {
        while (container.firstChild) { container.removeChild(container.firstChild); }
        container.appendChild(toNodes(text));
    }

    var RAW_CLASS = 'whitespace-pre-wrap';

    /**
     * Shows `raw` in an answer element: rendered markdown when `on`, else the raw characters in a pre-wrap block.
     * The raw text is kept on the element (`el.oconecoRaw`) so the toggle can flip it back and forth.
     */
    function show(el, raw, on) {
        el.oconecoRaw = String(raw == null ? '' : raw);
        if (on) {
            el.classList.remove(RAW_CLASS);
            render(el.oconecoRaw, el);
        } else {
            el.classList.add(RAW_CLASS);
            el.textContent = el.oconecoRaw;
        }
    }

    /** While streaming: the text as received, no markdown yet (a half-open `**` or fence would flicker). */
    function stream(el, more) {
        el.oconecoRaw = (el.oconecoRaw || '') + more;
        el.classList.add(RAW_CLASS);
        el.textContent += more;
    }

    root.OconecoMarkdown = { render: render, toNodes: toNodes, safeHref: safeHref, show: show, stream: stream };
})(window);

#!/usr/bin/env node
// Template & UI policy AST linter (oconeco-ui#160, oconeco-ui#265 / C8).
//
// Uses parse5 (HTML5 AST) for HTML/Thymeleaf templates and comment-stripped scanning for JS.
// Supports full-tree checks and diff-scoped ratcheting via `--base <git-ref>` so downstream
// Spring Boot apps can block new UI-policy drift on touched/added lines without clearing legacy
// debt up front.
//
// Rules:
//   whitespace-pre-children    (UI-DET-15, #160) whitespace-pre* on an element with child tags
//   no-title-attr              (UI-GEN-06)       native title=/th:title= outside <title> and <abbr>
//   no-thyme-if-replace-combo                    th:if/th:unless combined with th:replace on one tag
//   a11y-button-name                             <button> without accessible name (text/aria-label/labelledby)
//   no-interactive-in-tooltip                    interactive element (<a>, <button>, etc.) inside role="tooltip"
//   no-native-confirm          (UI-FRS-03)       hx-confirm, or confirm()/alert() (bare or window./globalThis./self.)
//   no-literal-colour          (UI-COL-01)       literal Tailwind palette classes or dark:* variants
//   panel-option-keys          (UI-TPL-14, #344) unknown key in the inline opts map of oconeco/panel :: box / boxslots
//
// Usage:
//   node check.mjs [options] [<dir-or-file>...]
//   node check.mjs --base origin/main [src/main/resources/templates src/main/resources/static/js]
//
// Exit codes: 0 clean, 1 violations found, 2 usage/git error.
//
// Inline opt-out (reason is required):
//   HTML: <!-- ui-lint-ignore: <rule-id> <reason> -->   (same line or immediately preceding line)
//   JS:   // ui-lint-ignore: <rule-id> <reason>
//   Legacy opt-out still honored for whitespace-pre-children: data-allow-pre-children="<reason>"

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, parseFragment } from 'parse5';

export const RULES = {
  'whitespace-pre-children': {
    id: 'whitespace-pre-children',
    policy: 'UI-DET-15',
    summary: 'whitespace-pre* on an element with child tags',
  },
  'no-title-attr': {
    id: 'no-title-attr',
    policy: 'UI-GEN-06',
    summary: 'native title= / th:title= outside <title> and <abbr>',
  },
  'no-thyme-if-replace-combo': {
    id: 'no-thyme-if-replace-combo',
    policy: 'UI-TPL',
    summary: 'th:if or th:unless combined with th:replace on the same element',
  },
  'a11y-button-name': {
    id: 'a11y-button-name',
    policy: 'UI-GEN-05',
    summary: '<button> lacking an accessible name (text, aria-label, or aria-labelledby)',
  },
  'no-interactive-in-tooltip': {
    id: 'no-interactive-in-tooltip',
    policy: 'UI-GEN-06',
    summary: 'interactive element inside role="tooltip" (use role="group" with aria-label)',
  },
  'no-native-confirm': {
    id: 'no-native-confirm',
    policy: 'UI-FRS-03',
    summary: 'hx-confirm or confirm()/alert() (bare or window./globalThis./self.) instead of Undo or native <dialog>',
  },
  'no-literal-colour': {
    id: 'no-literal-colour',
    policy: 'UI-COL-01',
    summary: 'literal Tailwind palette classes (bg-white, text-gray-*, dark:*) instead of theme tokens',
  },
  'no-hand-filter-form': {
    id: 'no-hand-filter-form',
    policy: 'UI-FLT-01',
    summary: 'hand-built GET filter <form> (select/input controls) outside oconeco/filters :: panel',
  },
  'no-raw-button': {
    id: 'no-raw-button',
    policy: 'UI-DET-07',
    summary: 'raw <button> with inline border/padding classes instead of oconeco/button (btn-primary|secondary|danger|quiet)',
  },
  'no-plain-post-row-form': {
    id: 'no-plain-post-row-form',
    policy: 'UI-FRS-02',
    summary: '<form method="post"> without hx-post/put/patch/delete in a table cell / row-actions (full-page reload instead of an in-place swap, P6)',
  },
  'panel-option-keys': {
    id: 'panel-option-keys',
    policy: 'UI-TPL-14',
    summary: 'unknown key in the inline opts map of oconeco/panel :: box / boxslots (a typo would otherwise be ignored silently)',
  },
};

export const ALL_RULE_IDS = Object.keys(RULES);

const PRE_CLASS = /^!?(?:[\w-]+:)*whitespace-pre(?:-wrap|-line)?$/;
// Also catches th:class / th:classappend expressions, where the token sits inside a string.
const PRE_CLASS_IN_EXPR = /(?:^|[\s'"(,?:])(?:[\w-]+:)*whitespace-pre(?:-wrap|-line)?(?=$|[\s'")},?:])/;
const PRE_STYLE = /white-space\s*:\s*pre/i;
const PRE_OPT_OUT = 'data-allow-pre-children';

// Ported from oconeco-ui-lib/.../NoLiteralPaletteClassesTest.kt (oconeco-ui#245) so all 4 apps share it.
// Black opacity scrims (bg-black/40) remain allowed: no token means "always dark".
const COLOUR_SCALES =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const COLOUR_PREFIXES =
  'bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|divide|outline|fill|stroke|from|via|to|placeholder|accent|caret|decoration|shadow';
export const LITERAL_COLOUR_RE = new RegExp(
  `(?<![\\w-])(?:[a-z0-9-]+:)*!?(?:${COLOUR_PREFIXES})-(?:(?:${COLOUR_SCALES})-\\d{2,3}|(?:white(?![\\w-])|black(?![\\w/-])))(?![\\w-])`,
  'g',
);
const DARK_VARIANT_RE = /(?<![\w-])(?:[a-z0-9-]+:)*dark:!?[a-z0-9/_[\]-]+/g;

const TH_ATTR_TITLE_RE = /(?:^|[,\s])title\s*=/i;
const TH_ATTR_ARIA_NAME_RE = /(?:^|[,\s])aria-label(?:ledby)?\s*=/i;
const TH_ATTR_HX_CONFIRM_RE = /(?:^|[,\s])(?:data-)?hx-confirm\s*=/i;
const TH_ATTR_TOOLTIP_ROLE_RE = /(?:^|[,\s])role\s*=\s*['"]?tooltip['"]?(?:$|[,\s])/i;

const WINDOW_CONFIRM_ALERT_RE = /\b(?:window|globalThis|self)\.(?:confirm|alert)\s*\(/g;
const INLINE_HANDLER_CONFIRM_ALERT_RE = /(?<![.\w$])(?:window\.|globalThis\.|self\.)?(?:confirm|alert)\s*\(/g;
const JS_URL_ATTRS = new Set(['href', 'th:href', 'src', 'th:src', 'action', 'th:action', 'formaction', 'th:formaction']);
const JS_URL_RE = /^[\s|'"]*javascript:/i;
const TH_ATTR_NAMES = new Set(['th:attr', 'th:attrappend', 'th:attrprepend']);
// th:attr="onclick=|...|" / "data-hx-on:click=..." — an assignment to an event-handler attribute
const TH_ATTR_HANDLER_RE = /(?:^|[,\s|])(?:th:)?(?:data-)?(?:on|hx-on)[\w:.-]*\s*=/i;
const JS_HX_CONFIRM_RE = /(?:\b(?:data-)?hx-confirm\s*=|\.setAttribute\s*\(\s*['"](?:data-)?hx-confirm['"])/g;
const JS_SET_TITLE_ATTR_RE = /\.setAttribute\s*\(\s*['"]title['"]/g;

const COLOUR_BEARING_ATTRS = new Set([
  'class',
  'th:class',
  'th:classappend',
  'th:attr',
  'th:attrappend',
  'th:attrprepend',
  'th:with',
  'th:replace',
  'th:insert',
]);

const CLASS_ONLY_ATTRS = new Set(['class', 'th:class', 'th:classappend']);

// no-hand-filter-form / no-raw-button / no-plain-post-row-form (#365)
const METHOD_GET_RE = /^\s*get\s*$/i;
const METHOD_POST_RE = /^\s*post\s*$/i;
const HX_VERBS = ['post', 'put', 'patch', 'delete'];
// Every spelling of a non-GET htmx verb: plain, data-, th:, th:data-.
const HX_NON_GET_ATTRS = HX_VERBS.flatMap((v) => [`hx-${v}`, `data-hx-${v}`, `th:hx-${v}`, `th:data-hx-${v}`]);
const TH_ATTR_HX_NON_GET_RE = /(?:^|[,\s])(?:data-)?hx-(?:post|put|patch|delete)\s*=/i;
const hasHxNonGet = (a) => hasAnyAttr(a, HX_NON_GET_ATTRS) || [...TH_ATTR_NAMES].some((n) => a[n] && TH_ATTR_HX_NON_GET_RE.test(a[n]));
const FILTER_FORM_EXEMPT_ATTRS = ['data-filters-form', 'data-not-filter-form', 'th:replace', 'th:insert'];
const FILTER_FORM_BLOCKING_INPUT_TYPES = new Set(['password', 'file']);
const FILTER_FORM_NON_CONTROL_INPUT_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image']);
const BORDER_CLASS_NONE_RE = /^border-(?:0|none|transparent|collapse|separate|spacing.*|[xytblrse]-0)$/;
const PADDING_CLASS_RE = /^-?p[xytblrse]?-(?:\d|\[)/;
const SOLID_FILL_CLASS_RE = /^bg-(?:accent|bad|ok|warn|link|ink|sidebar|header)(?:\/\d+)?$/;
const BUTTON_KIND_CLASS_RE = /^btn(?:-|$)/;
const RAW_BUTTON_EXEMPT_ROLES = new Set(['tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'switch', 'treeitem']);
const ROW_ACTIONS_CLASS_RE = /(?:^|[\s'"|])row-actions?(?=$|[\s'"|])/;

const INTERACTIVE_TAGS = new Set(['a', 'button', 'select', 'textarea']);
const INTERACTIVE_ROLES = new Set(['button', 'link', 'menuitem', 'checkbox', 'radio', 'switch', 'tab']);

const HTML_IGNORE_RE = /<!--\s*ui-lint-ignore:\s*([a-z0-9_-]+(?:\s*,\s*[a-z0-9_-]+)*)(?:\s+([\s\S]*?))?\s*-->/gi;
const JS_LINE_IGNORE_RE = /\/\/\s*ui-lint-ignore:\s*([a-z0-9_-]+(?:\s*,\s*[a-z0-9_-]+)*)(?:\s+(.*?))?\s*$/i;
const JS_BLOCK_IGNORE_RE = /\/\*\s*ui-lint-ignore:\s*([a-z0-9_-]+(?:\s*,\s*[a-z0-9_-]+)*)(?:\s+([\s\S]*?))?\s*\*\//gi;

const LINTABLE_EXTS = new Set(['.html', '.htm', '.js', '.mjs']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'build', 'target', 'dist']);

function toPosix(p) {
  return sep === '\\' ? p.replaceAll('\\', '/') : p;
}

export function isHtmlFile(filePath) {
  const ext = extname(filePath).toLowerCase();
  return ext === '.html' || ext === '.htm';
}

export function isJsFile(filePath) {
  const ext = extname(filePath).toLowerCase();
  return ext === '.js' || ext === '.mjs';
}

export function isLintableFile(filePath) {
  return LINTABLE_EXTS.has(extname(filePath).toLowerCase());
}

export function* walk(path) {
  const st = statSync(path);
  if (st.isFile()) {
    yield path;
    return;
  }
  for (const name of readdirSync(path).sort()) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(path, name);
    const cst = statSync(p);
    if (cst.isDirectory()) yield* walk(p);
    else if (isLintableFile(name)) yield p;
  }
}

const JS_REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'case',
  'throw',
  'in',
  'of',
  'typeof',
  'void',
  'delete',
  'await',
  'yield',
  'new',
  'else',
  'do',
]);

const JS_GLOBAL_CONFIRM_OBJECTS = new Set(['window', 'globalThis', 'self']);
const JS_NATIVE_CONFIRM_NAMES = new Set(['confirm', 'alert']);
const JS_EXPR_PRECEDING_TOKENS = new Set([
  '=', '+=', '-=', '*=', '/=', '%=', '&&=', '||=', '??=',
  ':', '(', '[', '?', '&&', '||', '??', '+', '-', '/', '%', '!', '~', '=>',
  '==', '!=', '===', '!==', '<', '<=', '>', '>=', '&', '|', '^',
  'return', 'throw', 'await', 'yield', 'typeof', 'void', 'delete', 'new', 'in', 'of', 'case', 'else', 'do',
]);
const JS_NON_PARAM_IDENT_KEYWORDS = new Set([
  'true', 'false', 'null', 'this', 'super', 'new', 'typeof', 'void', 'delete', 'await', 'yield',
]);

function canStartJsRegex(prevToken) {
  if (!prevToken) return true;
  if (prevToken.type === 'ident') return JS_REGEX_PRECEDING_KEYWORDS.has(prevToken.value);
  if (prevToken.type === 'template') return prevToken.value === '${';
  if (prevToken.type === 'punct') return ![']', ')', '++', '--'].includes(prevToken.value);
  return false;
}

/**
 * Lightweight JS tokenizer for AST-like call checks: skips comments, keeps strings/regexes
 * opaque, and descends into template literal `${...}` expressions while tracking 1-based lines.
 */
function tokenizeJs(src) {
  const tokens = [];
  const templateBraceStack = [];
  const n = src.length;
  let i = 0;
  let line = 1;

  const scanTemplateChunk = (startLine) => {
    while (i < n) {
      const c = src[i];
      if (c === '\\') {
        i++;
        if (i < n) {
          if (src[i] === '\n') line++;
          i++;
        }
        continue;
      }
      if (c === '`') {
        i++;
        tokens.push({ type: 'template', value: '`', line: startLine });
        return;
      }
      if (c === '$' && src[i + 1] === '{') {
        i += 2;
        tokens.push({ type: 'template', value: '${', line: startLine });
        templateBraceStack.push(1);
        return;
      }
      if (c === '\n') line++;
      i++;
    }
    tokens.push({ type: 'template', value: '`', line: startLine });
  };

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }

    // Single-line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && src[i] !== '\n') i++;
      continue;
    }

    // Multi-line comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') line++;
        i++;
      }
      if (i < n) i += 2;
      continue;
    }

    // Single or double quoted string literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const startLine = line;
      i++;
      while (i < n) {
        const c = src[i];
        i++;
        if (c === '\\' && i < n) {
          if (src[i] === '\n') line++;
          i++;
          continue;
        }
        if (c === '\n') {
          line++;
          break;
        }
        if (c === quote) break;
      }
      tokens.push({ type: 'string', value: quote, line: startLine });
      continue;
    }

    // Template literal
    if (ch === '`') {
      const startLine = line;
      i++;
      scanTemplateChunk(startLine);
      continue;
    }

    // Braces inside template `${...}` expressions
    if (ch === '{' && templateBraceStack.length > 0) {
      templateBraceStack[templateBraceStack.length - 1]++;
      tokens.push({ type: 'punct', value: '{', line });
      i++;
      continue;
    }
    if (ch === '}' && templateBraceStack.length > 0) {
      templateBraceStack[templateBraceStack.length - 1]--;
      if (templateBraceStack[templateBraceStack.length - 1] === 0) {
        templateBraceStack.pop();
        i++;
        scanTemplateChunk(line);
        continue;
      }
      tokens.push({ type: 'punct', value: '}', line });
      i++;
      continue;
    }

    // Regex literal
    if (ch === '/' && canStartJsRegex(tokens[tokens.length - 1])) {
      const startLine = line;
      i++;
      let inClass = false;
      while (i < n && src[i] !== '\n') {
        const c = src[i];
        i++;
        if (c === '\\' && i < n) {
          i++;
          continue;
        }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) break;
      }
      while (i < n && /[a-z]/i.test(src[i])) i++;
      tokens.push({ type: 'regex', value: '/', line: startLine });
      continue;
    }

    // Identifier
    if (/[A-Za-z_$]/.test(ch)) {
      const start = i;
      i++;
      while (i < n && /[A-Za-z0-9_$]/.test(src[i])) i++;
      tokens.push({ type: 'ident', value: src.slice(start, i), line });
      continue;
    }

    // Number literal
    if ((ch >= '0' && ch <= '9') || (ch === '.' && next >= '0' && next <= '9')) {
      const start = i;
      i++;
      while (i < n && /[0-9A-Za-z_.]/.test(src[i])) i++;
      tokens.push({ type: 'number', value: src.slice(start, i), line });
      continue;
    }

    // Multi-char punctuators
    const three = src.slice(i, i + 3);
    if (three === '===' || three === '!==' || three === '...' || three === '&&=' || three === '||=' || three === '??=') {
      tokens.push({ type: 'punct', value: three, line });
      i += 3;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (
      (two === '?.' && !(src[i + 2] >= '0' && src[i + 2] <= '9')) ||
      two === '=>' ||
      two === '&&' ||
      two === '||' ||
      two === '??' ||
      two === '++' ||
      two === '--' ||
      two === '==' ||
      two === '!=' ||
      two === '<=' ||
      two === '>=' ||
      two === '+=' ||
      two === '-=' ||
      two === '*=' ||
      two === '/=' ||
      two === '%='
    ) {
      tokens.push({ type: 'punct', value: two, line });
      i += 2;
      continue;
    }

    tokens.push({ type: 'punct', value: ch, line });
    i++;
  }

  return tokens;
}

function isValidFormalParamList(paramTokens) {
  if (paramTokens.length === 0) return true;
  const slices = [];
  let cur = [];
  let depth = 0;
  for (const t of paramTokens) {
    if (t.type === 'punct' && (t.value === '(' || t.value === '[' || t.value === '{')) depth++;
    else if (t.type === 'punct' && (t.value === ')' || t.value === ']' || t.value === '}')) depth--;
    else if (depth === 0 && t.type === 'punct' && t.value === ',') {
      slices.push(cur);
      cur = [];
      continue;
    }
    cur.push(t);
  }
  if (cur.length > 0) slices.push(cur);
  if (slices.length === 0) return false;

  for (const slice of slices) {
    if (slice.length === 0) return false;
    let pos = 0;
    if (slice[pos].type === 'punct' && slice[pos].value === '...') pos++;
    if (pos >= slice.length) return false;
    const head = slice[pos];
    if (head.type === 'ident') {
      if (JS_NON_PARAM_IDENT_KEYWORDS.has(head.value)) return false;
      pos++;
    } else if (head.type === 'punct' && (head.value === '{' || head.value === '[')) {
      const open = head.value;
      const close = open === '{' ? '}' : ']';
      let d = 0;
      while (pos < slice.length) {
        if (slice[pos].type === 'punct' && slice[pos].value === open) d++;
        else if (slice[pos].type === 'punct' && slice[pos].value === close) {
          d--;
          if (d === 0) {
            pos++;
            break;
          }
        }
        pos++;
      }
      if (d !== 0) return false;
    } else {
      return false;
    }
    if (pos < slice.length) {
      if (!(slice[pos].type === 'punct' && slice[pos].value === '=')) return false;
    }
  }
  return true;
}

/**
 * Find global `confirm()` / `alert()` calls (bare or on window/globalThis/self) in JS source,
 * skipping comments, strings, regexes, method calls (`dialog.confirm()`), and definitions
 * (`function confirm()`, object/class methods).
 */
export function findJsNativeConfirmCalls(src) {
  const tokens = tokenizeJs(src);
  const hits = [];

  for (let idx = 0; idx < tokens.length; idx++) {
    const tok = tokens[idx];
    if (tok.type !== 'ident' || !JS_NATIVE_CONFIRM_NAMES.has(tok.value)) continue;

    // Must be invoked via `(` or optional call `?.(`
    const next = tokens[idx + 1];
    let openParenIdx = -1;
    let optionalCall = false;
    if (next?.type === 'punct' && next.value === '(') {
      openParenIdx = idx + 1;
    } else if (
      next?.type === 'punct' &&
      next.value === '?.' &&
      tokens[idx + 2]?.type === 'punct' &&
      tokens[idx + 2].value === '('
    ) {
      openParenIdx = idx + 2;
      optionalCall = true;
    } else {
      continue;
    }

    const prev = tokens[idx - 1];

    // Private class method/call (`#confirm()`)
    if (prev?.type === 'punct' && prev.value === '#') continue;

    // Member access (`obj.confirm()`, `window.confirm()`, `globalThis?.alert()`)
    if (prev?.type === 'punct' && (prev.value === '.' || prev.value === '?.')) {
      const base = tokens[idx - 2];
      const beforeBase = tokens[idx - 3];
      const isBareGlobal =
        base?.type === 'ident' &&
        JS_GLOBAL_CONFIRM_OBJECTS.has(base.value) &&
        !(beforeBase?.type === 'punct' && (beforeBase.value === '.' || beforeBase.value === '?.' || beforeBase.value === '#'));
      if (isBareGlobal) {
        hits.push({
          line: tok.line,
          label: `${base.value}${prev.value}${tok.value}${optionalCall ? '?.' : ''}()`,
        });
      }
      continue;
    }

    // Function declaration / named function expression (`function confirm()`, `function* alert()`)
    if (prev?.type === 'ident' && prev.value === 'function') continue;
    if (
      prev?.type === 'punct' &&
      prev.value === '*' &&
      tokens[idx - 2]?.type === 'ident' &&
      tokens[idx - 2].value === 'function'
    ) {
      continue;
    }

    // Optional call (`confirm?.()`) can never be a method definition
    if (!optionalCall) {
      let depth = 0;
      let closeParenIdx = -1;
      for (let j = openParenIdx; j < tokens.length; j++) {
        const t = tokens[j];
        if (t.type === 'punct' && t.value === '(') depth++;
        else if (t.type === 'punct' && t.value === ')') {
          depth--;
          if (depth === 0) {
            closeParenIdx = j;
            break;
          }
        }
      }
      const afterClose = closeParenIdx >= 0 ? tokens[closeParenIdx + 1] : null;
      if (afterClose?.type === 'punct' && afterClose.value === '{') {
        if (afterClose.line === tokens[closeParenIdx].line) {
          // `confirm(...) {` on the same line is never a call in JS — it is a class/object method.
          continue;
        }
        // Allman-brace method definition: `{` on a following line with a formal parameter list.
        const beforeModifier = prev?.type === 'punct' && prev.value === '*' ? tokens[idx - 2] : prev;
        const isExprStart = beforeModifier && JS_EXPR_PRECEDING_TOKENS.has(beforeModifier.value);
        if (!isExprStart && isValidFormalParamList(tokens.slice(openParenIdx + 1, closeParenIdx))) {
          continue;
        }
      }
    }

    hits.push({
      line: tok.line,
      label: `${tok.value}${optionalCall ? '?.' : ''}()`,
    });
  }

  return hits;
}

/**
 * Strip JS comments while preserving line numbers and avoiding string/regex literal corruption.
 */
export function stripJsComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  let prevNonWs = '';
  let prevWord = '';

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      while (i < n && src[i] !== '\n') {
        out += ' ';
        i++;
      }
      continue;
    }

    // Multi-line comment (preserve newlines)
    if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        out += src[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < n) {
        out += '  ';
        i += 2;
      }
      continue;
    }

    // Quoted strings and template literals
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      out += ch;
      i++;
      while (i < n) {
        const c = src[i];
        out += c;
        i++;
        if (c === '\\' && i < n) {
          out += src[i];
          i++;
          continue;
        }
        if (c === quote) break;
      }
      prevNonWs = quote;
      prevWord = '';
      continue;
    }

    // Identifier tracking (for `return /regex/`, `case /regex/`, etc.)
    if (/[A-Za-z_$]/.test(ch)) {
      let word = '';
      while (i < n && /[A-Za-z0-9_$]/.test(src[i])) {
        word += src[i];
        out += src[i];
        i++;
      }
      prevNonWs = word[word.length - 1];
      prevWord = word;
      continue;
    }

    // Regex literal heuristic: `/` after expression-starting punctuation or keyword
    if (
      ch === '/' &&
      (prevNonWs === '' || '([{:;,=!?&|+-*~^%<>'.includes(prevNonWs) || JS_REGEX_PRECEDING_KEYWORDS.has(prevWord))
    ) {
      out += ch;
      i++;
      let inClass = false;
      while (i < n && src[i] !== '\n') {
        const c = src[i];
        out += c;
        i++;
        if (c === '\\' && i < n) {
          out += src[i];
          i++;
          continue;
        }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) break;
      }
      prevNonWs = '/';
      prevWord = '';
      continue;
    }

    out += ch;
    if (ch !== ' ' && ch !== '\t' && ch !== '\r' && ch !== '\n') {
      prevNonWs = ch;
      prevWord = '';
    }
    i++;
  }

  return out;
}

/**
 * Parse inline `ui-lint-ignore` directives per line.
 * Returns Map<lineNumber, Map<ruleId, { hasReason: boolean, reason: string }>>.
 * A directive on a comment-only line applies to the next non-comment line; a trailing
 * directive applies to its own line.
 */
function parseInlineIgnores(src, kind) {
  const lines = src.split('\n');
  // Map<line1Based, Map<ruleId, { hasReason, reason }>>
  const directivesByLine = new Map();

  const record = (targetLine, rulesStr, reasonStr) => {
    const reason = (reasonStr || '').trim();
    const hasReason = reason.length > 0;
    let map = directivesByLine.get(targetLine);
    if (!map) {
      map = new Map();
      directivesByLine.set(targetLine, map);
    }
    for (const raw of rulesStr.split(',')) {
      const rule = raw.trim().toLowerCase();
      if (!rule) continue;
      const existing = map.get(rule);
      if (!existing || hasReason) map.set(rule, { hasReason, reason });
    }
  };

  const pending = [];
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();

    if (kind === 'html') {
      const matches = [...raw.matchAll(HTML_IGNORE_RE)];
      if (matches.length) {
        const withoutComments = raw.replace(/<!--[\s\S]*?-->/g, '').trim();
        if (withoutComments === '') {
          for (const m of matches) pending.push({ rules: m[1], reason: m[2] });
        } else {
          for (const m of matches) record(lineNo, m[1], m[2]);
          for (const p of pending) record(lineNo, p.rules, p.reason);
          pending.length = 0;
        }
        continue;
      }
      // Keep stacked comment-only lines attached to the pending directive(s)
      if (trimmed.startsWith('<!--') && trimmed.endsWith('-->') && pending.length) {
        continue;
      }
      if (trimmed === '') {
        // Blank line breaks attachment to the line below
        pending.length = 0;
        continue;
      }
      if (pending.length) {
        for (const p of pending) record(lineNo, p.rules, p.reason);
        pending.length = 0;
      }
    } else {
      const lineMatch = raw.match(JS_LINE_IGNORE_RE);
      const blockMatches = [...raw.matchAll(JS_BLOCK_IGNORE_RE)];
      if (lineMatch || blockMatches.length) {
        const withoutComments = raw
          .replace(JS_BLOCK_IGNORE_RE, '')
          .replace(JS_LINE_IGNORE_RE, '')
          .trim();
        const found = [];
        if (lineMatch) found.push({ rules: lineMatch[1], reason: lineMatch[2] });
        for (const m of blockMatches) found.push({ rules: m[1], reason: m[2] });
        if (withoutComments === '') {
          pending.push(...found);
        } else {
          for (const f of found) record(lineNo, f.rules, f.reason);
          for (const p of pending) record(lineNo, p.rules, p.reason);
          pending.length = 0;
        }
        continue;
      }
      if (trimmed.startsWith('//') && pending.length) continue;
      if (trimmed === '') {
        pending.length = 0;
        continue;
      }
      if (pending.length) {
        for (const p of pending) record(lineNo, p.rules, p.reason);
        pending.length = 0;
      }
    }
  }

  return directivesByLine;
}

function checkIgnore(ignores, ruleId, candidateLines) {
  let missingReason = false;
  for (const ln of candidateLines) {
    if (!ln) continue;
    const map = ignores.get(ln);
    if (!map) continue;
    const entry = map.get(ruleId);
    if (!entry) continue;
    if (entry.hasReason) return { ignored: true, missingReason: false };
    missingReason = true;
  }
  return { ignored: false, missingReason };
}

function attrsMap(node) {
  const m = Object.create(null);
  for (const a of node.attrs || []) m[a.name.toLowerCase()] = a.value;
  return m;
}

function attrLoc(node, name) {
  return node.sourceCodeLocation?.attrs?.[name.toLowerCase()] ?? node.sourceCodeLocation?.startTag ?? node.sourceCodeLocation;
}

function preSource(a) {
  if (a.class && a.class.split(/\s+/).some((t) => PRE_CLASS.test(t))) {
    return { attr: 'class', text: `class="${a.class}"` };
  }
  for (const k of ['th:class', 'th:classappend', 'th:attrappend', 'th:attr']) {
    if (a[k] && PRE_CLASS_IN_EXPR.test(a[k])) return { attr: k, text: `${k}="${a[k]}"` };
  }
  for (const k of ['style', 'th:style', 'th:styleappend']) {
    if (a[k] && PRE_STYLE.test(a[k])) return { attr: k, text: `${k}="${a[k]}"` };
  }
  return null;
}

function hasAccessibleButtonName(node, a) {
  if (a['aria-hidden'] === 'true') return true;
  if (a['aria-label']?.trim() || a['th:aria-label']?.trim()) return true;
  if (a['aria-labelledby']?.trim() || a['th:aria-labelledby']?.trim()) return true;
  if (a['th:text']?.trim() || a['th:utext']?.trim()) return true;
  if (a['th:replace']?.trim() || a['th:insert']?.trim()) return true;
  for (const k of ['th:attr', 'th:attrappend', 'th:attrprepend']) {
    if (a[k] && TH_ATTR_ARIA_NAME_RE.test(a[k])) return true;
  }

  // Walk descendants (skipping aria-hidden="true" subtrees, <script>, <style>)
  const visit = (n) => {
    if (n.nodeName === '#text') {
      // Require at least one letter or digit so pure icon glyphs (×, ☰, ↑, ▸) still require aria-label.
      if (/[\p{L}\p{N}]/u.test(n.value)) return true;
      return false;
    }
    if (!n.tagName) return false;
    const tag = n.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style') return false;
    const ca = attrsMap(n);
    if (ca['aria-hidden'] === 'true') return false;
    if (tag === 'svg') {
      if (ca['aria-label']?.trim() || ca['th:aria-label']?.trim()) return true;
      return (n.childNodes || []).some(
        (c) => c.tagName?.toLowerCase() === 'title' && (c.childNodes || []).some((t) => t.nodeName === '#text' && t.value.trim()),
      );
    }
    if (tag === 'img') {
      return Boolean(ca.alt?.trim() || ca['th:alt']?.trim());
    }
    if (ca['th:text']?.trim() || ca['th:utext']?.trim()) return true;
    if (ca['aria-label']?.trim() || ca['th:aria-label']?.trim()) return true;
    for (const k of ['th:attr', 'th:attrappend', 'th:attrprepend']) {
      if (ca[k] && TH_ATTR_ARIA_NAME_RE.test(ca[k])) return true;
    }
    for (const c of n.childNodes || []) {
      if (visit(c)) return true;
    }
    return false;
  };

  for (const c of node.childNodes || []) {
    if (visit(c)) return true;
  }
  return false;
}

function isTooltipContainer(a) {
  if (a.role && a.role.trim().toLowerCase() === 'tooltip') return true;
  for (const k of ['th:attr', 'th:attrappend', 'th:attrprepend']) {
    if (a[k] && TH_ATTR_TOOLTIP_ROLE_RE.test(a[k])) return true;
  }
  return false;
}

function isInteractiveElement(tag, a) {
  if (INTERACTIVE_TAGS.has(tag)) return true;
  if (tag === 'input' && (a.type || '').toLowerCase() !== 'hidden') return true;
  if (a.role && INTERACTIVE_ROLES.has(a.role.trim().toLowerCase())) return true;
  if (a.tabindex !== undefined) {
    const ti = Number.parseInt(a.tabindex, 10);
    if (!Number.isNaN(ti) && ti >= 0) return true;
  }
  return false;
}

// Class tokens of a node from class / th:class / th:classappend / th:attrappend (class=...),
// with Thymeleaf quoting, pipes and braces treated as separators. Variant prefixes (hover:) are kept.
function classTokens(a) {
  const out = [];
  for (const name of ['class', 'th:class', 'th:classappend']) {
    if (!a[name]) continue;
    for (const t of a[name].split(/[\s'"|?${}()]+/)) if (t && t !== ':') out.push(t);
  }
  return out;
}

const stripVariants = (token) => token.replace(/^(?:[\w-]+:)*!?/, '');

function descendants(node, pred, out = []) {
  for (const c of [...(node.childNodes || []), ...(node.content ? [node.content] : [])]) {
    if (c.tagName && pred(c)) out.push(c);
    descendants(c, pred, out);
  }
  return out;
}

function formMethod(a) {
  return a.method ?? a['th:method'] ?? null;
}

function hasAnyAttr(a, names) {
  return names.some((n) => n in a);
}

// Split a th:attr-style value ("a=${x}, b='y'") on top-level commas (not inside quotes, parens, braces).
function splitThAttrAssignments(text) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let cur = '';
  for (const ch of text) {
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === "'" || ch === '"' || ch === '|') {
      quote = ch;
    } else if (ch === '(' || ch === '{' || ch === '[') {
      depth++;
    } else if (ch === ')' || ch === '}' || ch === ']') {
      depth--;
    } else if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

// Every spelling of attribute `name`: plain, data-, th:, th:data-, and as an assignment inside
// th:attr / th:attrappend / th:attrprepend. Returns { present, value } where `value` is the literal string
// when it can be read ('tab', |tab|, plain attribute text) and null when it is an expression we cannot read
// (or the attribute is absent).
function attrAnySpelling(a, name) {
  // The `data-` alias is only valid for htmx (`data-hx-get` == `hx-get`); `data-role` is not `role`.
  const names = new Set([name, `th:${name}`]);
  if (name.startsWith('hx-')) {
    names.add(`data-${name}`);
    names.add(`th:data-${name}`);
  }
  let present = false;
  let value = null;
  const literal = (v) => {
    const m = /^\s*(?:'([^']*)'|"([^"]*)"|\|([^|$#*@~{}]*)\|)\s*$/.exec(v);
    return m ? (m[1] ?? m[2] ?? m[3]) : null;
  };
  for (const n of names) {
    if (!(n in a)) continue;
    present = true;
    if (!n.startsWith('th:')) value = a[n];
    else value = literal(a[n] ?? '');
  }
  for (const k of TH_ATTR_NAMES) {
    if (!(k in a) || a[k] == null) continue;
    for (const part of splitThAttrAssignments(a[k])) {
      const eq = part.indexOf('=');
      if (eq < 0) continue;
      const key = part.slice(0, eq).trim().toLowerCase();
      if (!names.has(key)) continue;
      present = true;
      value = literal(part.slice(eq + 1));
    }
  }
  return { present, value };
}
const hasAttrAnySpelling = (a, name) => attrAnySpelling(a, name).present;

// A GET form (method="get", or htmx hx-get) that holds filter-like controls and is not the shared filters panel.
function isHandBuiltFilterForm(node, a) {
  const method = formMethod(a);
  const isGet = (method != null && METHOD_GET_RE.test(method)) || hasAttrAnySpelling(a, 'hx-get');
  if (!isGet) return false;
  if (method != null && !METHOD_GET_RE.test(method)) return false;
  if (hasHxNonGet(a)) return false;
  if (hasAnyAttr(a, FILTER_FORM_EXEMPT_ATTRS)) return false;
  const inputType = (n) => (attrsMap(n).type ?? 'text').trim().toLowerCase();
  const controls = descendants(node, (n) => ['select', 'input', 'textarea'].includes(n.tagName.toLowerCase()));
  if (controls.some((n) => n.tagName.toLowerCase() === 'textarea')) return false;
  if (controls.some((n) => n.tagName.toLowerCase() === 'input' && FILTER_FORM_BLOCKING_INPUT_TYPES.has(inputType(n)))) return false;
  return controls.some(
    (n) => n.tagName.toLowerCase() === 'select' || !FILTER_FORM_NON_CONTROL_INPUT_TYPES.has(inputType(n)),
  );
}

// A <button> that looks like a hand-built button: inline padding plus either a border or a solid fill,
// and no btn-* class. Padding alone (icon toggles, menu rows, p-0.5 glyph buttons) is not flagged.
function rawButtonStyle(a) {
  if (hasAttrAnySpelling(a, 'aria-pressed')) return null; // state pill (UI-FRS-12), any spelling
  const role = attrAnySpelling(a, 'role');
  if (role.present) {
    if (role.value == null) return null; // role set by an expression we cannot read: do not guess
    if (RAW_BUTTON_EXEMPT_ROLES.has(role.value.trim().toLowerCase())) return null;
  }
  if ('th:replace' in a || 'th:insert' in a) return null;
  const tokens = classTokens(a).map(stripVariants);
  if (tokens.some((t) => BUTTON_KIND_CLASS_RE.test(t))) return null;
  const pad = tokens.find((t) => PADDING_CLASS_RE.test(t));
  if (!pad) return null;
  const look = tokens.find(
    (t) => t === 'border' || (t.startsWith('border-') && !BORDER_CLASS_NONE_RE.test(t)) || SOLID_FILL_CLASS_RE.test(t),
  );
  return look ? `${look} ${pad}` : null;
}

function lineOffsetWithin(text, index) {
  let count = 0;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) count++;
  }
  return count;
}

// panel-option-keys (UI-TPL-14, #344). Keep equal to PanelOptions.KEYS in oconeco-ui-lib (a node test checks it).
export const PANEL_OPTION_KEYS = [
  'open', 'resizable', 'fit', 'headingLevel', 'help', 'bodyClass', 'cueClass',
  'advanced', 'advancedCount', 'itemSingular', 'itemPlural',
];
const PANEL_BOX_CALL_RE = /oconeco\/panel\s*::\s*(box|boxslots)\s*\(/g;

/** Split `text` on top-level `sep` characters, ignoring those inside quotes, (), {} and []. */
function splitTopLevel(text, sep) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let cur = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      cur += c;
      if (c === '\\') cur += text[++i] ?? '';
      else if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; cur += c; continue; }
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') depth--;
    if (c === sep && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  parts.push(cur);
  return parts;
}

/** The text between the `(` at `open` and its matching `)`, or null when unbalanced. */
function balancedArgs(text, open) {
  let depth = 0;
  let quote = null;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"') quote = c;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return text.slice(open + 1, i);
  }
  return null;
}

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/**
 * Problems in the `opts` argument (4th) of every `oconeco/panel :: box(...)` / `boxslots(...)` call in one
 * th:replace / th:insert value: `{ call, problem }` where problem is a plain-words message. Only an inline map
 * literal is checked (a variable or a PanelOptions object has no keys to read here); `#{...}` is flagged because
 * Thymeleaf reads it as a message key, not a map.
 */
export function panelOptionProblems(attrValue) {
  const problems = [];
  PANEL_BOX_CALL_RE.lastIndex = 0;
  for (const m of attrValue.matchAll(PANEL_BOX_CALL_RE)) {
    const args = balancedArgs(attrValue, m.index + m[0].length - 1);
    if (args == null) continue;
    const opts = splitTopLevel(args, ',')[3]?.trim();
    if (!opts) continue;
    if (opts.startsWith('#{')) {
      problems.push({ call: m[1], problem: 'opts starts with #{, which Thymeleaf reads as a message key; write ${ {key: value} } (space after ${)' });
      continue;
    }
    const map = /^\$\{\s*\{([\s\S]*)\}\s*\}$/.exec(opts);
    if (!map) continue;
    for (const entry of splitTopLevel(map[1], ',')) {
      const colon = splitTopLevel(entry, ':');
      if (colon.length < 2) continue; // empty map `{:}` or a trailing comma
      const key = colon[0].trim().replace(/^(['"])([\s\S]*)\1$/, '$2');
      if (!key || PANEL_OPTION_KEYS.includes(key)) continue;
      const near = PANEL_OPTION_KEYS.find((k) => editDistance(k.toLowerCase(), key.toLowerCase()) <= 2);
      problems.push({
        call: m[1],
        problem: `unknown panel option "${key}"${near ? ` (did you mean "${near}"?)` : ''}; allowed: ${PANEL_OPTION_KEYS.join(', ')}`,
      });
    }
  }
  return problems;
}

function formatViolation(v) {
  return `${v.file}:${v.line}: [${v.rule}] ${v.message}`;
}

/**
 * Lint a single HTML/Thymeleaf or JS source string and return structured violation objects:
 *   { file, line, spanStart, spanEnd, rule, message }
 */
export function lintSourceEntries(src, file = '<input>', options = {}) {
  const enabledRules = options.rules ? new Set(options.rules) : new Set(ALL_RULE_IDS);
  const kind = options.kind ?? (isJsFile(file) ? 'js' : 'html');
  const ignores = parseInlineIgnores(src, kind);
  const entries = [];

  const emit = ({
    rule,
    line,
    spanStart = line,
    spanEnd = line,
    elementStartLine = line,
    extraSpans = [],
    closeGapSpan = null,
    message,
    extraIgnore = null,
  }) => {
    if (!enabledRules.has(rule)) return;
    if (extraIgnore?.ignored) return;
    const { ignored, missingReason } = checkIgnore(ignores, rule, [line, elementStartLine]);
    if (ignored) return;
    const suffix = missingReason || extraIgnore?.missingReason ? ' (ui-lint-ignore needs a reason)' : '';
    entries.push({
      file,
      line,
      spanStart,
      spanEnd,
      ...(extraSpans.length ? { extraSpans } : {}),
      ...(closeGapSpan ? { closeGapSpan } : {}),
      rule,
      message: `${message}${suffix}`,
    });
  };

  if (kind === 'js') {
    if (enabledRules.has('no-native-confirm')) {
      for (const hit of findJsNativeConfirmCalls(src)) {
        emit({
          rule: 'no-native-confirm',
          line: hit.line,
          message: `${hit.label} triggers a native browser dialog; use Undo toast or native <dialog> (UI-FRS-03)`,
        });
      }
    }

    const stripped = stripJsComments(src);
    const lines = stripped.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const lineNo = i + 1;
      const line = lines[i];

      if (enabledRules.has('no-title-attr')) {
        JS_SET_TITLE_ATTR_RE.lastIndex = 0;
        const m = JS_SET_TITLE_ATTR_RE.exec(line);
        if (m) {
          emit({
            rule: 'no-title-attr',
            line: lineNo,
            message: `${m[0]} sets native title attribute; use oconeco/hover-card instead (UI-GEN-06)`,
          });
        }
      }

      if (enabledRules.has('no-native-confirm')) {
        JS_HX_CONFIRM_RE.lastIndex = 0;
        for (const m of line.matchAll(JS_HX_CONFIRM_RE)) {
          emit({
            rule: 'no-native-confirm',
            line: lineNo,
            message: `${m[0].trim()} uses native hx-confirm; use Undo toast or native <dialog> (UI-FRS-03)`,
          });
        }
      }

      if (enabledRules.has('no-literal-colour')) {
        LITERAL_COLOUR_RE.lastIndex = 0;
        const seen = new Set();
        for (const m of line.matchAll(LITERAL_COLOUR_RE)) {
          if (seen.has(m[0])) continue;
          seen.add(m[0]);
          emit({
            rule: 'no-literal-colour',
            line: lineNo,
            message: `literal palette class "${m[0]}"; use theme tokens (bg-surface, text-ink, bg-ok-soft, etc.) (UI-COL-01)`,
          });
        }
      }
    }
    entries.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
    return entries;
  }

  // HTML / Thymeleaf AST pass (parse5)
  const opts = { sourceCodeLocationInfo: true };
  // A template fragment may start with <tr>/<td>/<option>; a <template> context keeps them.
  const doc = /<(?:!doctype|html)[\s>]/i.test(src)
    ? parse(src, opts)
    : parseFragment(
        {
          nodeName: 'template',
          tagName: 'template',
          attrs: [],
          namespaceURI: 'http://www.w3.org/1999/xhtml',
          childNodes: [],
        },
        src,
        opts,
      );

  // `insideTooltip` is null, or the { start, end } lines of the enclosing role="tooltip" container's start tag.
  const visit = (node, insideTooltip = null, inRowCell = false) => {
    let nextInsideTooltip = insideTooltip;
    let nextInRowCell = inRowCell;

    if (node.tagName) {
      const tag = node.tagName.toLowerCase();
      const a = attrsMap(node);
      const startTagLoc = node.sourceCodeLocation?.startTag ?? node.sourceCodeLocation;
      const elStartLine = startTagLoc?.startLine ?? 0;
      const elStartTagEnd = startTagLoc?.endLine ?? elStartLine;
      if (tag === 'td' || ROW_ACTIONS_CLASS_RE.test(` ${classTokens(a).join(' ')} `) || 'data-row-actions' in a) {
        nextInRowCell = true;
      }

      // 6. no-hand-filter-form (UI-FLT-01, #365): the shared fragment itself and table-search are exempt by markup
      //    (data-filters-form); the lib's own mini-table keeps its small GET form.
      if (enabledRules.has('no-hand-filter-form') && tag === 'form' && !/(?:^|\/)oconeco\/(?:mini-table|filters|table-search)\.html$/.test(file.replace(/\\/g, '/'))) {
        if (isHandBuiltFilterForm(node, a)) {
          const endTagLoc = node.sourceCodeLocation?.endTag;
          emit({
            rule: 'no-hand-filter-form',
            line: elStartLine,
            spanStart: elStartLine,
            spanEnd: elStartTagEnd,
            // Adding or removing the closing tag changes which controls the form owns.
            extraSpans: endTagLoc ? [[endTagLoc.startLine, endTagLoc.endLine]] : [],
            elementStartLine: elStartLine,
            message: `<form method="get"> with filter controls is hand-built; use th:replace="~{oconeco/filters :: panel(...)}" (UI-FLT-01), or data-not-filter-form="<reason>" for a non-filter GET form`,
          });
        }
      }

      // 7. no-raw-button (UI-DET-07, #365)
      if (enabledRules.has('no-raw-button') && tag === 'button' && !/(?:^|\/)oconeco\/button\.html$/.test(file.replace(/\\/g, '/'))) {
        const style = rawButtonStyle(a);
        if (style) {
          emit({
            rule: 'no-raw-button',
            line: elStartLine,
            spanStart: elStartLine,
            spanEnd: elStartTagEnd,
            elementStartLine: elStartLine,
            message: `<button> styled inline with "${style}"; use oconeco/button (btn-primary|secondary|danger|quiet) (UI-DET-07)`,
          });
        }
      }

      // 8. no-plain-post-row-form (P6 / UI-FRS-02, #365)
      if (enabledRules.has('no-plain-post-row-form') && tag === 'form' && inRowCell) {
        const method = formMethod(a);
        if (method != null && METHOD_POST_RE.test(method) && !hasHxNonGet(a)) {
          emit({
            rule: 'no-plain-post-row-form',
            line: elStartLine,
            spanStart: elStartLine,
            spanEnd: elStartTagEnd,
            elementStartLine: elStartLine,
            message: `<form method="post"> in a table row/cell reloads the page; add hx-post (or hx-put/hx-patch/hx-delete) with hx-target/hx-swap for an in-place swap (P6)`,
          });
        }
      }

      // 9. panel-option-keys (UI-TPL-14, #344)
      if (enabledRules.has('panel-option-keys')) {
        for (const attrName of ['th:replace', 'th:insert', 'th:include']) {
          if (!a[attrName] || !a[attrName].includes('oconeco/panel')) continue;
          const loc = attrLoc(node, attrName);
          for (const { call, problem } of panelOptionProblems(a[attrName])) {
            emit({
              rule: 'panel-option-keys',
              line: loc?.startLine ?? elStartLine,
              spanStart: loc?.startLine ?? elStartLine,
              spanEnd: loc?.endLine ?? elStartLine,
              elementStartLine: elStartLine,
              message: `oconeco/panel :: ${call}(...): ${problem} (UI-TPL-14)`,
            });
          }
        }
      }

      // 0. whitespace-pre-children (UI-DET-15, #160)
      if (enabledRules.has('whitespace-pre-children') && tag !== 'pre') {
        const why = preSource(a);
        const kids = (node.childNodes || []).some((c) => c.tagName);
        if (why && kids) {
          if (PRE_OPT_OUT in a && a[PRE_OPT_OUT].trim()) {
            /* allowed, reason given */
          } else {
            const need = PRE_OPT_OUT in a ? ` (${PRE_OPT_OUT} needs a reason)` : '';
            emit({
              rule: 'whitespace-pre-children',
              line: elStartLine,
              spanStart: elStartLine,
              spanEnd: elStartTagEnd,
              elementStartLine: elStartLine,
              message: `<${tag} ${why.text}> has whitespace-pre* and child tags; move it to the text element${need}`,
            });
          }
        }
      }

      // 1. no-title-attr (UI-GEN-06)
      if (enabledRules.has('no-title-attr') && tag !== 'title' && tag !== 'abbr') {
        for (const attrName of ['title', 'th:title']) {
          if (attrName in a) {
            const loc = attrLoc(node, attrName);
            emit({
              rule: 'no-title-attr',
              line: loc?.startLine ?? elStartLine,
              spanStart: loc?.startLine ?? elStartLine,
              spanEnd: loc?.endLine ?? elStartLine,
              elementStartLine: elStartLine,
              message: `<${tag} ${attrName}=...> uses native title tooltip; use oconeco/hover-card instead (UI-GEN-06)`,
            });
          }
        }
        for (const attrName of ['th:attr', 'th:attrappend', 'th:attrprepend']) {
          if (a[attrName] && TH_ATTR_TITLE_RE.test(a[attrName])) {
            const loc = attrLoc(node, attrName);
            emit({
              rule: 'no-title-attr',
              line: loc?.startLine ?? elStartLine,
              spanStart: loc?.startLine ?? elStartLine,
              spanEnd: loc?.endLine ?? elStartLine,
              elementStartLine: elStartLine,
              message: `<${tag} ${attrName}="...title=..."> sets native title tooltip; use oconeco/hover-card instead (UI-GEN-06)`,
            });
          }
        }
      }

      // 2. no-thyme-if-replace-combo
      if (enabledRules.has('no-thyme-if-replace-combo')) {
        const condAttr = 'th:if' in a ? 'th:if' : 'th:unless' in a ? 'th:unless' : null;
        if (condAttr && 'th:replace' in a) {
          const condLoc = attrLoc(node, condAttr);
          const repLoc = attrLoc(node, 'th:replace');
          const minLine = Math.min(elStartLine, condLoc?.startLine ?? elStartLine, repLoc?.startLine ?? elStartLine);
          const maxLine = Math.max(elStartTagEnd, condLoc?.endLine ?? elStartLine, repLoc?.endLine ?? elStartLine);
          emit({
            rule: 'no-thyme-if-replace-combo',
            line: elStartLine,
            spanStart: minLine,
            spanEnd: maxLine,
            elementStartLine: elStartLine,
            message: `<${tag}> combines ${condAttr} and th:replace on one element (th:replace runs first); split onto an outer <th:block ${condAttr}=...> or use th:insert`,
          });
        }
      }

      // 3a. a11y-button-name
      if (enabledRules.has('a11y-button-name') && tag === 'button') {
        if (!hasAccessibleButtonName(node, a)) {
          emit({
            rule: 'a11y-button-name',
            line: elStartLine,
            // Whole button: deleting its text or aria-label line must also count.
            spanStart: elStartLine,
            spanEnd: Math.max(elStartTagEnd, node.sourceCodeLocation?.endLine ?? elStartTagEnd),
            elementStartLine: elStartLine,
            message: `<button> has no accessible name; add visible text, aria-label, aria-labelledby, or a .sr-only span`,
          });
        }
      }

      // 3b. no-interactive-in-tooltip
      if (enabledRules.has('no-interactive-in-tooltip') && insideTooltip !== null && isInteractiveElement(tag, a)) {
        emit({
          rule: 'no-interactive-in-tooltip',
          line: elStartLine,
          // The link's own start tag is the primary span; the container's start tag is a separate
          // span so adding role="tooltip" is in diff scope without lines in between counting.
          spanStart: elStartLine,
          spanEnd: elStartTagEnd,
          extraSpans: insideTooltip.endTag
            ? [[insideTooltip.start, insideTooltip.end], insideTooltip.endTag]
            : [[insideTooltip.start, insideTooltip.end]],
          elementStartLine: elStartLine,
          // A removed end tag between the container's start and this link can pull the link into
          // the tooltip (#414); a removed balanced sibling cannot (#375).
          closeGapSpan: [insideTooltip.start, elStartLine],
          message: `interactive <${tag}> inside role="tooltip" is inaccessible; change the popover container to role="group" with aria-label`,
        });
      }
      if (isTooltipContainer(a) && insideTooltip === null) {
        const endTagLoc = node.sourceCodeLocation?.endTag; // absent for implied/void end tags
        nextInsideTooltip = {
          start: elStartLine,
          end: elStartTagEnd,
          endTag: endTagLoc ? [endTagLoc.startLine, endTagLoc.endLine] : null,
        };
      }

      // 4. no-native-confirm (UI-FRS-03)
      if (enabledRules.has('no-native-confirm')) {
        for (const attrName of ['hx-confirm', 'data-hx-confirm', 'th:hx-confirm', 'th:data-hx-confirm']) {
          if (attrName in a) {
            const loc = attrLoc(node, attrName);
            emit({
              rule: 'no-native-confirm',
              line: loc?.startLine ?? elStartLine,
              spanStart: loc?.startLine ?? elStartLine,
              spanEnd: loc?.endLine ?? elStartLine,
              elementStartLine: elStartLine,
              message: `<${tag} ${attrName}=...> triggers a native browser confirm; use Undo toast or native <dialog> (UI-FRS-03)`,
            });
          }
        }
        for (const attrName of ['th:attr', 'th:attrappend', 'th:attrprepend']) {
          if (a[attrName] && TH_ATTR_HX_CONFIRM_RE.test(a[attrName])) {
            const loc = attrLoc(node, attrName);
            emit({
              rule: 'no-native-confirm',
              line: loc?.startLine ?? elStartLine,
              spanStart: loc?.startLine ?? elStartLine,
              spanEnd: loc?.endLine ?? elStartLine,
              elementStartLine: elStartLine,
              message: `<${tag} ${attrName}="...hx-confirm=..."> triggers a native browser confirm; use Undo toast or native <dialog> (UI-FRS-03)`,
            });
          }
        }
        for (const attr of node.attrs || []) {
          const k = attr.name.toLowerCase();
          const val = attr.value || '';
          const isHandler =
            k.startsWith('on') || k.startsWith('th:on') || k.startsWith('hx-on') || k.startsWith('data-hx-on') ||
            JS_URL_ATTRS.has(k) && JS_URL_RE.test(val) ||
            TH_ATTR_NAMES.has(k) && TH_ATTR_HANDLER_RE.test(val);
          const re = isHandler ? INLINE_HANDLER_CONFIRM_ALERT_RE : WINDOW_CONFIRM_ALERT_RE;
          re.lastIndex = 0;
          for (const m of val.matchAll(re)) {
            const loc = attrLoc(node, k);
            const line = (loc?.startLine ?? elStartLine) + lineOffsetWithin(val, m.index ?? 0);
            emit({
              rule: 'no-native-confirm',
              line,
              spanStart: line,
              spanEnd: line,
              elementStartLine: elStartLine,
              message: `<${tag} ${k}=...> calls ${m[0].trim()}); use Undo toast or native <dialog> (UI-FRS-03)`,
            });
          }
        }
      }

      // Inline <script> blocks inside HTML templates
      if (tag === 'script' && (enabledRules.has('no-native-confirm') || enabledRules.has('no-title-attr'))) {
        for (const child of node.childNodes || []) {
          if (child.nodeName !== '#text' || !child.value) continue;
          const textStart = child.sourceCodeLocation?.startLine ?? elStartLine;
          const scriptIgnores = parseInlineIgnores(child.value, 'js');
          if (enabledRules.has('no-native-confirm')) {
            for (const hit of findJsNativeConfirmCalls(child.value)) {
              const lineNo = textStart + hit.line - 1;
              emit({
                rule: 'no-native-confirm',
                line: lineNo,
                elementStartLine: elStartLine,
                extraIgnore: checkIgnore(scriptIgnores, 'no-native-confirm', [hit.line]),
                message: `${hit.label} in inline <script>; use Undo toast or native <dialog> (UI-FRS-03)`,
              });
            }
          }
          if (enabledRules.has('no-title-attr')) {
            const stripped = stripJsComments(child.value);
            const scriptLines = stripped.split('\n');
            for (let i = 0; i < scriptLines.length; i++) {
              const lineNo = textStart + i;
              JS_SET_TITLE_ATTR_RE.lastIndex = 0;
              const tm = JS_SET_TITLE_ATTR_RE.exec(scriptLines[i]);
              if (tm) {
                emit({
                  rule: 'no-title-attr',
                  line: lineNo,
                  elementStartLine: elStartLine,
                  extraIgnore: checkIgnore(scriptIgnores, 'no-title-attr', [i + 1]),
                  message: `${tm[0]} in inline <script>; use oconeco/hover-card instead (UI-GEN-06)`,
                });
              }
            }
          }
        }
      }

      // 5. no-literal-colour (UI-COL-01 / UI-GEN-12)
      if (enabledRules.has('no-literal-colour')) {
        for (const attr of node.attrs || []) {
          const k = attr.name.toLowerCase();
          if (!COLOUR_BEARING_ATTRS.has(k) && !/^data-(?:.*-)?class(?:es)?(?:-.*)?$/.test(k)) continue;
          const val = attr.value || '';
          if (!val) continue;
          const loc = attrLoc(node, k);
          const baseLine = loc?.startLine ?? elStartLine;
          const matchedSpans = [];

          LITERAL_COLOUR_RE.lastIndex = 0;
          for (const m of val.matchAll(LITERAL_COLOUR_RE)) {
            const idx = m.index ?? 0;
            matchedSpans.push([idx, idx + m[0].length]);
            const line = baseLine + lineOffsetWithin(val, idx);
            emit({
              rule: 'no-literal-colour',
              line,
              spanStart: line,
              spanEnd: line,
              elementStartLine: elStartLine,
              message: `literal palette class "${m[0]}" in <${tag} ${k}=...>; use theme tokens (bg-surface, text-ink, bg-ok-soft, etc.) (UI-COL-01)`,
            });
          }

          if (CLASS_ONLY_ATTRS.has(k)) {
            DARK_VARIANT_RE.lastIndex = 0;
            for (const m of val.matchAll(DARK_VARIANT_RE)) {
              const idx = m.index ?? 0;
              const end = idx + m[0].length;
              if (matchedSpans.some(([s, e]) => idx < e && end > s)) continue;
              const line = baseLine + lineOffsetWithin(val, idx);
              emit({
                rule: 'no-literal-colour',
                line,
                spanStart: line,
                spanEnd: line,
                elementStartLine: elStartLine,
                message: `Tailwind dark: variant "${m[0]}" in <${tag} ${k}=...>; use [data-theme] CSS tokens instead of dark:* (UI-COL-01)`,
              });
            }
          }
        }
      }
    }

    for (const c of node.childNodes || []) visit(c, nextInsideTooltip, nextInRowCell);
    if (node.content) visit(node.content, nextInsideTooltip, nextInRowCell); // <template> contents
  };

  visit(doc, null);
  entries.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
  return entries;
}

export function lintSource(src, file = '<input>', options = {}) {
  return lintSourceEntries(src, file, options).map(formatViolation);
}

/**
 * Compile a glob pattern (supporting *, **, ?, trailing / for dir prefix) to RegExp.
 */
function globToRegExp(pattern) {
  const norm = toPosix(pattern).replace(/^\.\//, '');
  const effective = norm.endsWith('/') ? `${norm}**` : norm;
  let re = '^';
  let i = 0;
  while (i < effective.length) {
    const ch = effective[i];
    if (ch === '*' && effective[i + 1] === '*') {
      if (effective[i + 2] === '/') {
        re += '(?:.*/)?';
        i += 3;
      } else {
        re += '.*';
        i += 2;
      }
    } else if (ch === '*') {
      re += '[^/]*';
      i++;
    } else if (ch === '?') {
      re += '[^/]';
      i++;
    } else {
      re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
      i++;
    }
  }
  re += '$';
  return new RegExp(re);
}

/**
 * Parse an allowlist file.
 * Format (one entry per line, `#` comments and blank lines ignored):
 *   path/or/glob/**                     -> ignore all rules for matching files
 *   path/or/glob.html:rule1,rule2       -> ignore specific rules for matching files
 *   path/or/glob.html rule1,rule2       -> same, whitespace-separated
 */
export function parseAllowlist(text) {
  const entries = [];
  for (const rawLine of text.split('\n')) {
    const noComment = rawLine.replace(/(?:^|\s)#.*$/, '').trim();
    if (!noComment) continue;

    let pattern = noComment;
    let rules = null;

    const colonIdx = noComment.indexOf(':');
    const wsMatch = noComment.match(/^(\S+)\s+([a-z0-9_,-]+)$/i);
    if (wsMatch) {
      pattern = wsMatch[1];
      rules = new Set(wsMatch[2].split(',').map((r) => r.trim().toLowerCase()).filter(Boolean));
    } else if (colonIdx > 0 && !noComment.includes('://')) {
      const maybeRules = noComment.slice(colonIdx + 1).trim();
      if (/^[a-z0-9_,-]+$/i.test(maybeRules)) {
        pattern = noComment.slice(0, colonIdx).trim();
        rules = new Set(maybeRules.split(',').map((r) => r.trim().toLowerCase()).filter(Boolean));
      }
    }

    entries.push({ pattern, regex: globToRegExp(pattern), rules });
  }
  return entries;
}

function isAllowlisted(allowlist, candidatePaths, ruleId) {
  if (!allowlist || !allowlist.length) return false;
  for (const entry of allowlist) {
    if (entry.rules && !entry.rules.has(ruleId)) continue;
    for (const p of candidatePaths) {
      const norm = toPosix(p).replace(/^\.\//, '');
      if (entry.regex.test(norm)) return true;
    }
  }
  return false;
}

// Set of changed new-file line numbers, plus `gaps`: new-file line numbers N such that lines
// were deleted between line N and line N+1 (N = 0 means before the first line).
function newChangedSet() {
  const set = new Set();
  set.gaps = new Set();
  // Subset of gap positions (same numbering) where the removed text closed an element it did not
  // open (more end tags than start tags). Only these can pull a later element out of its parent's
  // scope and into another container, so only these widen the tooltip check (#414).
  set.closingGaps = new Set();
  return set;
}

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

// Tags in `lines` that the text itself does not balance: `closers` are end tags with no earlier
// start tag in the text, `openers` are start tags never closed in it. Both are name -> count.
function unbalancedTags(lines) {
  const re = /<(\/?)([A-Za-z][\w:-]*)\b[^>]*?(\/?)>/g;
  const open = new Map();
  const closers = new Map();
  for (const m of lines.join('\n').matchAll(re)) {
    const name = m[2].toLowerCase();
    if (m[3] || VOID_TAGS.has(name)) continue;
    if (!m[1]) open.set(name, (open.get(name) ?? 0) + 1);
    else if (open.get(name) > 0) open.set(name, open.get(name) - 1);
    else closers.set(name, (closers.get(name) ?? 0) + 1);
  }
  return { closers, openers: new Map([...open].filter(([, n]) => n > 0)) };
}

// Does one hunk net-remove an end tag it did not open? Added text that has the same unmatched end
// tag (a re-indented or reworded line) restores it, so only the surplus counts. An unmatched start
// tag removed by an EARLIER hunk of the same file (`pending`) cancels a later unmatched end tag of
// the same name, which covers unwrapping a wrapper whose start and end tags sit in two hunks.
// Limit: that pairing is by tag name and file order only. It cannot see nesting, so deleting an
// unrelated start tag and, further down, the end tag of a tooltip with the same tag name is missed.
// The mirror case is handled in parseUnifiedDiff: an unmatched end tag ADDED by a later hunk of
// the same file cancels an earlier closing gap of that name (moving a wrapper's end tag down past
// a link, #448). The same name-only limit applies: an unrelated added end tag can cancel a real gap.
// Known miss (#478): a tooltip div nested in another div, both `</div>` lines indented the same.
// Moving the tooltip's `</div>` below a link makes git report the OUTER `</div>` as the removed
// and added line, so the tooltip's own end tag looks untouched and the pulled-in link is not
// flagged in --base mode (a full-tree run still flags it). Not fixed on purpose: no further tag
// pairing heuristics. If it matters, compare the parsed page before and after instead.
// Returns Map name -> surplus unmatched end tags this hunk removed (empty when none).
function hunkClosesForeignElement(removed, added, pending) {
  const r = unbalancedTags(removed);
  const a = unbalancedTags(added);
  const closes = new Map();
  for (const [name, n] of r.closers) {
    let net = n - (a.closers.get(name) ?? 0);
    const cancelled = Math.min(net, pending.get(name) ?? 0);
    if (cancelled > 0) pending.set(name, pending.get(name) - cancelled);
    net -= cancelled;
    if (net > 0) closes.set(name, net);
  }
  for (const [name, n] of r.openers) {
    const net = n - (a.openers.get(name) ?? 0);
    if (net > 0) pending.set(name, (pending.get(name) ?? 0) + net);
  }
  return closes;
}

/**
 * Parse `git diff --unified=0` output into Map<repoRelativePosixPath, Set<lineNumber>>.
 */
export function parseUnifiedDiff(diffText) {
  const changed = new Map();
  let currentFile = null;
  let hunk = null; // { set, gap, removed[], added[] } for the hunk being read
  let pending = new Map(); // unmatched start tags removed so far in currentFile
  let openGaps = []; // { gap, set, need: Map name -> surplus end tags } closing gaps so far in currentFile

  const closeHunk = () => {
    if (hunk) {
      // A later hunk that adds an unmatched end tag re-closes what an earlier gap removed (#448).
      const r = unbalancedTags(hunk.removed);
      for (const [name, n] of unbalancedTags(hunk.added).closers) {
        let left = n - (r.closers.get(name) ?? 0);
        for (const g of openGaps) {
          const take = Math.min(left, g.need.get(name) ?? 0);
          if (take <= 0) continue;
          left -= take;
          g.need.set(name, g.need.get(name) - take);
          if ([...g.need.values()].every((v) => v <= 0)) g.set.closingGaps.delete(g.gap);
        }
      }
      if (hunk.removed.length) {
        const need = hunkClosesForeignElement(hunk.removed, hunk.added, pending);
        if (need.size) {
          hunk.set.closingGaps.add(hunk.gap);
          openGaps.push({ gap: hunk.gap, set: hunk.set, need });
        }
      }
    }
    hunk = null;
  };

  for (const line of diffText.split('\n')) {
    // `diff --git` ends the previous file, so its `---`/`+++` header lines never reach the hunk
    // branches below; inside a hunk every `-`/`+` line is content, even one that starts `---`/`+++`.
    if (line.startsWith('diff --git')) {
      closeHunk();
      continue;
    }
    if (hunk && line.startsWith('-')) {
      hunk.removed.push(line.slice(1));
      continue;
    }
    if (hunk && line.startsWith('+')) {
      hunk.added.push(line.slice(1));
      continue;
    }
    if (line.startsWith('+++ b/')) {
      closeHunk();
      currentFile = line.slice(6).trim();
      pending = new Map();
      openGaps = [];
      if (!changed.has(currentFile)) changed.set(currentFile, newChangedSet());
      continue;
    }
    if (line.startsWith('+++ /dev/null')) {
      closeHunk();
      currentFile = null;
      continue;
    }
    if (currentFile && line.startsWith('@@ ')) {
      closeHunk();
      const m = line.match(/\+(\d+)(?:,(\d+))?/);
      if (!m) continue;
      const start = Number.parseInt(m[1], 10);
      const count = m[2] === undefined ? 1 : Number.parseInt(m[2], 10);
      const set = changed.get(currentFile);
      hunk = { set, gap: count <= 0 ? start : start - 1, removed: [], added: [] };
      if (count <= 0) {
        // Deletion-only hunk: `start` is the new-file line BEFORE the deletion point. A deletion
        // is a point between two lines, not a changed line, so record it as a gap (see
        // violationTouchesChangedLines) instead of marking a neighbouring line as edited.
        set.gaps.add(start);
        continue;
      }
      for (let ln = start; ln < start + count; ln++) set.add(ln);
    }
  }
  closeHunk();

  return changed;
}

function resolveGitRepoRoot(cwd) {
  return execFileSync('git', ['rev-parse', '--show-toplevel'], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/**
 * Compute added/modified lines per absolute file path relative to `baseRef`.
 * Uses `git merge-base <baseRef> HEAD` when available so upstream commits on `<baseRef>`
 * are not misattributed to the current branch; falls back to `<baseRef>` on shallow clones.
 */
export function getChangedLinesByAbsPath(baseRef, cwd = process.cwd(), scopePaths = []) {
  const repoRoot = resolveGitRepoRoot(cwd);
  let diffBase = baseRef;
  try {
    const mb = execFileSync('git', ['merge-base', baseRef, 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    if (mb) diffBase = mb;
  } catch {
    // Shallow clone or ref without common ancestor; diff directly against baseRef.
  }

  const gitArgs = [
    '--no-pager',
    '-c',
    'core.quotepath=false',
    'diff',
    '--unified=0',
    '--inter-hunk-context=0',
    '--no-color',
    '--no-ext-diff',
    '--no-textconv',
    '--no-relative',
    '--src-prefix=a/',
    '--dst-prefix=b/',
    '--diff-filter=ACMR',
    diffBase,
  ];
  if (scopePaths.length) {
    gitArgs.push('--', ...scopePaths.map((p) => relative(repoRoot, resolve(cwd, p)) || '.'));
  }

  const diffText = execFileSync('git', gitArgs, {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const relMap = parseUnifiedDiff(diffText);
  const absMap = new Map();
  for (const [relPath, lineSet] of relMap.entries()) {
    if (!lineSet.size && !lineSet.gaps?.size) continue;
    const absPath = resolve(repoRoot, relPath);
    if (existsSync(absPath)) absMap.set(absPath, lineSet);
  }

  // Also include untracked non-ignored files when running locally before `git add`.
  const untrackedArgs = ['--no-pager', '-c', 'core.quotepath=false', 'ls-files', '--others', '--exclude-standard'];
  if (scopePaths.length) {
    untrackedArgs.push('--', ...scopePaths.map((p) => relative(repoRoot, resolve(cwd, p)) || '.'));
  }
  const untrackedOut = execFileSync('git', untrackedArgs, {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const rawRel of untrackedOut.split('\n')) {
    const relPath = rawRel.trim();
    if (!relPath || !isLintableFile(relPath)) continue;
    if (relPath.split('/').some((seg) => SKIP_DIRS.has(seg))) continue;
    const absPath = resolve(repoRoot, relPath);
    if (!existsSync(absPath) || absMap.has(absPath)) continue;
    const lineCount = readFileSync(absPath, 'utf8').split('\n').length;
    const allLines = new Set();
    for (let ln = 1; ln <= lineCount; ln++) allLines.add(ln);
    absMap.set(absPath, allLines);
  }

  return { repoRoot, changedByAbsPath: absMap };
}

function violationTouchesChangedLines(v, changedLines) {
  if (v.closeGapSpan && changedLines.closingGaps) {
    for (const n of changedLines.closingGaps) {
      if (n >= v.closeGapSpan[0] && n < v.closeGapSpan[1]) return true;
    }
  }
  for (const [s, e] of v.extraSpans ?? []) {
    if (spanTouchesChangedLines(s, e, v.line, changedLines)) return true;
  }
  return spanTouchesChangedLines(v.spanStart, v.spanEnd, v.line, changedLines);
}

function spanTouchesChangedLines(spanStart, spanEnd, line, changedLines) {
  const v = { spanStart, spanEnd, line };
  for (let ln = v.spanStart; ln <= v.spanEnd; ln++) {
    if (changedLines.has(ln)) return true;
  }
  if (changedLines.has(v.line)) return true;
  // A deletion point counts only when it falls strictly inside the span: after the span's first
  // line starts (gap N >= spanStart) and before its last line ends (N + 1 <= spanEnd). A
  // deletion touching the span's edge cannot have changed what the element is.
  if (changedLines.gaps) {
    for (const n of changedLines.gaps) {
      if (n >= v.spanStart && n < v.spanEnd) return true;
    }
  }
  return false;
}

export function lintPaths(paths, options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const allowlist = options.allowlist ?? [];
  const rules = options.rules ?? ALL_RULE_IDS;

  let repoRoot = null;
  let changedByAbsPath = null;
  if (options.base) {
    const res = getChangedLinesByAbsPath(options.base, cwd, paths);
    repoRoot = res.repoRoot;
    changedByAbsPath = res.changedByAbsPath;
  }

  const filesToCheck = [];
  if (changedByAbsPath) {
    for (const absPath of [...changedByAbsPath.keys()].sort()) {
      if (isLintableFile(absPath)) filesToCheck.push(absPath);
    }
  } else {
    for (const root of paths) {
      const absRoot = resolve(cwd, root);
      for (const f of walk(absRoot)) filesToCheck.push(f);
    }
  }

  const violations = [];
  let files = 0;

  for (const absPath of filesToCheck) {
    const displayPath = toPosix(relative(cwd, absPath) || absPath);
    const candidateAllowPaths = [displayPath];
    if (repoRoot) candidateAllowPaths.push(toPosix(relative(repoRoot, absPath)));

    files++;
    const src = readFileSync(absPath, 'utf8');
    const entries = lintSourceEntries(src, displayPath, { rules });
    const changedLines = changedByAbsPath?.get(absPath) ?? null;

    for (const v of entries) {
      if (changedLines && !violationTouchesChangedLines(v, changedLines)) continue;
      if (isAllowlisted(allowlist, candidateAllowPaths, v.rule)) continue;
      violations.push(formatViolation(v));
    }
  }

  return { violations, files };
}

function usageText() {
  return [
    'usage: node check.mjs [options] [<template-dir-or-file>...]',
    '',
    'Options:',
    '  --base <git-ref>        Diff-scoped ratchet: fail only on lines added/modified since <git-ref>',
    '  --files <path...>       Explicit files or directories to lint (alternative to positional args)',
    '  --allowlist <file>      File of allowed paths/globs (optional "<glob>:<rule1,rule2>")',
    '  --rules <r1,r2,...>     Comma-separated subset of rules to run',
    '  --exclude-rules <...>   Comma-separated rules to skip',
    '  --list-rules            Print rule IDs and exit 0',
    '  --cwd <dir>             Working directory for git diff and relative paths',
    '  -h, --help              Show this help text',
  ].join('\n');
}

function parseCliArgs(argv) {
  const opts = {
    base: null,
    allowlistFile: null,
    rules: null,
    excludeRules: [],
    listRules: false,
    help: false,
    cwd: process.cwd(),
    paths: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--list-rules') {
      opts.listRules = true;
    } else if (arg === '--base') {
      if (i + 1 >= argv.length) throw new Error('--base requires a git ref');
      opts.base = argv[++i];
    } else if (arg.startsWith('--base=')) {
      opts.base = arg.slice('--base='.length);
    } else if (arg === '--allowlist') {
      if (i + 1 >= argv.length) throw new Error('--allowlist requires a file path');
      opts.allowlistFile = argv[++i];
    } else if (arg.startsWith('--allowlist=')) {
      opts.allowlistFile = arg.slice('--allowlist='.length);
    } else if (arg === '--rules') {
      if (i + 1 >= argv.length) throw new Error('--rules requires a comma-separated list');
      opts.rules = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg.startsWith('--rules=')) {
      opts.rules = arg.slice('--rules='.length).split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg === '--exclude-rules') {
      if (i + 1 >= argv.length) throw new Error('--exclude-rules requires a comma-separated list');
      opts.excludeRules.push(...argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg.startsWith('--exclude-rules=')) {
      opts.excludeRules.push(...arg.slice('--exclude-rules='.length).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg === '--cwd') {
      if (i + 1 >= argv.length) throw new Error('--cwd requires a directory');
      opts.cwd = resolve(argv[++i]);
    } else if (arg.startsWith('--cwd=')) {
      opts.cwd = resolve(arg.slice('--cwd='.length));
    } else if (arg === '--files') {
      while (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        opts.paths.push(argv[++i]);
      }
    } else if (arg === '--') {
      opts.paths.push(...argv.slice(i + 1));
      break;
    } else if (arg.startsWith('-')) {
      throw new Error(`unknown option: ${arg}`);
    } else {
      opts.paths.push(arg);
    }
  }

  return opts;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let opts;
  try {
    opts = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`template lint: ${err.message}`);
    console.error(usageText());
    process.exit(2);
  }

  if (opts.help) {
    console.log(usageText());
    process.exit(0);
  }

  if (opts.listRules) {
    for (const id of ALL_RULE_IDS) {
      const r = RULES[id];
      console.log(`${r.id}\t(${r.policy})\t${r.summary}`);
    }
    process.exit(0);
  }

  if (!opts.base && !opts.paths.length) {
    console.error(usageText());
    process.exit(2);
  }

  const selectedRules = (opts.rules ?? ALL_RULE_IDS).filter((r) => !opts.excludeRules.includes(r));
  for (const r of [...(opts.rules ?? []), ...opts.excludeRules]) {
    if (!(r in RULES)) {
      console.error(`template lint: unknown rule "${r}" (available: ${ALL_RULE_IDS.join(', ')})`);
      process.exit(2);
    }
  }

  let allowlist = [];
  if (opts.allowlistFile) {
    const absAllow = resolve(opts.cwd, opts.allowlistFile);
    if (!existsSync(absAllow)) {
      console.error(`template lint: allowlist not found: ${opts.allowlistFile}`);
      process.exit(2);
    }
    allowlist = parseAllowlist(readFileSync(absAllow, 'utf8'));
  }

  try {
    const { violations, files } = lintPaths(opts.paths, {
      cwd: opts.cwd,
      base: opts.base,
      allowlist,
      rules: selectedRules,
    });
    for (const v of violations) console.log(v);
    const scopeNote = opts.base ? ` (diff vs ${opts.base})` : '';
    console.error(`template lint${scopeNote}: ${files} file(s), ${violations.length} violation(s)`);
    process.exit(violations.length ? 1 : 0);
  } catch (err) {
    console.error(`template lint: ${err.message}`);
    process.exit(2);
  }
}

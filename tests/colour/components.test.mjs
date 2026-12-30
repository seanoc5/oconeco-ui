// Opt-in components.css check (issue #394, scope item 5 of #348).
// Run: node --test "tests/colour/components.test.mjs"    (no dependencies; the CI `colour` job runs the glob)
//
// What it holds, for oconeco-ui-lib/.../css/components.css:
//   1. Coverage: every component class the library's templates, JS and Kotlin helpers emit is defined.
//      Remove a class from the file and this fails (the self-test below proves it on a weakened copy).
//   2. Opt-in: nothing in the library loads the file, and every selector starts with a class name, so
//      an app that does not load it sees no change and an app that does is not restyled on bare elements.
//   3. Theme tokens only: no literal colour, not even as a var() fallback.
//   4. Per theme (all of themes.css): text >= 4.5:1 on its fill, button/input border >= 3:1, a 2px --accent
//      focus ring >= 3:1 on every page tint, every control >= 24px tall. States checked: rest, hover, disabled.
// Try a weakened copy: COMPONENTS_CSS=/path/to/weakened.css node --test tests/colour/components.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const LIB = new URL("../../oconeco-ui-lib/src/main/", import.meta.url).pathname;
const CSS_DIR = join(LIB, "resources/static/oconeco/css");
const file = process.env.COMPONENTS_CSS ?? join(CSS_DIR, "components.css");
const themesFile = process.env.THEMES_CSS ?? join(CSS_DIR, "themes.css");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const cssText = strip(readFileSync(file, "utf8"));

// ---- Classes the app must still supply itself ----------------------------------------------------
// None today. Add `"class-name": "why components.css leaves it out"` only with a reason; the coverage
// test then skips it. (.ui-badge* is not listed because field.css, which the field fragments need, owns it.)
export const APP_SUPPLIED = {};

// ---- Parsing ------------------------------------------------------------------------------------
/**
 * [{selectors: [".a", ".a:hover"], decls: {color: "var(--ink)"}}] in source order.
 * components.css is `@layer theme, base, components, utilities;` plus one `@layer components { ... }`
 * wrapper (oconeco-ui#394): the statement is dropped and the wrapper unwrapped, so every rule inside is
 * returned. Any other at-rule throws, so a new construct cannot silently hide rules from the checks.
 */
export function parseRules(css) {
  const rules = [];
  const body = strip(css).replace(/@layer\s+[\w\s,.-]+;/g, "");
  let i = 0;
  while (i < body.length) {
    const open = body.indexOf("{", i);
    if (open < 0) break;
    const head = body.slice(i, open).trim();
    if (/^@layer\s+components$/.test(head)) { i = open + 1; continue; } // enter the wrapper
    if (head.startsWith("@")) throw new Error(`parseRules: unsupported at-rule "${head}"`);
    const close = body.indexOf("}", open);
    const inner = body.slice(open + 1, close);
    if (inner.includes("{")) throw new Error(`parseRules: nested block after "${head}"`);
    const decls = {};
    for (const d of inner.split(";")) {
      const j = d.indexOf(":");
      if (j > 0) decls[d.slice(0, j).trim()] = d.slice(j + 1).trim();
    }
    rules.push({ selectors: head.split(",").map((x) => x.trim()).filter(Boolean), decls });
    i = close + 1;
    while (/^\s*}/.test(body.slice(i))) i = body.indexOf("}", i) + 1; // the wrapper's closing brace
  }
  return rules;
}

/** Class names a stylesheet defines (every `.name` in a selector). */
export function definedClasses(css) {
  const out = new Set();
  for (const r of parseRules(css)) for (const s of r.selectors) for (const m of s.matchAll(/\.([a-zA-Z][\w-]*)/g)) out.add(m[1]);
  return out;
}

const COMPONENT = /(?<![\w-])(?:btn-[a-z][a-z0-9-]*|badge(?:-[a-z][a-z0-9-]*)?|ui-input|ui-select|empty-state)(?![\w-])/g;
function* walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

/** Component classes the library emits: tokens in templates, Kotlin and JS, plus btn('kind', ...) kinds. */
export function emittedClasses() {
  const found = new Map(); // class -> first file
  const add = (c, f) => { if (!found.has(c)) found.set(c, f); };
  for (const p of walk(LIB)) {
    if (!/\.(html|kt|js)$/.test(p) || p.includes("/vendor/")) continue;
    const text = readFileSync(p, "utf8");
    for (const m of text.matchAll(COMPONENT)) add(m[0], p.slice(LIB.length));
    // button.html builds `btn-${kind}`; the kinds are the first argument of each btn(...) call.
    for (const m of text.matchAll(/button\s*::\s*btn\(\s*'([a-z-]+)'/g)) add(`btn-${m[1]}`, p.slice(LIB.length));
  }
  // button.html documents the four kinds it accepts, so they are required even with no caller yet.
  for (const k of ["primary", "secondary", "quiet", "danger"]) add(`btn-${k}`, "templates/oconeco/button.html");
  return found;
}

export function missingClasses(css, emitted = emittedClasses()) {
  const have = definedClasses(css);
  return [...emitted].filter(([c]) => !have.has(c) && !(c in APP_SUPPLIED)).map(([c, f]) => `.${c} (emitted in ${f})`);
}

// ---- Themes -------------------------------------------------------------------------------------
const themes = {};
for (const m of strip(readFileSync(themesFile, "utf8")).matchAll(/((?:\[data-theme="[a-z0-9-]+"\]\s*,?\s*)+)\{([^}]*)\}/g)) {
  for (const id of [...m[1].matchAll(/data-theme="([a-z0-9-]+)"/g)].map((x) => x[1])) {
    themes[id] ??= {};
    for (const d of m[2].matchAll(/--([a-z0-9-]+)\s*:\s*(#[0-9A-Fa-f]{6})\s*;/g)) themes[id][d[1]] = d[2].toUpperCase();
  }
}
const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = (h) => 0.2126 * lin(parseInt(h.slice(1, 3), 16)) + 0.7152 * lin(parseInt(h.slice(3, 5), 16)) + 0.0722 * lin(parseInt(h.slice(5, 7), 16));
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// ---- Cascade: class x state -> declarations ------------------------------------------------------
const STATES = ["rest", "hover", "disabled"];
const PSEUDO = { ":hover": "hover", ":disabled": "disabled", ":focus-visible": "focus", "::placeholder": "placeholder" };
const BADGE_VARIANT = /^badge-/;

/** Own declarations per "class|state", merged in source order. */
export function ownDecls(css) {
  const own = {};
  for (const r of parseRules(css)) {
    for (const sel of r.selectors) {
      const m = sel.match(/^\.([\w-]+)((?:::?[\w-]+)?)$/);
      if (!m) continue; // the selector test reports these
      const state = m[2] ? PSEUDO[m[2]] ?? m[2] : "rest";
      Object.assign((own[`${m[1]}|${state}`] ??= {}), r.decls);
    }
  }
  return own;
}

/** What a control looks like in `state`: rest, plus hover/disabled/focus overrides; badge-x layers on .badge. */
export function effective(own, cls, state) {
  const layers = [];
  if (BADGE_VARIANT.test(cls)) layers.push(own["badge|rest"]);
  layers.push(own[`${cls}|rest`]);
  if (state !== "rest") {
    if (BADGE_VARIANT.test(cls)) layers.push(own[`badge|${state}`]);
    layers.push(own[`${cls}|${state}`]);
  }
  return Object.assign({}, ...layers.filter(Boolean));
}

const tokenOf = (v) => v?.match(/^var\(\s*--([a-z0-9-]+)\s*\)$/)?.[1];
const BUTTONS = ["btn-primary", "btn-secondary", "btn-quiet", "btn-danger"];
const FIELDS = ["ui-input", "ui-select"];
const BADGES = ["badge", "badge-ok", "badge-warn", "badge-bad", "badge-accent"];
const TEXT_ONLY = ["empty-state", "btn-kbd-hint"];
const CONTROLS = [...BUTTONS, ...FIELDS];
const SURFACES = ["page", "surface", "surface-2", "band"]; // where an unfilled control or note can sit

const remPx = (v) => (v?.endsWith("rem") ? parseFloat(v) * 16 : v?.endsWith("px") ? parseFloat(v) : NaN);

/** Every contrast, focus and size problem for one theme, as readable strings. */
export function themeProblems(css, id, t) {
  const own = ownDecls(css);
  const problems = [];
  const tok = (cls, state, prop, d) => {
    const v = d[prop];
    const name = tokenOf(v);
    if (name && !t[name]) problems.push(`${id}: .${cls} ${state} ${prop} uses --${name}, which this theme does not define`);
    return name ? t[name] : null;
  };
  for (const cls of [...CONTROLS, ...BADGES, ...TEXT_ONLY]) {
    for (const state of STATES) {
      if ((state === "hover" && !BUTTONS.includes(cls)) || (state === "disabled" && ![...BUTTONS, ...FIELDS].includes(cls))) continue;
      const d = effective(own, cls, state);
      const where = `.${cls}${state === "rest" ? "" : ":" + state}`;
      const fg = tok(cls, state, "color", d);
      if (cls === "btn-kbd-hint") continue; // inherits its button's colours, so the button rows cover it
      if (!fg) { problems.push(`${id}: ${where} sets no theme-token color`); continue; }
      const bgDecl = d.background ?? d["background-color"];
      const bgName = tokenOf(bgDecl);
      const bgs = bgName ? [[bgName, t[bgName]]] : bgDecl === "transparent" || !bgDecl ? SURFACES.map((n) => [n, t[n]]) : [];
      if (!bgs.length) problems.push(`${id}: ${where} background ${bgDecl} is not a theme token`);
      for (const [n, hex] of bgs) {
        const r = ratio(fg, hex);
        if (r < 4.5) problems.push(`${id}: ${where} text ${fg} on --${n} ${hex} is ${r.toFixed(2)}:1 (< 4.5:1)`);
      }
      // Control edges: a button/input border must be seen against the page tint unless it is a deliberately borderless quiet button.
      // `border-color: var(--x)` or the shorthand `border: 1px solid var(--x)` both count.
      const borderDecl = d["border-color"] ?? d.border?.match(/var\(--[a-z0-9-]+\)/)?.[0];
      const border = tok(cls, state, "border-color", { "border-color": borderDecl });
      if (state === "rest" && [...FIELDS, "btn-primary", "btn-secondary", "btn-danger"].includes(cls)) {
        if (!border) problems.push(`${id}: ${where} has no theme-token border-color`);
        else for (const n of ["page", "surface"]) {
          const r = ratio(border, t[n]);
          if (r < 3) problems.push(`${id}: ${where} border ${borderDecl} ${border} on --${n} ${t[n]} is ${r.toFixed(2)}:1 (< 3:1)`);
        }
      }
    }
  }
  // Focus ring on every interactive control.
  for (const cls of CONTROLS) {
    const d = effective(own, cls, "focus");
    const m = d.outline?.match(/^(\d+)px\s+solid\s+var\(--([a-z0-9-]+)\)$/);
    if (!m) { problems.push(`${id}: .${cls}:focus-visible has no "Npx solid var(--token)" outline (got ${d.outline})`); continue; }
    if (+m[1] < 2) problems.push(`${id}: .${cls}:focus-visible outline is ${m[1]}px (< 2px)`);
    for (const n of SURFACES) {
      const r = ratio(t[m[2]], t[n]);
      if (r < 3) problems.push(`${id}: .${cls}:focus-visible ring --${m[2]} ${t[m[2]]} on --${n} ${t[n]} is ${r.toFixed(2)}:1 (< 3:1)`);
    }
    const px = remPx(effective(own, cls, "rest")["min-height"]);
    if (!(px >= 24)) problems.push(`${id}: .${cls} min-height ${effective(own, cls, "rest")["min-height"]} is not >= 24px`);
  }
  // Placeholder text is text too.
  const ph = tokenOf(own["ui-input|placeholder"]?.color);
  if (!ph) problems.push(`${id}: .ui-input::placeholder sets no theme-token color`);
  else if (ratio(t[ph], t.surface) < 4.5) problems.push(`${id}: .ui-input placeholder --${ph} on --surface is ${ratio(t[ph], t.surface).toFixed(2)}:1 (< 4.5:1)`);
  return problems;
}

// ---- Tests --------------------------------------------------------------------------------------
test("components.css defines every component class the library emits", () => {
  const emitted = emittedClasses();
  assert.ok(emitted.size >= 12, `scanner found only ${[...emitted.keys()]}`);
  for (const c of ["btn-primary", "btn-quiet", "badge", "badge-ok", "badge-accent", "ui-input", "ui-select", "empty-state"])
    assert.ok(emitted.has(c), `scanner no longer sees .${c}; the check is blind`);
  const missing = missingClasses(cssText, emitted);
  assert.deepEqual(missing, [], "\nmissing from components.css:\n" + missing.join("\n"));
});

test("self-test: removing a class from the file fails the coverage check", () => {
  const weakened = cssText.replace(/\.btn-danger\b/g, ".btn-dangerous").replace(/\.badge-warn\b/g, ".badge-warning");
  assert.notEqual(weakened, cssText, "self-test weakening changed nothing");
  const missing = missingClasses(weakened);
  assert.ok(missing.some((m) => m.startsWith(".btn-danger ")), `expected .btn-danger to be reported, got ${missing}`);
  assert.ok(missing.some((m) => m.startsWith(".badge-warn ")), `expected .badge-warn to be reported, got ${missing}`);
});

test("layer: order statement first, every rule inside @layer components, parser sees every rule", () => {
  assert.match(cssText.trim(), /^@layer theme, base, components, utilities;/, "the layer order line must come first");
  assert.equal((cssText.match(/@layer components\s*\{/g) ?? []).length, 1, "exactly one @layer components wrapper");
  assert.equal(cssText.match(/@[a-z-]+/g).filter((a) => a !== "@layer").length, 0, "no other at-rule");
  // Every `{` is either the wrapper's or a rule's: if the parser dropped a rule the counts differ.
  const braces = (cssText.match(/\{/g) ?? []).length;
  assert.equal(parseRules(cssText).length, braces - 1, "parseRules lost a rule");
  const tail = cssText.trim();
  assert.ok(tail.endsWith("}") && !/}\s*@layer/.test(tail), "nothing after the wrapper");
  assert.equal(parseRules("a { color: red } .b { color: blue }").length, 2);
  assert.throws(() => parseRules("@media print { .a { color: red } }"), /unsupported at-rule/);
});

test("opt-in: no library template, script, stylesheet or Kotlin file loads components.css", () => {
  const loaders = [];
  for (const p of walk(LIB)) {
    if (p.endsWith("/components.css") || p.includes("/vendor/")) continue;
    if (/\.(html|kt|js|css|properties|ya?ml)$/.test(p) && readFileSync(p, "utf8").includes("components.css")) loaders.push(p.slice(LIB.length));
  }
  assert.deepEqual(loaders, [], "components.css is opt-in; these files mention it:\n" + loaders.join("\n"));
});

test("opt-in: every selector starts with a component class, so no bare element is restyled", () => {
  const bad = [];
  const allowed = /^\.(btn-[a-z-]+|badge(-[a-z-]+)?|ui-input|ui-select|empty-state)(::?[a-z-]+)?$/;
  for (const r of parseRules(cssText)) for (const s of r.selectors) if (!allowed.test(s)) bad.push(s);
  assert.deepEqual(bad, []);
  assert.doesNotMatch(cssText, /@import|:root|\[data-theme/, "components.css must not redefine tokens or import");
});

test("theme tokens only: no literal colour in components.css", () => {
  const raw = strip(readFileSync(file, "utf8"));
  assert.doesNotMatch(raw, /#[0-9a-fA-F]{3,8}\b/, "hex colour");
  assert.doesNotMatch(raw, /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix)\(/, "colour function");
  const named = raw.match(/\b(?:color|background|background-color|border|border-color|outline|box-shadow)\s*:[^;]*\b(?:white|black|red|green|blue|gray|grey|yellow|orange|purple|navy|teal|silver)\b/i);
  assert.equal(named, null, `named colour in: ${named?.[0]}`);
  for (const m of raw.matchAll(/var\(([^)]*)\)/g)) assert.match(m[1].trim(), /^--[a-z0-9-]+$/, `var() with a fallback: var(${m[1]})`);
});

test("every theme: text >= 4.5:1, borders >= 3:1, 2px focus ring >= 3:1, controls >= 24px", () => {
  assert.ok(Object.keys(themes).length >= 9, `expected >= 9 themes, found ${Object.keys(themes)}`);
  const problems = [];
  for (const [id, t] of Object.entries(themes)) problems.push(...themeProblems(cssText, id, t));
  assert.deepEqual(problems, [], "\n" + problems.join("\n"));
});

test("self-test: a weak focus ring, a low-contrast pair and a short control are all reported", () => {
  const weak = cssText
    .replace(/outline: 2px solid var\(--accent\)/, "outline: 1px solid var(--line)")
    .replace(/\.btn-secondary \{ background: var\(--surface\); color: var\(--ink\);/, ".btn-secondary { background: var(--surface); color: var(--surface);")
    .replace(/min-height: 2rem;\n    padding: 0\.25rem 0\.5rem;/, "min-height: 1rem;\n    padding: 0.25rem 0.5rem;");
  for (const [what, re] of [["outline", /outline: 2px solid var\(--accent\)/], ["colour", /\.btn-secondary \{ background: var\(--surface\); color: var\(--ink\);/], ["height", /min-height: 2rem;\n    padding: 0\.25rem 0\.5rem;/]])
    assert.match(cssText, re, `self-test: the ${what} weakening no longer matches components.css`);
  const found = Object.entries(themes).flatMap(([id, t]) => themeProblems(weak, id, t));
  assert.ok(found.some((p) => /focus-visible/.test(p)), "weak focus ring not reported");
  assert.ok(found.some((p) => /\.btn-secondary text .* \(< 4\.5:1\)/.test(p)), "low-contrast pair not reported");
  assert.ok(found.some((p) => /min-height/.test(p)), "short control not reported");
});

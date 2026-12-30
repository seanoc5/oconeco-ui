const path = require('path');
const { pathToFileURL } = require('url');

// file:// URL of a fixture page, told which htmx build to load (see fixtures/load.js).
function fixtureUrl(name, testInfo) {
  const htmxDir = testInfo.project.metadata.htmxDir;
  return pathToFileURL(path.join(__dirname, '..', 'fixtures', name)).href + '?htmx=' + htmxDir;
}

// Swaps `html` into `target` through a real htmx request (stubbed at /__frag), so htmx evaluates its
// <script> tags and fires htmx:load the way a boosted navigation does. Works on htmx 1.x and 2.x
// (htmx.swap exists only on 2.x). Call stubFrag(page) before page.goto: a route added only after
// the first navigation does not intercept a file:// page's XHR unless another route was set up first.
async function stubFrag(page) {
  const state = { html: '' };
  await page.route('**/__frag', (route) => route.fulfill({ status: 200, contentType: 'text/html', headers: { 'Access-Control-Allow-Origin': '*' }, body: state.html }));
  page.__frag = state;
}

async function swapIn(page, target, html, swapStyle = 'innerHTML') {
  if (!page.__frag) await stubFrag(page);
  page.__frag.html = html;
  // htmx initialises in its own timer after DOMContentLoaded; a request sent before that is refused.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
  await page.evaluate(([t, s]) => window.htmx.ajax('GET', '/__frag', { target: t, swap: s }), [target, swapStyle]);
}

module.exports = { fixtureUrl, swapIn, stubFrag };

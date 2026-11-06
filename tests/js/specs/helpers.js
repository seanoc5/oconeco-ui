const path = require('path');
const { pathToFileURL } = require('url');

// file:// URL of a fixture page, told which htmx build to load (see fixtures/load.js).
function fixtureUrl(name, testInfo) {
  const htmxDir = testInfo.project.metadata.htmxDir;
  return pathToFileURL(path.join(__dirname, '..', 'fixtures', name)).href + '?htmx=' + htmxDir;
}

module.exports = { fixtureUrl };

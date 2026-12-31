// Loads the scripts under test in the same order the apps' layouts do (htmx, tinykeys, keymap,
// then the widget). document.write keeps them synchronous, as in a real <head>.
(function () {
  var q = new URLSearchParams(location.search);
  var htmx = q.get('htmx') || 'htmx-2';
  var lib = '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js/';
  var scripts = ['../node_modules/' + htmx + '/dist/htmx.min.js',
                 '../node_modules/tinykeys/dist/tinykeys.umd.js',
                 lib + 'keymap.js'];
  var widgets = (document.currentScript.dataset.widgets || '').split(',').filter(Boolean).map(function (w) { return lib + w + '.js'; });
  // data-split-first: the widget scripts load BEFORE keymap.js (a layout that orders them the other way round).
  if (document.currentScript.dataset.splitFirst) scripts.splice(2, 1, ...widgets, lib + 'keymap.js');
  else scripts = scripts.concat(widgets);
  scripts.forEach(function (src) {
    document.write('<script src="' + src + '"><\/script>');
  });
})();

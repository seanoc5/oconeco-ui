# Border tokens before/after (oconeco-ui#207)

Screenshots: `<theme>-before.png` is origin/main's themes.css, `<theme>-after.png` is this PR's. They come from the static fixture `tests/screens/fixtures/theme-borders.html` (plain CSS doing what an app's bare `border`, `bg-band` and `divide-y` do), made by `tests/screens/theme-borders-shots.sh`, because no logged-in app was reachable from the worker. Real-app shots with `tests/screens/ux-shots.js` are still to be taken on the host.

## Region border (the colour a bare `border` resolves to): ratio on --page / on --surface

```
BEFORE (--line)
theme                line:page  line:surface  band:page  band:surface  surface-2:surface
charcoal                  1.24          1.46       1.14          1.34               1.08
ledger-green              1.24          1.40       1.11          1.26               1.05
public-record-blue        1.27          1.45       1.15          1.30               1.07
federal-teal              1.25          1.41       1.12          1.26               1.05
slate-indigo              1.24          1.42       1.14          1.30               1.07
honey-gold                1.24          1.39       1.15          1.28               1.05
paper                     1.23          1.34       1.09          1.19               1.04
night                     1.49          1.37       1.33          1.22               1.09
high-contrast             3.36          3.36       1.25          1.25               1.00

AFTER (--line, --hairline)
theme                line:page  line:surface  hairline:page  hairline:surface  band:page  band:surface  surface-2:surface
charcoal                  3.13          3.67           1.56              1.83       1.17          1.38               1.08
ledger-green              3.12          3.52           1.56              1.76       1.18          1.33               1.07
public-record-blue        3.12          3.55           1.56              1.77       1.18          1.34               1.07
federal-teal              3.10          3.49           1.56              1.76       1.17          1.32               1.07
slate-indigo              3.13          3.59           1.56              1.79       1.18          1.35               1.07
honey-gold                3.11          3.47           1.56              1.74       1.17          1.31               1.07
paper                     3.13          3.41           1.55              1.69       1.18          1.28               1.07
night                     3.38          3.11           1.71              1.57       1.33          1.22               1.09
high-contrast             3.36          3.36           3.36              3.36       1.25          1.25               1.12
```

## The CI check failing on a deliberately weakened token (charcoal --line put back to its old #D6D6CF)

```
    charcoal: --line #D6D6CF on --page #EDEDE8 is 1.24:1 (< 3:1)
    charcoal: --line #D6D6CF on --surface #FFFFFF is 1.46:1 (< 3:1)
    charcoal: --hairline is stronger than --line (they are swapped)
# pass 1
# fail 1
exit=1
```

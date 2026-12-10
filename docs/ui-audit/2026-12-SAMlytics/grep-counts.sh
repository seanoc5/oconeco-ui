#!/usr/bin/env bash
# Per-file UI-smell counts for a SAMlytics checkout (read-only). Usage: grep-counts.sh <repo-root>
# Output: TSV, one row per template/JS file with any non-zero count, then a TOTAL row.
R="${1:?repo root}"; T="$R/src/main/resources/templates"; J="$R/src/main/resources/static/js"
cols="file\tpanel\tstat\tarrow\tselect\ttitle_attr\tkeydown\tlocalStorage\thx_confirm\traw_table\tget_form\tbtn_ui\temoji"
printf "$cols\n"
c() { grep -cE -- "$1" "$2" 2>/dev/null || true; }
find "$T" "$J" -type f \( -name '*.html' -o -name '*.js' \) ! -name '*.min.js' | sort | while read -r f; do
  rel="${f#$R/src/main/resources/}"
  panel=$(grep -oE '(class|th:class|th:classappend)="([^"]* )?ui-panel( [^"]*)?"' "$f" | wc -l)
  stat=$(grep -oE '(class|th:class)="([^"]* )?ui-stat( [^"]*)?"' "$f" | wc -l)
  arrow=$(grep -oE '↗|&#8599;|&nearr;|&#x2197;' "$f" | wc -l)
  sel=$(grep -oE '<select\b' "$f" | wc -l)
  tt=$(grep -oE '(^|[[:space:]])(th:)?title="' "$f" | wc -l)
  kd=$(grep -oE "addEventListener\(['\"]key(down|up|press)['\"]" "$f" | wc -l)
  ls=$(grep -oE 'localStorage|sessionStorage' "$f" | wc -l)
  hc=$(grep -oE 'hx-confirm' "$f" | wc -l)
  rt=$(case "$rel" in templates/ui/*) echo 0;; *) grep -oE '<table\b' "$f" | wc -l;; esac)
  gf=$(grep -oE '<form[^>]*method="get"' "$f" | wc -l)
  bu=$(grep -oE '(class|th:class)="([^"]* )?ui-btn( [^"]*)?"' "$f" | wc -l)
  em=$(grep -oE '[👍👎⭐✅❌⚠📎🔖💡]' "$f" | wc -l)
  tot=$((panel+stat+arrow+sel+tt+kd+ls+hc+rt+gf+em))
  [ "$tot" -gt 0 ] && printf "%s\t%d\t%d\t%d\t%d\t%d\t%d\t%d\t%d\t%d\t%d\t%d\t%d\n" "$rel" $panel $stat $arrow $sel $tt $kd $ls $hc $rt $gf $bu $em
done | tee /dev/stderr | awk -F'\t' '{for(i=2;i<=NF;i++)s[i]+=$i} END{printf "TOTAL"; for(i=2;i<=13;i++)printf "\t%d",s[i]; printf "\n"}'

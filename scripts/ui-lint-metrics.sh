#!/usr/bin/env bash
# Shared UI template lint metrics & ratchet helper (oconeco-ui#282).
#
# Tracks the eight most-broken template rules across OconEco apps as per-metric ratchets
# (counts may hold or fall, never rise; existing debt never hard-fails CI unless a metric rises):
#   filter_button     -- `>Filter</button>` / submit input "Filter", or any submit button outside
#                        <noscript> inside a filter GET <form> (UI-FLT-04, oconeco-ui#191).
#   title_attr        -- `title=` or `th:title=` on any tag except <title> and <abbr> (UI-GEN-06,
#                        oconeco-ui#180 / #213: tooltips use oconeco/hover-card).
#   gold_text         -- gold/amber/`text-accent` text on a light surface (UI-COL-07, UI-COL-01).
#                        Palette-aware via --app:
#                          shared-themes (default): literal text-(amber|yellow)-* + inline gold hex
#                          corpusminder:            shared-themes + text-accent in app templates
#                                                   (legacy cm-navy-amber/light themes set gold --accent)
#                          fand-app:                shared-themes + daisyUI text-warning
#                          SAMlytics / civicstrata / spring-search-tempo:
#                                                   shared-themes + Bootstrap text-warning(-emphasis)
#   hand_filter_form  -- GET <form> with filter inputs (<select>/<input>) outside oconeco/filters
#                        and oconeco/table-search (missing `data-filters-form`; UI-FLT-01, #191/#192).
#                        Opt-out for non-filter GET action forms: `data-not-filter-form="<reason>"`.
#   page_size_select  -- hand-written `<select name="size">` or `<select name="*_size">` outside the
#                        shared pager's `<select data-pager-size>` (UI-PGR-05, oconeco-ui#193).
#   long_ago_date     -- relative "... ago" date formatting in templates instead of Cell.agoCompact /
#                        Cell.dateCompact / Cell.dateStacked (UI-TBL-09, UI-TBL-17, #176/#179).
#   muted_td          -- a `<td>` tag carrying `text-ink-muted` (P3: table cells are text-ink; muted ink is
#                        for secondary metadata only, oconeco-ui#498). Opt-out for a cell that really is
#                        secondary metadata (date, id, hint): `data-allow-muted-td="<reason>"` on the <td>.
#   small_title       -- an `<h2>`/`<h3>` tag carrying `text-sm font-semibold` (P3: panel titles are
#                        `text-base font-bold`, #242/#498). Opt-out: `data-allow-small-title="<reason>"`.
#
# Usage:
#   ui-lint-metrics.sh [--app <name>] <templates-dir-or-file>...
#       Print `metric=count` for all eight metrics.
#   ui-lint-metrics.sh [--app <name>] --count <metric> <templates-dir-or-file>...
#       Print the integer count for a single metric (plugs into an app's scripts/ci/ui-lint.sh).
#   ui-lint-metrics.sh [--app <name>] --list [<metric>] <templates-dir-or-file>...
#       Print `file:line: [metric] detail` for each match (all metrics, or one metric).
#   ui-lint-metrics.sh [--app <name>] --baseline <file> [--update-baseline] <templates-dir-or-file>...
#       Compare counts against <file> (exit 1 only if any metric rose; exit 0 if all held or fell).
#       With --update-baseline, write/update the eight metric entries in <file> (preserving other keys).

set -euo pipefail

APP="shared-themes"
MODE="summary"
TARGET_METRIC=""
BASELINE_FILE=""
UPDATE_BASELINE=0
PATHS=()

METRICS=(filter_button title_attr gold_text hand_filter_form page_size_select long_ago_date muted_td small_title)

usage() {
  sed -n '2,42s/^# \{0,1\}//p' "$0" >&2
  exit 2
}

is_known_metric() {
  local m="$1" k
  for k in "${METRICS[@]}"; do
    [ "$k" = "$m" ] && return 0
  done
  return 1
}

while [ $# -gt 0 ]; do
  case "$1" in
    --app)
      [ $# -ge 2 ] || usage
      APP="$2"
      shift 2
      ;;
    --app=*)
      APP="${1#--app=}"
      shift
      ;;
    --count)
      [ $# -ge 2 ] || usage
      MODE="count"
      TARGET_METRIC="$2"
      shift 2
      ;;
    --list)
      MODE="list"
      if [ $# -ge 2 ] && is_known_metric "$2"; then
        TARGET_METRIC="$2"
        shift 2
      else
        shift
      fi
      ;;
    --baseline)
      [ $# -ge 2 ] || usage
      MODE="baseline"
      BASELINE_FILE="$2"
      shift 2
      ;;
    --update-baseline)
      UPDATE_BASELINE=1
      shift
      ;;
    -h|--help)
      usage
      ;;
    --)
      shift
      while [ $# -gt 0 ]; do PATHS+=("$1"); shift; done
      ;;
    -*)
      echo "::error::Unknown option: $1" >&2
      usage
      ;;
    *)
      PATHS+=("$1")
      shift
      ;;
  esac
done

if [ "${#PATHS[@]}" -eq 0 ]; then
  echo "::error::At least one template directory or file is required." >&2
  usage
fi

if [ -n "$TARGET_METRIC" ] && ! is_known_metric "$TARGET_METRIC"; then
  echo "::error::Unknown metric '$TARGET_METRIC' (expected one of: ${METRICS[*]})" >&2
  exit 2
fi

APP_NORM="$(printf '%s' "$APP" | tr '[:upper:]' '[:lower:]')"
case "$APP_NORM" in
  shared-themes|oconeco-ui|lib) APP_NORM="shared-themes" ;;
  corpusminder|corpusminder-spring) APP_NORM="corpusminder" ;;
  fand-app|fand) APP_NORM="fand-app" ;;
  samlytics|civicstrata|spring-search-tempo) ;;
  *)
    echo "::error::Unknown --app palette '$APP' (expected: shared-themes, corpusminder, fand-app, SAMlytics, civicstrata, spring-search-tempo)" >&2
    exit 2
    ;;
esac

for p in "${PATHS[@]}"; do
  if [ ! -e "$p" ]; then
    echo "::error::Template path not found: $p" >&2
    exit 1
  fi
done

run_scanner() {
  local emit_mode="$1"
  local only_metric="$2"
  perl -e '
    use strict;
    use warnings;
    use File::Find;

    my ($app, $emit, $only, @roots) = @ARGV;
    my @metrics = qw(filter_button title_attr gold_text hand_filter_form page_size_select long_ago_date muted_td small_title);
    my %counts = map { $_ => 0 } @metrics;

    my @files;
    for my $r (@roots) {
      if (-f $r) {
        push @files, $r;
      } elsif (-d $r) {
        find({
          wanted => sub { push @files, $File::Find::name if -f $_ && /\.html?$/i; },
          no_chdir => 1,
        }, $r);
      }
    }
    @files = sort @files;

    sub line_at {
      my ($text_ref, $pos) = @_;
      return 1 + (substr($$text_ref, 0, $pos) =~ tr/\n//);
    }

    sub one_line {
      my ($s) = @_;
      $s =~ s/\s+/ /g;
      $s =~ s/^\s+|\s+$//g;
      return length($s) > 120 ? substr($s, 0, 117) . "..." : $s;
    }

    sub keep_newlines {
      my ($s) = @_;
      $s =~ tr/\n//cd;
      return $s;
    }

    for my $f (@files) {
      open my $fh, "<:utf8", $f or die "cannot read $f: $!\n";
      local $/;
      my $raw = <$fh>;
      close $fh;

      # Preserve line offsets while blanking HTML/Thymeleaf comments.
      my $no_comments = $raw;
      $no_comments =~ s/<!--.*?-->/keep_newlines($&)/gse;

      # Version with <noscript>...</noscript> also blanked (UI-FLT-04 allows <noscript> Apply).
      my $no_noscript = $no_comments;
      $no_noscript =~ s/<noscript\b[^>]*>.*?<\/noscript>/keep_newlines($&)/gise;

      my $in_lib = ($f =~ m{(?:^|/)oconeco-ui-lib/}) ? 1 : 0;
      my @hits;

      # 1. filter_button (UI-FLT-04, #191)
      if (!$only || $only eq "filter_button") {
        my @covered_ranges;
        while ($no_noscript =~ /<form\b((?:[^>"'\'']|"[^"]*"|'\''[^'\'']*'\'')*)>(.*?)<\/form>/gis) {
          my ($fa, $body) = ($1, $2);
          my $form_start = $-[0];
          my $body_start = $-[2];
          my $form_end   = $+[0];
          next if $fa =~ /\b(?:th:)?method\s*=\s*["'\''](?:post|put|patch|delete)["'\'']/i;
          next if $fa =~ /\b(?:th:|data-)?hx-(?:post|put|patch|delete)\s*=/i;
          next if $fa =~ /\bdata-not-filter-form\b/i;

          my $is_filter_form = ($fa =~ /\bdata-filters-form\b|\bdata-view-prefs-source\b|filter/i) ? 1 : 0;
          while ($body =~ /(<button\b((?:[^>"'\'']|"[^"]*"|'\''[^'\'']*'\'')*)>(.*?)<\/button>)|(<input\b((?:[^>"'\'']|"[^"]*"|'\''[^'\'']*'\'')*)>)/gis) {
            my $rel_pos = $-[0];
            my $snippet = $&;
            if (defined $1) {
              my ($ba, $bt) = ($2, $3);
              next if $ba =~ /\btype\s*=\s*["'\''](?:button|reset)["'\'']/i;
              my $label = $bt;
              $label =~ s/<[^>]+>//g;
              $label =~ s/\s+/ /g;
              $label =~ s/^\s+|\s+$//g;
              if ($label =~ /^(?:Filter|Apply)$/i || $is_filter_form) {
                push @hits, [line_at(\$no_noscript, $body_start + $rel_pos), "filter_button", one_line($snippet)];
              }
            } else {
              my $ia = $5;
              next unless $ia =~ /\btype\s*=\s*["'\'']submit["'\'']/i;
              my ($val) = ($ia =~ /\bvalue\s*=\s*["'\'']([^"'\'']*)["'\'']/i);
              $val //= "";
              $val =~ s/^\s+|\s+$//g;
              if ($val =~ /^(?:Filter|Apply)$/i || $is_filter_form) {
                push @hits, [line_at(\$no_noscript, $body_start + $rel_pos), "filter_button", one_line($snippet)];
              }
            }
          }
          push @covered_ranges, [$form_start, $form_end];
        }

        # Also catch standalone >Filter</button> or <input type="submit" value="Filter"> outside <form>
        # (e.g. fragment files defining filter controls without the enclosing <form>).
        while ($no_noscript =~ /(<button\b((?:[^>"'\'']|"[^"]*"|'\''[^'\'']*'\'')*)>\s*Filter\s*<\/button>)|(<input\b((?:[^>"'\'']|"[^"]*"|'\''[^'\'']*'\'')*)>)/gis) {
          my $pos = $-[0];
          my $snippet = $&;
          if (defined $3) {
            my $ia = $4;
            next unless $ia =~ /\btype\s*=\s*["'\'']submit["'\'']/i && $ia =~ /\bvalue\s*=\s*["'\'']\s*Filter\s*["'\'']/i;
          }
          my $inside = 0;
          for my $r (@covered_ranges) {
            if ($pos >= $r->[0] && $pos < $r->[1]) { $inside = 1; last; }
          }
          next if $inside;
          push @hits, [line_at(\$no_noscript, $pos), "filter_button", one_line($snippet)];
        }
      }

      # 2. title_attr (UI-GEN-06, #180/#213)
      if (!$only || $only eq "title_attr") {
        while ($no_comments =~ /<([a-zA-Z][\w:-]*)((?:[^>"'\'']|"[^"]*"|'\''[^'\'']*'\'')*)>/gs) {
          my ($tag, $attrs, $pos, $full) = (lc($1), $2, $-[0], $&);
          next if $tag eq "title" || $tag eq "abbr";
          (my $stripped = $attrs) =~ s/"[^"]*"|'\''[^'\'']*'\''/""/g;
          while ($stripped =~ /(?:^|\s)((?:th:)?title)\s*=/g) {
            push @hits, [line_at(\$no_comments, $pos), "title_attr", one_line($full)];
          }
        }
      }

      # 3. gold_text (UI-COL-07, UI-COL-01)
      if (!$only || $only eq "gold_text") {
        while ($no_comments =~ /<([a-zA-Z][\w:-]*)((?:[^>"'\'']|"[^"]*"|'\''[^'\'']*'\'')*)>/gs) {
          my ($tag, $attrs, $pos, $full) = (lc($1), $2, $-[0], $&);
          next if $tag eq "input" && $attrs =~ /\btype\s*=\s*["'\''](?:checkbox|radio)["'\'']/i;
          next if $attrs =~ /\bdata-allow-gold-text\b/i;
          next if $attrs =~ /(?<![-\w])bg-(?:sidebar|header|ink)(?:-[\w-]+)?(?![-\w])/;

          while ($attrs =~ /(?<![-\w])(?:[a-z0-9-]+:)*text-(?:amber|yellow)-[0-9]{2,3}(?:\/[0-9]+)?(?![-\w])/g) {
            push @hits, [line_at(\$no_comments, $pos), "gold_text", "$& in " . one_line($full)];
          }
          while ($attrs =~ /\b(?:th:)?style(?:append)?\s*=\s*["'\'']([^"'\'']*)["'\'']/gi) {
            my $st = $1;
            if ($st =~ /(?<![-\w])color\s*:\s*(?:#(?:f59e0b|fbbf24|eab308|d97706|ca8a04|fcb806|feb603|f7a21b|e9a21f|e8961a|f2a51f|f2b33d|ffd500)\b|var\(--brand-gold\))/i) {
              push @hits, [line_at(\$no_comments, $pos), "gold_text", "$& in " . one_line($full)];
            }
          }
          if ($app eq "corpusminder" && !$in_lib) {
            while ($attrs =~ /(?<![-\w])(?:[a-z0-9-]+:)*text-accent(?:\/[0-9]+)?(?![-\w])/g) {
              push @hits, [line_at(\$no_comments, $pos), "gold_text", "$& in " . one_line($full)];
            }
          } elsif ($app eq "fand-app") {
            while ($attrs =~ /(?<![-\w])(?:[a-z0-9-]+:)*text-warning(?![-\w])/g) {
              push @hits, [line_at(\$no_comments, $pos), "gold_text", "$& in " . one_line($full)];
            }
          } elsif ($app eq "samlytics" || $app eq "civicstrata" || $app eq "spring-search-tempo") {
            while ($attrs =~ /(?<![-\w])(?:[a-z0-9-]+:)*text-warning(?:-emphasis)?(?![-\w])/g) {
              push @hits, [line_at(\$no_comments, $pos), "gold_text", "$& in " . one_line($full)];
            }
          }
        }
      }

      # 4. hand_filter_form (UI-FLT-01, UI-FLT-06, #191/#192)
      if ((!$only || $only eq "hand_filter_form") && !($in_lib && $f =~ m{/mini-table\.html$})) {
        while ($no_noscript =~ /<form\b((?:[^>"'\'']|"[^"]*"|'\''[^'\'']*'\'')*)>(.*?)<\/form>/gis) {
          my ($fa, $body, $pos) = ($1, $2, $-[0]);
          next unless $fa =~ /\b(?:th:)?method\s*=\s*["'\'']get["'\'']|\b(?:th:|data-)?hx-get\s*=|\bhx-get\s*=/i;
          next if $fa =~ /\b(?:th:)?method\s*=\s*["'\''](?:post|put|patch|delete)["'\'']/i;
          next if $fa =~ /\b(?:th:|data-)?hx-(?:post|put|patch|delete)\s*=/i;
          next if $fa =~ /\bdata-filters-form\b/i;
          next if $fa =~ /\bdata-not-filter-form\b/i;
          next if $fa =~ /\bth:replace\s*=/i;
          next if $body =~ /<textarea\b|<input\b[^>]*\btype\s*=\s*["'\''](?:password|file)["'\'']/i;
          next unless $body =~ /<select\b|<input\b(?![^>]*\btype\s*=\s*["'\''](?:hidden|submit|button|reset)["'\''])/i;
          push @hits, [line_at(\$no_noscript, $pos), "hand_filter_form", one_line("<form$fa>")];
        }
      }

      # 5. page_size_select (UI-PGR-05, #193)
      if (!$only || $only eq "page_size_select") {
        while ($no_comments =~ /<select\b((?:[^>"'\'']|"[^"]*"|'\''[^'\'']*'\'')*)>/gis) {
          my ($sa, $pos, $full) = ($1, $-[0], $&);
          next if $sa =~ /\bdata-pager-size\b/i;
          next if $sa =~ /\bdata-not-page-size\b/i;
          if ($sa =~ /\b(?:th:)?name\s*=\s*["'\''](?:[a-zA-Z0-9_-]*_)?size["'\'']/i) {
            push @hits, [line_at(\$no_comments, $pos), "page_size_select", one_line($full)];
          }
        }
      }

      # 6. long_ago_date (UI-TBL-09, UI-TBL-17, #176/#179)
      if (!$only || $only eq "long_ago_date") {
        my @lines = split /\n/, $no_comments, -1;
        for (my $i = 0; $i < @lines; $i++) {
          my $ln = $lines[$i];
          next if $ln =~ /data-allow-long-ago|ui-lint:allow-long-ago/i;
          if ($ln =~ /(?:\b\d+\s*(?:s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|wk|wks|week|weeks|mo|month|months|y|yr|yrs|year|years)\s+ago\b|\$\{[^}]+\}\s*(?:[smhdwy]|min|hr|wk|mo|yr)?\s*ago\b|\+\s*['\''"]\s*ago\b|<\/[a-zA-Z][\w:-]*>\s*ago\b)/i) {
            push @hits, [$i + 1, "long_ago_date", one_line($ln)];
          }
        }
      }

      # 7. muted_td (P3, #498): <td> carrying text-ink-muted. Tag-aware, so multi-line tags and
      #    th:class / th:classappend values count; `>` inside quotes does not end the tag.
      if (!$only || $only eq "muted_td") {
        while ($no_comments =~ /<td\b((?:[^>"'\'']|"[^"]*"|'\''[^'\'']*'\'')*)>/gis) {
          my ($attrs, $pos, $full) = ($1, $-[0], $&);
          next if $attrs =~ /\bdata-allow-muted-td\b/i;
          next unless $attrs =~ /(?<![-\w])(?:[a-z0-9-]+:)*text-ink-muted(?:\/[0-9]+)?(?![-\w])/;
          push @hits, [line_at(\$no_comments, $pos), "muted_td", one_line($full)];
        }
      }

      # 8. small_title (P3, #242/#498): <h2>/<h3> carrying text-sm font-semibold.
      if (!$only || $only eq "small_title") {
        while ($no_comments =~ /<h[23]\b((?:[^>"'\'']|"[^"]*"|'\''[^'\'']*'\'')*)>/gis) {
          my ($attrs, $pos, $full) = ($1, $-[0], $&);
          next if $attrs =~ /\bdata-allow-small-title\b/i;
          next unless $attrs =~ /(?<![-\w])text-sm(?![-\w])/ && $attrs =~ /(?<![-\w])font-semibold(?![-\w])/;
          push @hits, [line_at(\$no_comments, $pos), "small_title", one_line($full)];
        }
      }

      for my $h (sort { $a->[0] <=> $b->[0] } @hits) {
        $counts{$h->[1]}++;
        if ($emit eq "list") {
          print "$f:$h->[0]: [$h->[1]] $h->[2]\n";
        }
      }
    }

    if ($emit eq "count") {
      print "$counts{$only}\n";
    } elsif ($emit eq "summary") {
      for my $m (@metrics) {
        print "$m=$counts{$m}\n";
      }
    }
  ' "$APP_NORM" "$emit_mode" "$only_metric" "${PATHS[@]}"
}

case "$MODE" in
  count)
    run_scanner "count" "$TARGET_METRIC"
    ;;
  list)
    run_scanner "list" "$TARGET_METRIC"
    ;;
  summary)
    run_scanner "summary" ""
    ;;
  baseline)
    SUMMARY="$(run_scanner "summary" "")"
    if [ "$UPDATE_BASELINE" -eq 1 ]; then
      mkdir -p "$(dirname "$BASELINE_FILE")"
      if [ -f "$BASELINE_FILE" ]; then
        SUMMARY_ENV="$SUMMARY" perl -e '
          use strict;
          use warnings;
          my ($bf) = @ARGV;
          my %new;
          my @order;
          for my $ln (split /\n/, $ENV{SUMMARY_ENV}) {
            if ($ln =~ /^([a-z0-9_]+)=(\d+)$/) {
              $new{$1} = $2;
              push @order, $1;
            }
          }
          open my $in, "<", $bf or die "cannot read $bf: $!\n";
          my @lines = <$in>;
          close $in;
          my %seen;
          for my $ln (@lines) {
            if ($ln =~ /^([a-z0-9_]+)=/) {
              my $k = $1;
              if (exists $new{$k}) {
                $ln = "$k=$new{$k}\n";
                $seen{$k} = 1;
              }
            }
          }
          for my $k (@order) {
            push @lines, "$k=$new{$k}\n" unless $seen{$k};
          }
          open my $out, ">", $bf or die "cannot write $bf: $!\n";
          print $out @lines;
          close $out;
        ' "$BASELINE_FILE"
      else
        printf '%s\n' "$SUMMARY" > "$BASELINE_FILE"
      fi
      echo "Wrote baseline ($BASELINE_FILE):"
      for m in "${METRICS[@]}"; do
        grep -E "^${m}=" "$BASELINE_FILE"
      done
      exit 0
    fi

    if [ ! -f "$BASELINE_FILE" ]; then
      echo "::error::Missing baseline file: $BASELINE_FILE. Run with '--baseline $BASELINE_FILE --update-baseline' once to create it." >&2
      exit 1
    fi

    rose=0
    for metric in "${METRICS[@]}"; do
      current="$(printf '%s\n' "$SUMMARY" | grep -E "^${metric}=" | head -1 | cut -d= -f2)"
      baseline="$({ grep -E "^${metric}=" "$BASELINE_FILE" || true; } | head -1 | cut -d= -f2 | tr -d ' \r\n')"
      if [ -z "$baseline" ]; then
        echo "::error::No baseline entry for metric '$metric' in $BASELINE_FILE. Run with '--update-baseline' to add it." >&2
        exit 1
      fi
      echo "$metric: $current (baseline: $baseline)"
      if [ "$current" -gt "$baseline" ]; then
        echo "::error::$metric rose from $baseline to $current (ratchet: count may not rise; run 'ui-lint-metrics.sh --app $APP_NORM --list $metric ...' to inspect hits)." >&2
        rose=1
      elif [ "$current" -lt "$baseline" ]; then
        echo "  (fell below baseline; run with '--update-baseline' to lock in the improvement)"
      fi
    done
    exit "$rose"
    ;;
esac

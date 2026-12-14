#!/usr/bin/env bash
# Claude Code PreToolUse/PostToolUse reminder hook for Thymeleaf templates (oconeco-ui#282).
#
# Lives under skill/hooks/ so scripts/sync-skill.sh copies it into
# ~/.claude/skills/oconeco-web-ui/hooks/template-edit-reminder.sh alongside
# reference/rules-index.md, reaching both host sessions and swarm worker containers.
#
# Modes:
#   (stdin JSON)     Claude Code PreToolUse or PostToolUse hook payload for Edit/MultiEdit/Write.
#                    When the edited file matches templates/**/*.html (e.g.
#                    src/main/resources/templates/pages/foo.html or templates/foo.html), emits
#                    hookSpecificOutput.additionalContext with a <=20-line card generated from
#                    reference/rules-index.md. Non-template paths exit 0 silently.
#   --card           Print the plain-text reminder card (<=20 lines) to stdout.
#   --check [SKILL]  Verify every card entry in rules-index.md points only to active (non-retired)
#                    rule ids, the card is <=20 lines and ends with the mandatory load-skill line,
#                    and SKILL.md's "## Top rules most often broken" block matches --card verbatim.
#
# Install in ~/.claude/settings.json (use $HOME so host and swarm containers both resolve it):
#   "PostToolUse": [
#     {
#       "matcher": "Edit|MultiEdit|Write",
#       "hooks": [
#         {
#           "type": "command",
#           "command": "[ -x \"$HOME/.claude/skills/oconeco-web-ui/hooks/template-edit-reminder.sh\" ] && \"$HOME/.claude/skills/oconeco-web-ui/hooks/template-edit-reminder.sh\" || true",
#           "timeout": 5
#         }
#       ]
#     }
#   ]
#
# Environment:
#   OCONECO_UI_REMINDER=0    Disable hook output (exits 0).
#   OCONECO_RULES_INDEX=...  Override path to rules-index.md (for tests).

set -euo pipefail

SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_DIR="$(cd "$SELF_DIR/.." && pwd)"

resolve_rules_index() {
  if [ -n "${OCONECO_RULES_INDEX:-}" ]; then
    printf '%s\n' "$OCONECO_RULES_INDEX"
  elif [ -r "$SKILL_DIR/reference/rules-index.md" ]; then
    printf '%s\n' "$SKILL_DIR/reference/rules-index.md"
  elif [ -r "$SKILL_DIR/../docs/rules-index.md" ]; then
    printf '%s\n' "$SKILL_DIR/../docs/rules-index.md"
  else
    echo "template-edit-reminder: cannot locate reference/rules-index.md or docs/rules-index.md" >&2
    return 1
  fi
}

render_card() {
  local index_file="$1"
  perl -e '
    use strict;
    use warnings;
    use utf8;
    my ($path) = @ARGV;
    open my $fh, "<:utf8", $path or die "cannot read $path: $!\n";
    my %rules;
    my @cards;
    while (my $line = <$fh>) {
      if ($line =~ /^\|\s*(UI-[A-Z]+-\d+)\s*\|\s*(.*?)\s*\|/) {
        my ($id, $body) = ($1, $2);
        my $retired = ($body =~ /\*Retired\b/i) ? 1 : 0;
        $rules{$id} = { retired => $retired, body => $body };
        if ($line =~ /<!--\s*card:\s*(\d+)\s*\|\s*(.*?)\s*-->/) {
          my ($ord, $summary) = ($1, $2);
          push @cards, { ord => int($ord), anchor => $id, summary => $summary };
        }
      }
    }
    close $fh;
    die "no <!-- card: ... --> entries found in $path\n" unless @cards;

    my %seen_ord;
    for my $c (@cards) {
      die "duplicate card order $c->{ord} in $path\n" if $seen_ord{$c->{ord}}++;
      my @cited = ($c->{summary} =~ /\b(UI-[A-Z]+-\d+)\b/g);
      die "card $c->{ord} ($c->{anchor}) cites no UI-* rule ids\n" unless @cited;
      my $has_anchor = grep { $_ eq $c->{anchor} } @cited;
      die "card $c->{ord} on row $c->{anchor} must cite $c->{anchor}\n" unless $has_anchor;
      for my $id (@cited) {
        die "card $c->{ord} cites unknown rule id $id (not in $path)\n" unless exists $rules{$id};
        die "card $c->{ord} cites retired rule id $id\n" if $rules{$id}{retired};
      }
    }

    @cards = sort { $a->{ord} <=> $b->{ord} } @cards;
    my @out;
    push @out, "OconEco UI — top rules most often broken in templates (do not copy legacy markup nearby):";
    for my $c (@cards) {
      push @out, "- $c->{summary}";
    }
    push @out, "Load the oconeco-web-ui skill before writing markup.";
    die "reminder card exceeds 20 lines (" . scalar(@out) . " lines)\n" if @out > 20;
    binmode STDOUT, ":utf8";
    print join("\n", @out), "\n";
  ' "$index_file"
}

if [ "${1:-}" = "--card" ]; then
  INDEX_FILE="$(resolve_rules_index)"
  render_card "$INDEX_FILE"
  exit 0
fi

if [ "${1:-}" = "--check" ]; then
  INDEX_FILE="$(resolve_rules_index)"
  SKILL_FILE="${2:-$SKILL_DIR/SKILL.md}"
  CARD_TEXT="$(render_card "$INDEX_FILE")"
  LINE_COUNT="$(printf '%s\n' "$CARD_TEXT" | wc -l | tr -d ' ')"
  if [ "$LINE_COUNT" -gt 20 ]; then
    echo "template-edit-reminder: card is $LINE_COUNT lines (max 20)" >&2
    exit 1
  fi
  LAST_LINE="$(printf '%s\n' "$CARD_TEXT" | tail -n 1)"
  if [ "$LAST_LINE" != "Load the oconeco-web-ui skill before writing markup." ]; then
    echo "template-edit-reminder: missing mandatory closing line" >&2
    exit 1
  fi
  if [ ! -r "$SKILL_FILE" ]; then
    echo "template-edit-reminder: cannot read $SKILL_FILE" >&2
    exit 1
  fi
  SKILL_BLOCK="$(perl -0777 -ne '
    if (/^## Top rules most often broken\n+\s*(.*?)\n+(?=## )/ms) {
      print $1;
    }
  ' "$SKILL_FILE")"
  if [ -z "$SKILL_BLOCK" ]; then
    echo "template-edit-reminder: '## Top rules most often broken' block missing from $SKILL_FILE" >&2
    exit 1
  fi
  if [ "$SKILL_BLOCK" != "$CARD_TEXT" ]; then
    echo "template-edit-reminder: card drift between $INDEX_FILE and $SKILL_FILE" >&2
    diff -u <(printf '%s\n' "$CARD_TEXT") <(printf '%s\n' "$SKILL_BLOCK") >&2 || true
    exit 1
  fi
  echo "template-edit-reminder: OK ($LINE_COUNT lines, synced with $SKILL_FILE)"
  exit 0
fi

# Hook mode: read STDIN directly inside Perl (avoiding shell/env MAX_ARG_STRLEN 128 KiB E2BIG
# on large Write/Edit payloads) and filter file_path before rendering the card.
if [ "${OCONECO_UI_REMINDER:-1}" = "0" ]; then
  cat >/dev/null 2>&1 || true
  exit 0
fi

MATCHED_EVENT="$(perl -MJSON::PP -e '
  use strict;
  use warnings;
  local $/;
  my $raw = <STDIN>;
  exit 0 unless defined($raw) && length($raw);

  my $data = eval { JSON::PP->new->utf8->decode($raw) };
  exit 0 unless ref($data) eq "HASH";

  my $event = $data->{hook_event_name};
  $event = "PostToolUse" unless defined($event) && length($event);

  my $ti = $data->{tool_input};
  $ti = {} unless ref($ti) eq "HASH";

  my @paths;
  for my $k (qw(file_path path)) {
    push @paths, $ti->{$k} if defined($ti->{$k}) && !ref($ti->{$k});
  }
  if (ref($ti->{edits}) eq "ARRAY") {
    for my $e (@{$ti->{edits}}) {
      next unless ref($e) eq "HASH";
      push @paths, $e->{file_path} if defined($e->{file_path}) && !ref($e->{file_path});
    }
  }

  for my $p (@paths) {
    (my $norm = $p) =~ s{\\}{/}g;
    $norm =~ s{^\./+}{};
    if ($norm =~ m{(?:^|/)templates/(?:.+/)?[^/]+\.html$}i) {
      print $event;
      exit 0;
    }
  }
' 2>/dev/null || true)"

[ -n "$MATCHED_EVENT" ] || exit 0

INDEX_FILE="$(resolve_rules_index 2>/dev/null)" || exit 0
CARD_TEXT="$(render_card "$INDEX_FILE" 2>/dev/null)" || exit 0

HOOK_EVENT="$MATCHED_EVENT" CARD_ENV="$CARD_TEXT" perl -MJSON::PP -MEncode=decode_utf8 -e '
  use strict;
  use warnings;
  my $event = $ENV{HOOK_EVENT} // "PostToolUse";
  my $card  = decode_utf8($ENV{CARD_ENV} // "");
  exit 0 unless length($card);
  print JSON::PP->new->utf8->encode({
    hookSpecificOutput => {
      hookEventName => $event,
      additionalContext => $card,
    }
  });
'
exit 0

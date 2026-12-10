#!/usr/bin/perl
# Per-file counts for the 2026-12 corpusminder UI audit (oconeco-ui#199).
# usage: perl grep-counts.pl <corpusminder-spring checkout>   > grep-counts.tsv
# Heuristics are stated in report.md; every column is a plain regex count over the template source.
use strict; use warnings; use File::Find;
my $root = shift or die "usage: grep-counts.pl <repo>";
my $T = "$root/src/main/resources/templates"; my $S = "$root/src/main/resources/static/js";
my @files; find(sub { push @files, $File::Find::name if /\.html$/ }, $T);
find(sub { push @files, $File::Find::name if /\.js$/ && $File::Find::name !~ m{/(vendor|oconeco)/} && !/\.min\./ }, $S);
my @cols = qw(hand_cards arrow_ne select_2state title_attr raw_keydown localstorage hx_confirm raw_table filter_submit_forms);
print join("\t", 'file', @cols), "\n";
for my $f (sort @files) {
  open my $h, '<', $f or next; local $/; my $s = <$h>; close $h;
  (my $rel = $f) =~ s{^\Q$root\E/src/main/resources/}{};
  my $isjs = $f =~ /\.js$/;
  my %c = map { $_ => 0 } @cols;
  if (!$isjs) {
    while ($s =~ /class="([^"]*)"/g) { my $c = $1;
      $c{hand_cards}++ if $c =~ /\brounded/ && $c =~ /\b(border|shadow)/ && $c =~ /\bbg-(surface|white)\b/ && $c =~ /\bp-[4-6]\b/ }
    $c{arrow_ne}++ while $s =~ /↗|&#8599;|&#x2197;|&nearr;/g;
    while ($s =~ /<select\b[^>]*>(.*?)<\/select>/gs) { my $b = $1;
      my @o = $b =~ /<option\b([^>]*)>/g; my @real = grep { !/value=""/ } @o;
      $c{select_2state}++ if @real == 2 && $b !~ /th:each/ }
    while ($s =~ /<(?!title\b)[a-zA-Z][\w:-]*((?:[^>"']|"[^"]*"|'[^']*')*)>/g) { (my $a = $1) =~ s/"[^"]*"|'[^']*'/""/g; $c{title_attr}++ if $a =~ /\s(?:th:)?title=/ }
    $c{hx_confirm}++ while $s =~ /\bhx-confirm|th:hx-confirm|data-hx-confirm/g;
    $c{raw_table}++ while $s =~ /<table\b/g;
    while ($s =~ /<form\b([^>]*)>(.*?)<\/form>/gs) { my ($a, $b) = ($1, $2);
      next if $a =~ /method="post"|th:method="post"/i;
      $c{filter_submit_forms}++ if $b =~ /<(?:button|input)\b[^>]*type="submit"[^>]*>(?:[^<]*(?:Filter|Apply|Search|Go|Update)\b)?/i && $b =~ /(?:<button\b[^>]*>\s*(?:Filter|Apply|Search|Go|Update)\s*<\/button>|<input\b[^>]*type="submit"[^>]*value="(?:Filter|Apply|Search|Go|Update)")/i }
  }
  $c{raw_keydown}++ while $s =~ /addEventListener\(\s*['"]keydown['"]/g;
  $c{localstorage}++ while $s =~ /\blocalStorage\b/g;
  next unless grep { $c{$_} } @cols;
  print join("\t", $rel, map { $c{$_} } @cols), "\n";
}

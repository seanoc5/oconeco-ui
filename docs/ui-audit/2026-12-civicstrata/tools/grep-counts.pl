#!/usr/bin/perl
# Per-file UI-smell counts for the 2026-12 civicstrata audit (oconeco-ui#202). Plain regex counts over source.
# usage: perl grep-counts.pl <civicstrata checkout> > grep-counts.tsv
use strict; use warnings; use File::Find;
my $root = shift or die "usage: grep-counts.pl <repo>";
my $R = "$root/src/main/resources";
my @files; find(sub { push @files, $File::Find::name if /\.html$/ }, "$R/templates");
find(sub { push @files, $File::Find::name if (/\.(?:ts|js)$/ && !/\.min\./ && !/\.test\./ && !/\.d\.ts$/) && $File::Find::name !~ m{/vendor/} }, "$R/ts", "$R/static/js");
my @cols = qw(hand_cards arrow_ne select_2state title_attr raw_keydown localstorage hx_confirm raw_table filter_submit_forms btn_danger inline_style inline_onclick bs_modal);
print join("\t", 'file', @cols), "\n";
my %tot = map { $_ => 0 } @cols;
for my $f (sort @files) {
  open my $h, '<', $f or next; local $/; my $s = <$h>; close $h;
  (my $rel = $f) =~ s{^\Q$R\E/}{};
  my $isjs = $f =~ /\.(?:js|ts)$/;
  my %c = map { $_ => 0 } @cols;
  if (!$isjs) {
    $c{hand_cards}++ while $s =~ /class="(?:[^"]*\s)?card(?:\s[^"]*)?"/g;
    $c{arrow_ne}++ while $s =~ /↗|&#8599;|&#x2197;|&nearr;/g;
    while ($s =~ /<select\b[^>]*>(.*?)<\/select>/gs) { my $b = $1;
      my @o = $b =~ /<option\b([^>]*)>/g; my @real = grep { !/value=""/ } @o;
      $c{select_2state}++ if @real == 2 && $b !~ /th:each/ }
    while ($s =~ /<(?!title\b)[a-zA-Z][\w:-]*((?:[^>"']|"[^"]*"|'[^']*')*)>/g) { (my $a = $1) =~ s/"[^"]*"|'[^']*'/""/g; $c{title_attr}++ if $a =~ /\s(?:th:)?title=/ }
    $c{hx_confirm}++ while $s =~ /\bhx-confirm|th:hx-confirm|data-hx-confirm|onsubmit="[^"]*confirm\(|onclick="[^"]*confirm\(/g;
    $c{raw_table}++ while $s =~ /<table\b/g;
    while ($s =~ /<form\b([^>]*)>(.*?)<\/form>/gs) { my ($a, $b) = ($1, $2);
      next if $a =~ /method="post"|th:method="post"|th:action/i && $a !~ /method="get"/i;
      $c{filter_submit_forms}++ if $b =~ /<button\b[^>]*>\s*(?:<i[^>]*><\/i>\s*)?(?:Filter|Apply|Search|Go|Update|Apply Filters|Show)\s*<\/button>|<input\b[^>]*type="submit"[^>]*value="(?:Filter|Apply|Search|Go|Update)"/i }
    $c{btn_danger}++ while $s =~ /class="[^"]*\bbtn-(?:danger)\b/g;
    $c{inline_style}++ while $s =~ /\sstyle="/g;
    $c{inline_onclick}++ while $s =~ /\son(?:click|change|submit|keydown)="/g;
    $c{bs_modal}++ while $s =~ /class="[^"]*\bmodal\b[^"]*"/g;
  }
  $c{raw_keydown}++ while $s =~ /addEventListener\(\s*['"]keydown['"]|\.onkeydown\s*=|\sonkeydown=/g;
  $c{localstorage}++ while $s =~ /\blocalStorage\b/g;
  $c{hx_confirm}++ while $isjs && $s =~ /\bconfirm\(/g;
  next unless grep { $c{$_} } @cols;
  $tot{$_} += $c{$_} for @cols;
  print join("\t", $rel, map { $c{$_} } @cols), "\n";
}
print join("\t", 'TOTAL', map { $tot{$_} } @cols), "\n";

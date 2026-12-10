#!/usr/bin/perl
# GET routes of a civicstrata checkout -> TSV: route, controller, fn, templates(view strings), kind hint.
# usage: perl routes.pl <civicstrata-checkout> > routes-raw.tsv
use strict; use warnings; use File::Find;
my $root = shift or die "usage: routes.pl <repo>";
my $T = "$root/src/main/resources/templates";
my @kt; find(sub { push @kt, $File::Find::name if /\.kt$/ }, "$root/src/main/kotlin");
for my $f (sort @kt) {
  open my $h,'<',$f or next; local $/; my $s=<$h>; close $h;
  next unless $s =~ /\@(Rest)?Controller/;
  my $rest = $s =~ /\@RestController/ ? 1 : 0;
  my ($cn) = $f =~ m{([^/]+)\.kt$};
  my $base = '';
  $base = $1 if $s =~ /\@RequestMapping\(\s*(?:value\s*=\s*|path\s*=\s*)?(?:\[\s*)?"([^"]*)"/;
  my @parts = split /(?=\@(?:Get|Post|Put|Patch|Delete|Request)Mapping)/, $s; shift @parts;
  for my $p (@parts) {
    next unless $p =~ /^\@GetMapping/;
    my $path = ''; $path = $1 if $p =~ /^\@GetMapping\(\s*(?:value\s*=\s*|path\s*=\s*)?(?:\[\s*)?"([^"]*)"/;
    my $fn = ''; $fn = $1 if $p =~ /\bfun\s+(\w+)/;
    my %v;
    while ($p =~ /"([a-zA-Z0-9_\-\/]+)(\s*::\s*[^"]*)?"/g) {
      my ($n,$frag) = ($1, $2); next if $n !~ m{[a-z]} ; 
      next unless -f "$T/$n.html"; $v{$n . (defined $frag ? ' ::' . ($frag =~ s/\s*::\s*//r) : '')} = 1;
    }
    my $redir = ($p =~ /"redirect:([^"]*)"/) ? "redirect:$1" : '';
    my $kind = $rest ? 'api' : $redir ? 'redirect' : %v ? 'page' : ($p =~ /produces|ResponseEntity|\@ResponseBody|Map<|List<|ByteArray/ ? 'api' : 'unknown');
    my $full = $base . $path; $full =~ s{//+}{/}g;
    print join("\t", $full, $cn, $fn, join(",", sort keys %v), $kind, $redir), "\n";
  }
}

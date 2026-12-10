#!/usr/bin/perl
# Per-page rule signals for civicstrata full pages (regex over the page template + app fragments it includes, not the layout).
# usage: perl scorecard.pl <civicstrata checkout> page-inventory.tsv > page-scorecard.tsv
use strict; use warnings;
my ($root,$inv)=@ARGV; my $T="$root/src/main/resources/templates";
sub slurp { my $f=shift; open my $h,'<',$f or return ''; local $/; my $s=<$h>; $s }
my %c; sub inc { my $n=shift; return @{$c{$n}} if $c{$n}; my $s=slurp("$T/$n.html"); my %i;
  $i{$1}=1 while $s=~/th:(?:replace|insert)="\s*~\{([a-zA-Z0-9_\/.-]+)/g; $c{$n}=[sort keys %i]; @{$c{$n}} }
sub closure { my $n=shift; my %seen; my @q=($n); while(@q){ my $x=shift @q; next if $seen{$x}++ || $x=~m{^(layout|oconeco)/}; push @q, inc($x) } grep {!m{^(layout|oconeco)/}} keys %seen }
open my $h,'<',$inv or die; <$h>;
print join("\t",qw(template kind h1 table_raw sortable_hdrs pager page_size_select filter_get_form_btn cards stat_slabs btn_danger hx_confirm title_attr inline_script literal_colour hover_card_or_popover)),"\n";
while(<$h>){ chomp; my @f=split /\t/; my ($n,$kind)=@f[0,1]; my $s=''; $s.=slurp("$T/$_.html") for closure($n);
  my $k=sub{ my $re=shift; my $x=()=$s=~/$re/g; $x };
  my $filt=0; while($s=~/<form\b([^>]*)>(.*?)<\/form>/gs){ my($a,$b)=($1,$2); next unless $a=~/method="get"/i; $filt++ if $b=~/<button\b[^>]*type="submit"|<input\b[^>]*type="submit"|<button\b(?![^>]*type=)/i }
  print join("\t",$n,$kind,$k->(qr/<h1\b/),$k->(qr/<table\b/),$k->(qr/aria-sort|[?&;]sort=|sort=\$\{|sortBy|sortDir/),$k->(qr/class="[^"]*\bpagination\b/),$k->(qr/<select\b[^>]*name="(?:size|pageSize|limit|perPage)"/),$filt,
    $k->(qr/class="(?:[^"]*\s)?card(?:\s[^"]*)?"/),$k->(qr/class="[^"]*\b(?:display-[1-6]|fs-[12])\b|class="[^"]*\bstat/),$k->(qr/\bbtn-danger\b/),$k->(qr/hx-confirm|confirm\(/),$k->(qr/\s(?:th:)?title="/),
    $k->(qr/<script(?![^>]*\bsrc=)[^>]*>/),$k->(qr/style="[^"]*(?:#[0-9a-fA-F]{3,6}|\brgb\()|class="[^"]*\b(?:bg-light|bg-white|text-muted|text-primary|bg-primary|table-light|table-dark)\b/),$k->(qr/popover|hover-card/)),"\n";
}

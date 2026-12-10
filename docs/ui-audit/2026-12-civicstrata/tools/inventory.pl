#!/usr/bin/perl
# Page inventory: route -> template -> which shared lib fragments (oconeco/*) vs hand-built markup.
# usage: perl inventory.pl <civicstrata-checkout> routes-raw.tsv > page-inventory.tsv
use strict; use warnings;
my ($root,$routes)=@ARGV; my $T="$root/src/main/resources/templates";
my %c; sub slurp { my $f=shift; open my $h,'<',$f or return ''; local $/; my $s=<$h>; $s }
sub inc { my $n=shift; return @{$c{$n}} if $c{$n}; my $s=slurp("$T/$n.html"); my %i;
  $i{$1}=1 while $s=~/(?:th:(?:replace|insert|include)|data-th-(?:replace|insert))="\s*~?\{?\s*'?([a-zA-Z0-9_\/.-]+)/g;
  $i{$1}=1 while $s=~/layout:decorate="~\{([a-zA-Z0-9_\/.-]+)\}"/g;
  $c{$n}=[sort keys %i]; @{$c{$n}} }
sub closure { my $n=shift; my %seen; my @q=($n); while(@q){ my $x=shift @q; next if $seen{$x}++; push @q, inc($x) unless $x=~m{^oconeco/}; } keys %seen }
my %rt; open my $r,'<',$routes or die; while(<$r>){ chomp; my @f=split /\t/,$_,-1; next unless $f[4] eq 'page';
  for my $t (split /,/,$f[3]) { my $frag = $t=~/ ::/ ? 1 : 0; (my $n=$t)=~s/ ::.*//; push @{$rt{$n}{$frag?'frag':'page'}}, $f[0] } }
print join("\t",qw(template kind routes lib_fragments app_fragments raw_table bs_card bs_modal bs_btn bs_form_select bs_badge tailwind_ui hand_pager)),"\n";
for my $n (sort keys %rt) {
  next if $n=~m{^(layout|fragments)/};
  my @cl=closure($n); my $own=''; my @lib=grep {m{^oconeco/}} @cl; my @app=grep {!m{^(oconeco|layout)/} && $_ ne $n && m{/}} @cl;
  $own.=slurp("$T/$_.html") for grep {!m{^oconeco/}} @cl;
  my $kind = $rt{$n}{page} ? 'page' : 'fragment';
  my @routes = (@{$rt{$n}{page}//[]}, @{$rt{$n}{frag}//[]});
  my $cnt=sub{ my $re=shift; my $k=()=$own=~/$re/g; $k };
  print join("\t",$n,$kind,join(",",@routes[0..($#routes>2?2:$#routes)]).($#routes>2?" (+".($#routes-2).")":""),join(",",@lib)||'-',join(",",grep{!m{^layout/}}@app)||'-',
    $cnt->(qr/<table\b/),$cnt->(qr/class="[^"]*\bcard\b/),$cnt->(qr/class="[^"]*\bmodal\b/),$cnt->(qr/class="[^"]*\bbtn\b/),$cnt->(qr/class="[^"]*\bform-select\b/),$cnt->(qr/class="[^"]*\bbadge\b/),
    $cnt->(qr/class="[^"]*\b(?:ui-panel|ui-btn|ui-table|oc-)[\w-]*/),$cnt->(qr/class="[^"]*\bpagination\b/)),"\n";
}

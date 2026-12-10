use strict; use warnings;
my $T='/tmp/cm/src/src/main/resources/templates';
my $LIB='/tmp/cm/src/oconeco-ui';
sub slurp { my $f=shift; open my $h,'<',$f or return undef; local $/; my $s=<$h>; $s }
my %cache;
sub includes { my $name=shift; return @{$cache{$name}} if $cache{$name};
  my $s = slurp("$T/$name.html"); $cache{$name}=[]; return () unless defined $s;
  my %i; while ($s=~/(?:th:(?:replace|insert|include)|data-th-(?:replace|insert|include))="\s*~?\{?\s*'?([a-zA-Z0-9_\/.-]+)/g){ $i{$1}=1 }
  while ($s=~/(?:\bsubmit|th:replace)[^"]*"~\{(?:[^}]*)\}"/g){}
  $cache{$name}=[sort keys %i]; return @{$cache{$name}} }
sub closure { my $n=shift; my %seen; my @q=($n); while(@q){ my $c=shift @q; next if $seen{$c}++; push @q, includes($c) unless $c=~m{^oconeco/}; } return keys %seen }
# route -> templates
my %route; open my $r,'<','routes.tsv'; while(<$r>){ chomp; my @f=split /\t/,$_,-1; next unless $f[3]=~/pages\//; for my $t (grep {m{^pages/}} split /,/,$f[3]){ push @{$route{$t}},$f[0] } }
my @pages = map { s{^\Q$T\E/}{}r =~ s{\.html$}{}r } `find $T/pages -name '*.html' | sort`;
chomp @pages;
print join("\t",qw(template routes table panel field button entity-icons empty hover-card other_oconeco raw_table hand_cards)),"\n";
for my $p (@pages){
  my @c=closure($p); my %h; $h{$_}=1 for @c;
  my $own=slurp("$T/$p.html")//'';
  my $all=''; for my $c (@c){ next if $c=~m{^oconeco/}; $all.=(slurp("$T/$c.html")//'') }
  my $rt = join(",",@{$route{$p}//[]});
  my $tb=$h{'oconeco/table'}?1:0; my $pn=$h{'oconeco/panel'}?1:0; my $fl=($h{'oconeco/field'}||$h{'fragments/ui/field'})?1:0; my $bt=$h{'oconeco/button'}?1:0;
  my $ei=$h{'oconeco/entity-icons'}?1:0; my $em=$h{'oconeco/empty'}?1:0; my $hc=$h{'oconeco/hover-card'}?1:0;
  my @oth = grep {m{^oconeco/} && !m{^oconeco/(table|panel|field|button|entity-icons|empty|hover-card)$}} @c;
  my $raw = () = $all=~/<table\b/g;
  my $cards = () = $all=~/class="[^"]*\b(?:rounded(?:-\w+)?\s+border|border\s+rounded(?:-\w+)?)\b[^"]*\bbg-surface\b|class="[^"]*\bcard\b/g;
  print join("\t",$p,$rt,$tb,$pn,$fl,$bt,$ei,$em,$hc,join(",",map{s{oconeco/}{}r}@oth),$raw,$cards),"\n";
}

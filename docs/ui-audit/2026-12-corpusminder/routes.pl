use strict; use warnings;
for my $f (@ARGV) {
  open my $h,'<',$f or next; local $/; my $s=<$h>; close $h;
  my ($cn)=$f=~m{([^/]+)\.kt$};
  my $base='';
  if ($s=~/\@RequestMapping\(\s*(?:value\s*=\s*)?(?:\[\s*)?"([^"]*)"/ ) { $base=$1; }
  # split on mapping annotations
  my @parts = split /(?=\@(?:Get|Post|Put|Patch|Delete|Request)Mapping)/, $s;
  shift @parts;
  for my $p (@parts) {
    next unless $p=~/^\@GetMapping/;
    my $path=''; if ($p=~/^\@GetMapping\(\s*(?:value\s*=\s*|path\s*=\s*)?(?:\[\s*)?"([^"]*)"/) {$path=$1}
    next if $p=~/^\@GetMapping\([^)]*produces\s*=\s*\[?\s*MediaType\.(TEXT_EVENT|APPLICATION_JSON|APPLICATION_NDJSON)/ ;
    my $fn=''; $fn=$1 if $p=~/\bfun\s+(\w+)/;
    # body until next fun-level annotation already cut; collect view strings
    my %t; my %fr; while ($p=~/"((?:pages|fragments)\/[A-Za-z0-9_\-\/]+)(\s*::\s*[^"]*)?"/g){ if(defined $2){$fr{$1}=1}else{$t{$1}=1} }
    my $rb = ($p=~/\@ResponseBody/ || $p=~/ResponseEntity|Map<|List<|ByteArray|StreamingResponseBody|SseEmitter|Flux/ && !%t) ? 'DATA':'';
    print join("\t",$base.$path,$cn,$fn,join(",",sort keys %t),$rb,join(",",sort keys %fr)),"\n";
  }
}

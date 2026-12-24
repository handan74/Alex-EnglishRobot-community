param([Parameter(Mandatory)][string[]]$Build)
$ErrorActionPreference='Stop'
$processes=foreach($path in $Build){
 $dir=Get-Item -LiteralPath $path
 if($dir.Name -notmatch '^(winui)-(Personal|Community)-[a-f0-9]{8}$' -or $dir.LinkType -or $dir.Parent.Name -ne 'dist'){throw "Unexpected probe path"}
 $kind=$Matches[1]
 $edition=$Matches[2]
 $exe=Get-Item -LiteralPath "$dir/app/Alex-$edition-$kind-Probe.exe"
 if($exe.LinkType){throw 'Unexpected link'}
 $start=[DateTime]::UtcNow
 $child=Start-Process -FilePath $exe.FullName -ArgumentList '--self-test','--idle' -WindowStyle Hidden -PassThru
 [pscustomobject]@{Dir=$dir.FullName;Child=$child;Start=$start}
}
foreach($item in $processes){
 if(!$item.Child.WaitForExit(155000) -or $item.Child.ExitCode -ne 0){throw "Failed $($item.Dir)"}
 $report=Get-Item -LiteralPath "$($item.Dir)/app/idle.json"
 if($report.LastWriteTimeUtc -lt $item.Start){throw 'Stale report'}
 Write-Output $item.Dir
 Get-Content $report
}

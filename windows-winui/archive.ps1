# Compress only the isolated probe payload. Do not archive a user installation.
param([Parameter(Mandatory)][string]$Build)
$ErrorActionPreference='Stop'
$dir=Get-Item -LiteralPath $Build
if($dir.LinkType -or $dir.Parent.FullName -ne (Get-Item "$PSScriptRoot/../dist").FullName -or
   $dir.Name -notmatch '^winui-(Personal|Community)-[a-f0-9]{8}$'){throw 'Unexpected build directory'}
$kind='WinUI'
$edition=$Matches[1]
$app=Get-Item -LiteralPath "$dir/app"
if($app.LinkType){throw 'Unexpected link'}
$report=Get-Content -LiteralPath "$app/result.json" -Raw | ConvertFrom-Json
if($report.edition -ne $edition -or !$report.reconnected){throw 'Missing self-test'}
foreach($name in 'sandbox.mjs','probe.mjs','bridge.mjs','cloud-session.mjs','manager.mjs','actions.mjs','stage.mjs'){
 if((Get-FileHash "$app/core/$name").Hash -ne (Get-FileHash "$PSScriptRoot/../windows-native/$name").Hash){throw 'Wrong fixture'}
}
$files=Get-ChildItem -LiteralPath $app.FullName -Recurse -Force
foreach($f in $files){
 if($f.LinkType -or $f.Name -match '^(\.alex-local|\.git|\.env.*|\.wrangler|\.dev\.vars.*|secrets\.json|.*\.sqlite.*|.*\.log|failure\.txt|.*\.alexbackup)$'){throw 'Unexpected file in probe'}
}
$path=Join-Path $dir.FullName "Alex-$edition-$kind-Probe.zip"
$zip=[IO.Compression.ZipFile]::Open($path,[IO.Compression.ZipArchiveMode]::Create)
try{
 foreach($file in $files){
   if($file.PSIsContainer){continue}
   $key=[IO.Path]::GetRelativePath($app.FullName,$file.FullName).Replace('\','/')
   if($key -match '^[^/]+\.png$|^(result|idle)\.json$' -and $key -notin 'wechat.png','qq.png'){continue}
   [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,$key,[IO.Compression.CompressionLevel]::Optimal) | Out-Null
 }
}finally{$zip.Dispose()}
$check=[IO.Compression.ZipFile]::OpenRead($path)
try{
 if(!$check.GetEntry("core/probe.mjs") -or !$check.GetEntry("node.exe")){throw 'Incomplete archive'}
 if($kind -eq 'WinUI' -and (!$check.GetEntry('Shell.xbf') -or !$check.GetEntry("Alex-$edition-WinUI-Probe.pri"))){throw 'Missing WinUI resources'}
 $bytes=($check.Entries | Measure-Object Length -Sum).Sum
}finally{$check.Dispose()}
$hash=(Get-FileHash -LiteralPath $path).Hash.ToLowerInvariant()
Set-Content -LiteralPath "$path.sha256" -Value ($hash+'  '+[IO.Path]::GetFileName($path)) -Encoding ascii
[pscustomobject]@{Edition=$edition;Framework=$kind;ZipMiB=[math]::Round((Get-Item $path).Length/1MB,2);AppMiB=[math]::Round($bytes/1MB,2);SHA256=$hash} | ConvertTo-Json -Compress

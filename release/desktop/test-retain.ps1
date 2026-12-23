# Offline regression using only synthetic packages in an isolated dist.
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$project=(Get-Item -LiteralPath "$PSScriptRoot/../..").FullName
$work=New-Item -ItemType Directory -Path (Join-Path $project ('dist/retention-test-'+[guid]::NewGuid().ToString('N')))
$folder=New-Item -ItemType Directory -Path "$work/release/desktop"
Copy-Item -LiteralPath "$PSScriptRoot/retain.ps1" -Destination $folder.FullName
$out=New-Item -ItemType Directory -Path "$work/dist"
$scriptPath=Join-Path $folder.FullName 'retain.ps1'
foreach($n in 8,9,10,11){
  $dest=if($n -le 9){$out}else{New-Item -ItemType Directory -Path "$out/local-test-rc$n"}
  foreach($edition in 'Personal','Community'){
    $name="Alex-$edition-0.6.3-rc.$n-win-x64.exe"
    $path=Join-Path $dest.FullName $name
    Set-Content -LiteralPath $path -Value 'fixture'
    Set-Content -LiteralPath "$path.sha256" -Value ((Get-FileHash -LiteralPath $path).Hash+'  '+$name)
  }
}
$latest="$out/local-test-rc11/Alex-Personal-0.6.3-rc.11-win-x64.exe"
$old="$out/Alex-Personal-0.6.3-rc.8-win-x64.exe"
$custom="$out/user.zip"
Set-Content -LiteralPath $custom -Value 'unrelated'
& $scriptPath -Built $latest -Preview
if(!(Test-Path -LiteralPath $old)){throw 'Preview removed a package'}
$original=Get-Content -LiteralPath $latest
Set-Content -LiteralPath $latest -Value 'invalid'
$rejected=$false
try{& $scriptPath -Built $latest}catch{$rejected=$true}
if(!$rejected -or !(Test-Path -LiteralPath $old)){throw 'Corrupt build removed a package'}
Set-Content -LiteralPath $latest -Value $original
& $scriptPath -Built $latest
& $scriptPath -Built $latest
if((Test-Path -LiteralPath $old) -or (Test-Path -LiteralPath "$old.sha256") -or
  !(Test-Path -LiteralPath $custom) -or !(Test-Path -LiteralPath "$out/Alex-Community-0.6.3-rc.8-win-x64.exe") -or
  !(Test-Path -LiteralPath "$out/Alex-Personal-0.6.3-rc.9-win-x64.exe") -or
  (Get-ChildItem -LiteralPath $out.FullName -Filter '*.exe' -Recurse).Count -ne 7){throw 'Incorrect retention'}
Write-Output 'PASS retention: numerical order, preview, corrupt package, isolated editions, idempotence'
foreach($edition in 'Personal','Community'){
  $archived=@()
  foreach($n in 35..39){
    $dest=Join-Path $out.FullName "local-test-rc$n"
    New-Item -ItemType Directory -Path $dest -Force | Out-Null
    $latest=Join-Path $dest "Alex-$edition-0.6.3-rc.$n-win-x64.exe"
    foreach($file in $latest,(Join-Path $dest "alex-$edition-0.6.3-rc.$n.zip")){
      Set-Content -LiteralPath $file -Value "fixture $edition $n"
      Set-Content -LiteralPath "$file.sha256" -Value ((Get-FileHash -LiteralPath $file).Hash+'  '+[IO.Path]::GetFileName($file))
      if($n -eq 35){$archived+=@($file,"$file.sha256")}
    }
    & $scriptPath -Built $latest | Out-Null
  }
  & $scriptPath -Built $latest | Out-Null
  foreach($file in $archived){if(!(Test-Path -LiteralPath $file)){throw "Lost permanent archive $file"}}
  $kept=Get-ChildItem -LiteralPath $out.FullName -File -Recurse -Filter "Alex-$edition-*.exe" | Sort-Object Name
  if(($kept.Name -join ',') -ne ((35,37,38,39 | ForEach-Object {"Alex-$edition-0.6.3-rc.$_-win-x64.exe"}) -join ',')){throw "Incorrect pinned retention for $edition"}
  if(Test-Path -LiteralPath "$out/local-test-rc36/alex-$edition-0.6.3-rc.36.zip"){throw "Stale archive for $edition"}
}
Write-Output 'PASS both editions retain the final WebView2 build plus three newer versions'
if($work.Parent.FullName -ne (Join-Path $project 'dist') -or $work.Name -notmatch '^retention-test-[a-f0-9]{32}$' -or $work.LinkType){throw 'Unexpected test directory'}
Remove-Item -LiteralPath $work.FullName -Recurse

# Called only after a successful local self-test. Never follow links or walk user data.
param([Parameter(Mandatory)][string]$Built,[switch]$Preview)
$ErrorActionPreference='Stop'
$dist=Get-Item -LiteralPath (Join-Path $PSScriptRoot '../../dist')
if($dist.LinkType -or !$dist.PSIsContainer){throw 'Invalid artifact directory'}
$new=Get-Item -LiteralPath $Built
$pattern='^Alex-(Personal|Community)-(\d+\.\d+\.\d+)(?:-rc\.(\d+))?-win-x64\.exe$'
if($new.Name -notmatch $pattern -or $new.LinkType){throw 'Unrecognized desktop artifact'}
$edition=$Matches[1]
$folders=@($dist)+@(Get-ChildItem -LiteralPath $dist.FullName -Directory | Where-Object {
  !$_.LinkType -and $_.Name -match '^local-test-(?:rc\d+|v\d+\.\d+\.\d+)$'
})
if($new.DirectoryName -notin $folders.FullName){throw 'Unexpected desktop location'}
$items=foreach($folder in $folders){
  foreach($file in $folder.GetFiles('*.exe')){
    if($file.Name -notmatch $pattern -or $Matches[1] -ne $edition -or $file.LinkType){continue}
    $number=[version]$Matches[2]
    $rank=if($Matches[3]){[int]$Matches[3]}else{[int]::MaxValue}
    $version=$file.Name.Substring(("Alex-$edition-").Length).Replace('-win-x64.exe','')
    # The final WebView2 build is permanent and never occupies a rolling slot.
    if($version -eq '0.6.3-rc.35'){continue}
    [pscustomobject]@{File=$file;Version=$version;Number=$number;Rank=$rank}
  }
}
$groups=@($items | Group-Object Version | Sort-Object {$_.Group[0].Number},{$_.Group[0].Rank} -Descending)
if(!$groups.Count -or $new.FullName -notin @($groups[0].Group | ForEach-Object {$_.File.FullName})){return}
function Test-DesktopArtifactDigest($file){
  $sidecar=Get-Item -LiteralPath ($file.FullName+'.sha256') -ErrorAction SilentlyContinue
  if(!$sidecar -or $sidecar.LinkType -or $sidecar.Length -gt 512){return $false}
  $parts=(Get-Content -LiteralPath $sidecar.FullName -Raw).Trim() -split '\s+'
  return $parts.Count -eq 2 -and $parts[1] -eq $file.Name -and $parts[0] -eq (Get-FileHash -LiteralPath $file.FullName).Hash
}
foreach($group in ($groups | Select-Object -First 3)){
  foreach($item in $group.Group){
    if(!(Test-DesktopArtifactDigest $item.File)){throw "Cannot verify retained EXE $($item.File.Name)"}
  }
}
foreach($group in ($groups | Select-Object -Skip 3)){
  $files=@($group.Group | ForEach-Object File)
  if($files | Where-Object {!(Test-DesktopArtifactDigest $_) -or (Get-Process -Name $_.BaseName -ErrorAction SilentlyContinue)}){
    Write-Warning "Kept $edition $($group.Name) because a file is in use or could not be verified"
    continue
  }
  foreach($folder in $folders){
    $archive=Get-Item -LiteralPath (Join-Path $folder.FullName "alex-$edition-$($group.Name).zip") -ErrorAction SilentlyContinue
    if($archive -and !$archive.LinkType -and (Test-DesktopArtifactDigest $archive)){$files+=$archive}
  }
  foreach($file in $files){
    if($file.DirectoryName -notin $folders.FullName -or $file.LinkType -or $file -isnot [IO.FileInfo]){throw 'Unrecognized artifact'}
    Write-Output "Rotate $($file.FullName)"
    if(!$Preview){
      Remove-Item -LiteralPath $file.FullName
      Remove-Item -LiteralPath ($file.FullName+'.sha256')
    }
  }
  $channel=if($edition -eq 'Personal'){'updates-personal'}else{'updates'}
  $parent=Get-Item -LiteralPath (Join-Path $dist.FullName $channel) -ErrorAction SilentlyContinue
  if(!$Preview -and $parent -and !$parent.LinkType){
    $sub=Get-Item -LiteralPath (Join-Path $parent.FullName ('v'+$group.Name)) -ErrorAction SilentlyContinue
    if($sub -and $sub.PSIsContainer -and !$sub.LinkType -and $sub.GetFileSystemInfos().Count -eq 1){
      $manifest=Get-Item -LiteralPath (Join-Path $sub.FullName 'alex-update.json') -ErrorAction SilentlyContinue
      if($manifest -and !$manifest.LinkType -and !$manifest.PSIsContainer){
        Remove-Item -LiteralPath $manifest.FullName
        if(!$sub.GetFileSystemInfos().Count){Remove-Item -LiteralPath $sub.FullName}
      }
    }
  }
}

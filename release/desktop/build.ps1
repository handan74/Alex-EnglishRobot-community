# Build in PowerShell 7 x64 from the repository root. No signing or publishing.
param([switch]$StageOnly,[string]$Prepared)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if(!$IsWindows -or ![Environment]::Is64BitProcess){throw 'Windows x64 required'}
$project=(Resolve-Path "$PSScriptRoot\../..").Path
Set-Location -LiteralPath $project
$cache=Join-Path $project 'dist/desktop-build'
New-Item -ItemType Directory -Force -Path $cache | Out-Null
throw 'WebView2 build retired. Use windows-native/verify.ps1 and windows-winui/package.ps1. See release/desktop/README.md.'
$version='0.6.3-rc.35'
$source=Join-Path $project "dist/alex-community-$version.zip"
$target=Join-Path $project "dist/Alex-Community-$version-win-x64.exe"
function Assert-PackageHash($file,$sha){
  if((Get-FileHash -LiteralPath $file).Hash -ne $sha){throw "Package hash mismatch: $file"}
}
function Get-DesktopInput($name,$url,$hash){
  $file=Join-Path $cache $name
  if(!(Test-Path -LiteralPath $file)){Invoke-WebRequest -Uri $url -OutFile $file}
  Assert-PackageHash $file $hash
  return $file
}
function Assert-SignedBinary($file,$company){
  $signed=Get-AuthenticodeSignature -LiteralPath $file
  if($signed.Status -ne 'Valid' -or $signed.SignerCertificate.Subject -notmatch $company){throw "Unexpected signature: $file"}
}
function Assert-NativeSuccess { if($LASTEXITCODE -ne 0){throw "Tool exit code $LASTEXITCODE"} }
Assert-PackageHash $source 'd2599ec5bb355a6616c0e407b9bd91c69e9aacc9c36771825fb79c178c0d379f'
$node=Get-DesktopInput node.zip 'https://nodejs.org/dist/v24.15.0/node-v24.15.0-win-x64.zip' 'cc5149eabd53779ce1e7bdc5401643622d0c7e6800ade18928a767e940bb0e62'
$sdk=Get-DesktopInput webview.zip 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74'
$installer=Join-Path $cache 'webview-install.exe'
if(!(Test-Path -LiteralPath $installer)){Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $installer}
Assert-SignedBinary $installer 'CN=Microsoft Corporation,'
if(!$Prepared){
  $Prepared='build-'+[guid]::NewGuid().ToString('N').Substring(0,8)
  $build=Join-Path $cache $Prepared
  $payload=Join-Path $build 'payload'
  New-Item -ItemType Directory -Path $payload | Out-Null
  Write-Output "Build directory $Prepared"
  tar.exe -xf $sdk -C $build lib/net462/Microsoft.Web.WebView2.Core.dll lib/net462/Microsoft.Web.WebView2.WinForms.dll build/native/x64/WebView2Loader.dll LICENSE.txt NOTICE.txt
  Assert-NativeSuccess
  Copy-Item "$build\lib/net462/*.dll" $payload
  Copy-Item "$build\build/native/x64/WebView2Loader.dll" $payload
  Copy-Item "$build\LICENSE.txt" "$payload\WebView2-LICENSE.txt"
  Copy-Item "$build\NOTICE.txt" "$payload\WebView2-NOTICE.txt"
  Copy-Item $installer $payload
  $prefix='node-v24.15.0-win-x64'
  tar.exe -xf $node -C $build "$prefix/node.exe" "$prefix/LICENSE" "$prefix/node_modules/npm" "$prefix/npm.cmd" "$prefix/npx.cmd"
  Assert-NativeSuccess
  Rename-Item -LiteralPath "$build\$prefix" -NewName 'runtime'
  Copy-Item -LiteralPath "$build\runtime" -Destination "$payload\runtime" -Recurse
  Assert-SignedBinary "$payload\runtime/node.exe" 'OpenJS Foundation|Node.js Foundation'
  tar.exe -xf $source -C $payload
  Assert-NativeSuccess
  Rename-Item -LiteralPath "$payload\alex-community" -NewName 'app'
  node "$PSScriptRoot\stage.mjs" $payload
  Assert-NativeSuccess
  Push-Location "$payload\app"
  try{
    & "$payload\runtime/node.exe" "$payload\runtime/node_modules/npm/bin/npm-cli.js" ci --omit=dev --no-audit --no-fund --ignore-scripts --prefer-offline --logs-max=0
    Assert-NativeSuccess
    & "$payload\runtime/node.exe" dependencies.js
    Assert-NativeSuccess
  }finally{Pop-Location}
  if($StageOnly){return}
}
if($Prepared -notmatch '^build-[a-f0-9]{8}$'){throw 'Unexpected staging path'}
$build=Join-Path $cache $Prepared
$payload=Join-Path $build 'payload'
$compiler="$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
$updates=@("/resource:$PSScriptRoot\update-key.xml,update-key.xml","/r:System.Web.Extensions.dll","/r:System.Security.dll","$PSScriptRoot\UpdateCore.cs")
$common=@('/nologo','/platform:x64','/optimize+','/codepage:65001','/r:System.dll','/r:System.Core.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll')
& $compiler @common /target:winexe "/out:$payload\SshConsole.exe" "/win32icon:$payload\alex.ico" "$PSScriptRoot\SshConsole.cs"
Assert-NativeSuccess
& $compiler @common /target:library "/out:$payload\Desktop.dll" "/r:$payload\Microsoft.Web.WebView2.Core.dll" "/r:$payload\Microsoft.Web.WebView2.WinForms.dll" "$PSScriptRoot\Desktop.cs" "$PSScriptRoot\WindowFrame.cs" "$PSScriptRoot\DesktopUpdates.cs" "$PSScriptRoot\UpdateClient.cs" /r:System.Net.Http.dll @updates
Assert-NativeSuccess
$files=Get-ChildItem -LiteralPath $payload -Recurse -Force -File
foreach($file in $files){
  if($file.FullName -match '[\\/](\.alex-local|\.git|\.wrangler|\.env|\.dev.vars|secrets.json|[^\\/]*\.alexbackup|[^\\/]*\.log)([\\/]|$)' -or $file.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)){throw "Unexpected item: $file"}
}
$blob=Join-Path $build (([guid]::NewGuid().ToString('N'))+'.zip')
[IO.Compression.ZipFile]::CreateFromDirectory($payload,$blob,[IO.Compression.CompressionLevel]::Optimal,$false)
$hash=(Get-FileHash -LiteralPath $blob).Hash
[IO.File]::WriteAllText("$build\Version.cs",('internal static class Bundle { public const string Hash="'+$hash+'"; }'))
& $compiler @common /target:winexe "/out:$target" "/win32manifest:$PSScriptRoot\desktop.manifest" "/win32icon:$payload\alex.ico" "/resource:$blob,bundle.zip" "/resource:$source,server.zip" "/r:System.IO.Compression.dll" "$build\Version.cs" "$PSScriptRoot\Launcher.cs" @updates
Assert-NativeSuccess
$sum=(Get-FileHash -LiteralPath $target).Hash.ToLowerInvariant()+'  '+[IO.Path]::GetFileName($target)
Set-Content -LiteralPath "$target.sha256" -Value $sum -Encoding ascii
Write-Output $sum
Write-Output "Bundled files: $($files.Count)"
$started=[DateTime]::UtcNow
$smoke=Start-Process -FilePath $target -ArgumentList '--self-test' -WindowStyle Hidden -PassThru
if(!$smoke.WaitForExit(120000) -or $smoke.ExitCode -ne 0){throw 'Desktop self-test failed. Previous versions retained.'}
$passed=Get-ChildItem -LiteralPath ([IO.Path]::GetTempPath()) -Directory -Filter "AlexDesktop-test-$($smoke.Id) *" |
  Where-Object { !$_.LinkType -and $_.CreationTimeUtc -ge $started.AddSeconds(-2) -and (Test-Path -LiteralPath (Join-Path $_.FullName 'pass.txt')) }
if(!$passed){throw 'Missing desktop test result. Previous versions retained.'}
& (Join-Path $project 'release/desktop/retain.ps1') -Built $target

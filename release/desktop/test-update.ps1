# Offline. The actual signed EXE is validated but never run with a user's profile.
$ErrorActionPreference='Stop'
$src=$PSScriptRoot
$version='0.6.3-rc.26'
$dist=(Resolve-Path "$src\../../dist").Path
$binary=(Resolve-Path "$dist/Alex-Community-$version-win-x64.exe").Path
$manifest=(Resolve-Path "$dist/updates/v$version/alex-update.json").Path
$dir=Join-Path "$dist/desktop-build" ('update-test-'+[guid]::NewGuid().ToString('N').Substring(0,8))
[void][IO.Directory]::CreateDirectory($dir)
$compiler="$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
$common=@('/nologo','/platform:x64','/codepage:65001','/r:System.Net.Http.dll','/r:System.Web.Extensions.dll','/r:System.Security.dll')
& $compiler @common "/resource:$src\update-key.xml,update-key.xml" "/out:$dir\test.exe" "$src\UpdateCore.cs" "$src\UpdateClient.cs" "$src\UpdateTests.cs"
if($LASTEXITCODE){throw 'test compile'}
& "$dir\test.exe" $binary $manifest $dir
if($LASTEXITCODE){throw 'offline update checks failed'}

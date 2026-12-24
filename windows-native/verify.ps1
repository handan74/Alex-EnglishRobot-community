# Local Windows x64 architecture test. Never run against an installed instance.
param(
 [Parameter(Mandatory)][ValidateSet('Community','Personal')][string]$Edition,
 [Parameter(Mandatory)][string]$SourceZip,
 [Parameter(Mandatory)][string]$NodeZip,
 [Parameter(Mandatory)][string]$Sdk,
 [Parameter(Mandatory)][string]$IconFile,
 [ValidateRange(0,20)][int]$Runs=1
)
$ErrorActionPreference='Stop'
$env:DOTNET_CLI_TELEMETRY_OPTOUT='1'
$env:DOTNET_NOLOGO='1'
$env:DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE='1'
$env:WRANGLER_SEND_METRICS='false'
$env:npm_config_offline='true'
function Confirm-Run { if($LASTEXITCODE -ne 0){throw "Command exited with $LASTEXITCODE"} }
$project=(Get-Item -LiteralPath "$PSScriptRoot/..").FullName
$source=(Resolve-Path -LiteralPath $SourceZip).Path
$node=(Resolve-Path -LiteralPath $NodeZip).Path
$sdkRoot=(Resolve-Path -LiteralPath $Sdk).Path
$icon=(Resolve-Path -LiteralPath $IconFile).Path
$slug='alex-'+$Edition.ToLowerInvariant()
$hash=(Get-FileHash -LiteralPath $source).Hash
if($hash -ne 'd2599ec5bb355a6616c0e407b9bd91c69e9aacc9c36771825fb79c178c0d379f' -and $Edition -eq 'Community'){throw 'Community archive mismatch'}
if($Edition -eq 'Personal'){
 $pins=Get-Content "$project/release/desktop/pins.json" -Raw | ConvertFrom-Json
 if($hash -ne $pins.personal){throw 'Personal archive mismatch'}
}
if((Get-FileHash -LiteralPath $node).Hash -ne 'cc5149eabd53779ce1e7bdc5401643622d0c7e6800ade18928a767e940bb0e62'){throw 'Node archive mismatch'}
$kind='winui'
$work=New-Item -ItemType Directory -Path "$project/dist/$kind-$Edition-$([guid]::NewGuid().ToString('N').Substring(0,8))"
$dest=New-Item -ItemType Directory -Path "$work/app"
Write-Output $work.FullName
tar.exe -xf $source -C $dest
Confirm-Run
Rename-Item -LiteralPath "$dest/$slug" -NewName 'core'
$prefix='node-v24.15.0-win-x64'
tar.exe -xf $node -C $work "$prefix/node.exe" "$prefix/LICENSE" "$prefix/node_modules/npm"
Confirm-Run
Copy-Item -LiteralPath "$work/$prefix/node.exe","$work/$prefix/LICENSE" -Destination $dest
Copy-Item -LiteralPath "$work/$prefix/node_modules" -Destination $dest -Recurse
Copy-Item -LiteralPath $source -Destination "$dest/server.zip"
& "$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /platform:x64 /optimize+ /codepage:65001 /target:winexe "/out:$dest/SshConsole.exe" "/win32icon:$icon" "$project\release\desktop\SshConsole.cs"
Confirm-Run
Copy-Item -LiteralPath $icon -Destination "$dest/alex.ico"
foreach($file in 'bridge.mjs','sandbox.mjs','probe.mjs','cloud-session.mjs','actions.mjs','manager.mjs','stage.mjs'){Copy-Item -LiteralPath "$PSScriptRoot/$file" -Destination "$dest/core"}
Push-Location "$dest/core"
try{
 & "$dest/node.exe" stage.mjs
 Confirm-Run
 & "$dest/node.exe" "$work/$prefix/node_modules/npm/bin/npm-cli.js" ci --offline --ignore-scripts --omit=dev --no-fund --no-audit --logs-max=0
 Confirm-Run
 & "$dest/node.exe" "$PSScriptRoot/test-protocol.mjs" $Edition
 Confirm-Run
 & "$dest/node.exe" "$PSScriptRoot/test-manager.mjs" $Edition
 Confirm-Run
 & "$dest/node.exe" --input-type=module -e "import {portrait} from './assets/card-art.js'; import {writeFileSync} from 'node:fs'; writeFileSync('../avatar.jpg',Buffer.from(portrait,'base64'))"
 Confirm-Run
}finally{Pop-Location}
$runtime=New-Item -ItemType Directory -Path "$dest/runtime"
$fx='10.0.16'
$parts=@("host/fxr/$fx","shared/Microsoft.NETCore.App/$fx")
foreach($part in $parts){
 $target=New-Item -ItemType Directory -Path "$runtime/$part" -Force
 Copy-Item -Path "$sdkRoot/$part/*" -Destination $target -Recurse
}
Copy-Item -LiteralPath "$sdkRoot/LICENSE.txt","$sdkRoot/ThirdPartyNotices.txt" -Destination $runtime
$options=@('-c','Release','-o',$dest.FullName,"-p:Edition=$Edition","-p:IconFile=$icon",'-p:UseSharedCompilation=false','--artifacts-path',"$work/build")
$exe="$dest/Alex-$Edition-WinUI-Probe.exe"
& "$sdkRoot/dotnet.exe" publish "$project/windows-winui/Alex.WinUI.csproj" @options '-p:RestoreLockedMode=true' '-p:RestoreSources=https://api.nuget.org/v3/index.json'
Confirm-Run
if(Get-ChildItem $dest -Recurse -Filter '*WebView*'){throw 'Unexpected browser component'}
if($Runs -eq 0){Write-Output "STAGED $exe"; return}
for($i=1;$i -le $Runs;$i++){
 $timer=[Diagnostics.Stopwatch]::StartNew()
 $p=Start-Process -FilePath $exe -ArgumentList '--self-test' -PassThru -WindowStyle Hidden
 if(!$p.WaitForExit(30000)){throw 'Timeout'}
 if($p.ExitCode -ne 0){
   if(Test-Path "$dest/failure.txt"){Get-Content "$dest/failure.txt"}
   throw "Self-test failed $($p.ExitCode)"
 }
 $r=Get-Content "$dest/result.json" -Raw|ConvertFrom-Json
 if($r.edition -ne $Edition){throw 'Wrong edition'}
 $r | Add-Member -NotePropertyName totalProcessMs -NotePropertyValue $timer.ElapsedMilliseconds
 $r | ConvertTo-Json -Compress | Tee-Object -FilePath "$work/runs.jsonl" -Append
}
Write-Output "PASS $Edition"

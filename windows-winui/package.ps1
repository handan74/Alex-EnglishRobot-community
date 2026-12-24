# Use the edition-specific update verifier and legacy single-instance lock.
param([Parameter(Mandatory)][string]$Build,[Parameter(Mandatory)][string]$Desktop,[Parameter(Mandatory)][string]$Dist,[switch]$Install)
$ErrorActionPreference='Stop'
$dir=Get-Item -LiteralPath $Build
if($dir.Name -notmatch '^winui-(Personal|Community)-[a-f0-9]{8}$' -or $dir.LinkType){throw 'Unexpected build'}
$edition=$dir.Name.Split('-')[1]
$src=Get-Item -LiteralPath $Desktop
$distRoot=Get-Item -LiteralPath $Dist
if($src.LinkType -or $distRoot.LinkType -or $distRoot.Name -ne 'dist'){throw 'Unexpected locations'}
$personal=$edition -eq 'Personal'
$source=Get-Content -LiteralPath "$src\Launcher.cs" -Raw
$verify=Get-Content -LiteralPath "$src\UpdateCore.cs" -Raw
if(!$source.Contains("Alex$edition-Desktop-rc12") -or !$verify.Contains("Alex-EnglishRobot-"+$edition.ToLowerInvariant()+'"') -or !$verify.Contains("Personal="+$personal.ToString().ToLowerInvariant()+";")){throw 'Wrong update channel'}
& "$PSScriptRoot/archive.ps1" -Build $dir.FullName
$zip=Get-Item -LiteralPath "$dir\Alex-$edition-WinUI-Probe.zip"
$hash=(Get-FileHash -LiteralPath $zip).Hash
if($hash -ne (Get-Content "$zip.sha256").Split(' ')[0]){throw 'Archive checksum'}
$take=$source.IndexOf('    static void Install()')
$main=$source.IndexOf('    [STAThread] static int Main')
$finish=$source.IndexOf('            Application.SetCompatibleTextRenderingDefault')
if($take -lt 0 -or $main -lt $take -or $finish -lt $main){throw 'Launcher changed'}
$code=$source.Substring(0,$take)+@'
    internal static string Payload {get{return Path.Combine(Root,"WinUI-runtime");}}
    internal static void Extract(){SafeFolder(Root);Install();}
'@ + $source.Substring($take,$main-$take).Replace('Root','Payload')+$source.Substring($main,$finish-$main)+@'
            return NativeHost.Start(activating);
        }
    }
}
'@
$code=$code.Replace('0.6.3.35','1.0.0.0').Replace('1.0.0+desktop.13','1.0.0+native.1')
$login='internal static string ReadGitLogin(){return null;}'
if($personal){
 $legacy=Get-Content -LiteralPath "$src\DesktopUpdates.cs" -Raw
 $start=$legacy.IndexOf('static string ReadGitLogin()')
 $login='internal '+$legacy.Substring($start,$legacy.IndexOf('async Task FinishUpdate()')-$start)
}
$code=$code.Replace('internal static string Payload',$login+[Environment]::NewLine+'    internal static string Payload')
if(!$code.Contains('1.0.0+native.1')){throw 'Unexpected version'}
$code+=[Environment]::NewLine+"internal static class Bundle {internal const string Hash=""$hash"";}"
Set-Content -LiteralPath "$dir\NativeLauncher.cs" -Value $code -Encoding utf8
$name="Alex-$edition-1.0.0-win-x64.exe"
$exe="$dir\$name"
$compiler="$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
& $compiler /nologo /platform:x64 /optimize+ /codepage:65001 /target:winexe "/out:$exe" "/win32manifest:$src\desktop.manifest" "/win32icon:$dir\app\alex.ico" "/resource:$zip,bundle.zip" "/resource:$src\update-key.xml,update-key.xml" /r:System.Web.Extensions.dll /r:System.Security.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.Net.Http.dll "$src\UpdateCore.cs" "$src\UpdateClient.cs" "$dir\NativeLauncher.cs" "$PSScriptRoot\..\windows-native\NativeHost.cs"
if($LASTEXITCODE){throw 'Compilation failed'}
$binary=Get-Item -LiteralPath $exe
if($binary.Length -gt 256MB -or $binary.VersionInfo.ProductName -ne "Alex $edition" -or $binary.VersionInfo.ProductVersion.Split('+')[0] -ne '1.0.0'){throw 'Wrong product or too large'}
$expected=(Get-FileHash -LiteralPath $exe).Hash
$tester=Start-Process -FilePath $exe -ArgumentList '--self-test' -PassThru -WindowStyle Hidden
if(!$tester.WaitForExit(120000)){throw 'Timed out'}
$test=Get-ChildItem -LiteralPath ([IO.Path]::GetTempPath()) -Directory -Filter "AlexDesktop-test-$($tester.Id) 测试 *" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if(!$test -or $test.LinkType -or $tester.ExitCode){throw "Self-test failed $($tester.ExitCode) $test"}
$report=Get-Content -LiteralPath "$test/WinUI-runtime/result.json" -Raw | ConvertFrom-Json
if($report.edition -ne $edition -or !$report.reconnected -or $report.switches -ne 120 -or (Get-FileHash -LiteralPath $exe).Hash -ne $expected){throw 'Failed native check'}
Copy-Item -LiteralPath "$test/WinUI-runtime/result.json" -Destination "$dir\packaged-test.json"
if($test.Name -match "^AlexDesktop-test-$($tester.Id) 测试 [0-9a-f]{6}$" -and $test.Parent.FullName -eq (Get-Item -LiteralPath ([IO.Path]::GetTempPath())).FullName.TrimEnd('\') -and !(Get-ChildItem -LiteralPath $test.FullName -Recurse -Force -Attributes ReparsePoint)){
 Remove-Item -LiteralPath $test.FullName -Recurse -Force
}
if($Install){
 $dest=Join-Path $distRoot.FullName 'local-test-v1.0.0'
 if(!(Test-Path -LiteralPath $dest)){New-Item -Path $dest -ItemType Directory|Out-Null}
 if((Get-Item -LiteralPath $dest).LinkType){throw 'Invalid destination'}
 $target=Join-Path $dest $name
 foreach($path in @($target,"$target.sha256")){
    if((Get-Item -LiteralPath $path -ErrorAction SilentlyContinue).LinkType){throw 'Invalid file'}
 }
 if(Get-Process -Name $binary.BaseName -ErrorAction SilentlyContinue){throw 'Running copy preserved'}
 Copy-Item -LiteralPath $exe -Destination $target
 if((Get-FileHash -LiteralPath $target).Hash -ne $expected){throw 'Invalid copy'}
 Set-Content -LiteralPath "$target.sha256" -Value ($expected.ToLowerInvariant()+'  '+$name) -Encoding ascii
 & "$distRoot/../release/desktop/retain.ps1" -Built $target
}
Write-Output "PASS $name $($binary.Length) $expected"

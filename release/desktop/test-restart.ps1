# Real Windows process handoff with an ephemeral key, a temporary profile and WebView2 self-test.
param([Parameter(Mandatory)][ValidatePattern('^build-[a-f0-9]{8}$')][string]$Prepared)
$ErrorActionPreference='Stop'
$src=$PSScriptRoot
$dist=(Resolve-Path "$src\..\..\dist").Path
$build="$dist\desktop-build\$Prepared"
$id=[guid]::NewGuid().ToString('N').Substring(0,8)
$dir="$dist\desktop-build\restart-test-$id"
$root="$dir\isolated"
$payload="$dir\payload"
$version='0.6.3-rc.35'
$compiler="$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
[void][IO.Directory]::CreateDirectory("$root\updates")
[void][IO.Directory]::CreateDirectory("$root\app\.alex-local")
[IO.File]::WriteAllText("$root\app\.alex-local\sentinel.txt",$id)
if(Test-Path -LiteralPath "$build\payload\app\.alex-local"){throw 'Use a clean build'}
Copy-Item -LiteralPath "$build\payload" -Destination $payload -Recurse
$rsa=[Security.Cryptography.RSA]::Create(3072)
try{
    [IO.File]::WriteAllText("$dir\test-key.xml",$rsa.ToXmlString($false))
    $common=@('/nologo','/platform:x64','/codepage:65001','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:System.Web.Extensions.dll','/r:System.Security.dll',"/resource:$dir\test-key.xml,update-key.xml","$src\UpdateCore.cs")
    & $compiler /target:library "/out:$payload\Desktop.dll" "/r:$payload\Microsoft.Web.WebView2.Core.dll" "/r:$payload\Microsoft.Web.WebView2.WinForms.dll" "$src\Desktop.cs" "$src\WindowFrame.cs" "$src\DesktopUpdates.cs" "$src\UpdateClient.cs" /r:System.Net.Http.dll @common
    if($LASTEXITCODE){throw 'desktop compile'}
    [IO.Compression.ZipFile]::CreateFromDirectory($payload,"$dir\bundle.zip",[IO.Compression.CompressionLevel]::Fastest,$false)
    $hash=(Get-FileHash -LiteralPath "$dir\bundle.zip").Hash
    [IO.File]::WriteAllText("$dir\Bundle.cs",('internal static class Bundle { public const string Hash="'+$hash+'"; }'))
    $launcher=[IO.File]::ReadAllText("$src\Launcher.cs")
    $a=$launcher.IndexOf('        Testing=args.')
    $b=$launcher.IndexOf('        bool activating=')
    if($a -lt 0 -or $b -le $a){throw 'Launcher changed'}
    $isolated=@"
        Testing=true;
        Root=@"$root";
        string key=@"Local\AlexIsolated-$id";
"@
    $launcher=$launcher.Substring(0,$a)+$isolated+$launcher.Substring($b)
    $launcher=$launcher.Replace('MessageBox.Show("未能安全切换版本。请关闭 Alex 后重新打开原来的程序。","Alex Community");','File.WriteAllText(Path.Combine(Root,"refused.txt"),"refused");')
    if($launcher.Contains('SpecialFolder.LocalApplicationData') -or !$launcher.Contains('refused.txt')){throw 'Isolation check'}
    [IO.File]::WriteAllText("$dir\Launcher.cs",$launcher)
    & $compiler /target:winexe "/out:$dir\fixture.exe" "/win32manifest:$src\desktop.manifest" "/win32icon:$payload\alex.ico" "/resource:$dir\bundle.zip,bundle.zip" "/resource:$dist\alex-community-$version.zip,server.zip" "/r:System.IO.Compression.dll" "$dir\Bundle.cs" "$dir\Launcher.cs" @common
    if($LASTEXITCODE){throw 'launcher compile'}
    $exe=Get-Item "$dir\fixture.exe"
    $hash=(Get-FileHash -LiteralPath $exe.FullName).Hash
    $data=[Text.Encoding]::UTF8.GetBytes((@{version=$version;product='alex-community-win-x64';repo='handan74/Alex-EnglishRobot-community';size=$exe.Length;sha256=$hash;notes='offline rehearsal'}|ConvertTo-Json -Compress))
    $sig=$rsa.SignData($data,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $signed=@{payload=[Convert]::ToBase64String($data);signature=[Convert]::ToBase64String($sig)}|ConvertTo-Json -Compress
    [IO.File]::WriteAllText("$root\updates\staged.json",$signed)
    Copy-Item -LiteralPath $exe.FullName -Destination "$root\updates\$hash.exe"
}finally{$rsa.Dispose()}
@'
using System;
using System.IO;
[assembly:System.Reflection.AssemblyInformationalVersion("0.6.3-rc.26")]
class Parent {
    static int Main(string[] args){
        string root=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"isolated");
        string plan=@"{""version"":""0.6.3-rc.35"",""until"":"+((long)(DateTime.UtcNow-new DateTime(1970,1,1)).TotalMilliseconds+900000)+"}";
        if(!UpdateCore.Launch(root,args[0]!="reopen",plan))return 2;
        return args[0]=="broken"?1:0;
    }
}
'@ | Set-Content -LiteralPath "$dir\Parent.cs"
& $compiler "/out:$dir\parent.exe" "$dir\Parent.cs" @common
if($LASTEXITCODE){throw 'parent compile'}
function Invoke-UpdateRehearsal([string]$Mode,[string]$Marker,[int]$Expected){
    $proc=Start-Process -WindowStyle Hidden -PassThru -FilePath "$dir\parent.exe" -ArgumentList $Mode
    if(!$proc.WaitForExit(25000) -or $proc.ExitCode -ne $Expected){throw "parent failed $Mode"}
    for($i=0;$i -lt 250;$i++){
        if(Test-Path -LiteralPath "$root\failure.txt"){throw [IO.File]::ReadAllText("$root\failure.txt")}
        if(Test-Path -LiteralPath "$root\$Marker"){return}
        Start-Sleep -Milliseconds 200
    }
    throw "Timeout $Mode in $dir"
}
Invoke-UpdateRehearsal broken refused.txt 1
if(Test-Path -LiteralPath "$root\updates\active.json"){throw 'bad activation'}
Write-Output 'PASS abnormal parent exit refused'
Invoke-UpdateRehearsal switch pass.txt 0
if([IO.File]::ReadAllText("$root\updates\active.json") -cne $signed){throw 'active metadata mismatch'}
Write-Output 'PASS signed restart and activation after WebView2 ready'
Rename-Item -LiteralPath "$root\pass.txt" -NewName 'activated.txt'
Start-Sleep -Milliseconds 1200
Invoke-UpdateRehearsal reopen pass.txt 0
if([IO.File]::ReadAllText("$root\app\.alex-local\sentinel.txt") -cne $id){throw 'data not retained'}
Write-Output 'PASS original entry opens confirmed cached version, synthetic persistent data retained'

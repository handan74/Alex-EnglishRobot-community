# Local simulation only. The verifier under test uses a throwaway public key.
# No production signing key, existing credential or release endpoint is used.
param([Parameter(Mandatory)][string]$Desktop,[Parameter(Mandatory)][string]$Binary)
$ErrorActionPreference='Stop'
$src=Get-Item -LiteralPath $Desktop
$file=Get-Item -LiteralPath $Binary
if($file.Name -notmatch '^Alex-(Community|Personal)-(\d+\.\d+\.\d+(?:-rc\.\d+)?)-win-x64\.exe$' -or $file.LinkType){throw 'Not a native test build'}
$edition=$Matches[1]
$version=$Matches[2]
$other=if($edition -eq 'Community'){'Personal'}else{'Community'}
$code=Get-Content "$src/UpdateTests.cs" -Raw
if(!$code.Contains("Alex-$edition-")){throw 'Wrong source edition'}
$dir=New-Item -Path (Join-Path ([IO.Path]::GetTempPath()) ("Alex-Update-Fixture-"+[Guid]::NewGuid().ToString("N"))) -ItemType Directory
$key=[System.Security.Cryptography.RSA]::Create(3072)
try{
 $metadata=@{version=$version;notes='Offline test';sha256=(Get-FileHash $file).Hash;size=$file.Length}
 foreach($item in $edition,$other){
  $kind=$item.ToLowerInvariant()
  $metadata.repo="handan74/Alex-EnglishRobot-$kind"
  $metadata.product="alex-$kind-win-x64"
  $bytes=[Text.Encoding]::UTF8.GetBytes(($metadata|ConvertTo-Json -Compress))
  $sig=$key.SignData($bytes,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
  @{payload=[Convert]::ToBase64String($bytes);signature=[Convert]::ToBase64String($sig)} | ConvertTo-Json -Compress | Set-Content -LiteralPath "$dir/$item.json" -Encoding ascii
 }
 Set-Content -LiteralPath "$dir/test.xml" -Value $key.ToXmlString($false) -Encoding ascii
 if(!$code.Contains('const string version="'+$version+'";')){throw 'Update tests do not match binary version'}
 $code=$code.Replace('t.Run(args[2]);','Reject<InvalidDataException>(()=>UpdateCore.Verify(File.ReadAllText(args[3])));Console.WriteLine("PASS other edition rejected");t.Run(args[2]);')
 Set-Content -LiteralPath "$dir/Test.cs" -Value $code -Encoding utf8
 & "$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /platform:x64 /codepage:65001 /r:System.Net.Http.dll /r:System.Web.Extensions.dll /r:System.Security.dll "/resource:$dir\test.xml,update-key.xml" "/out:$dir\test.exe" "$src\UpdateCore.cs" "$src\UpdateClient.cs" "$dir\Test.cs"
 if($LASTEXITCODE){throw 'Verifier compilation failed'}
 & "$dir/test.exe" $file.FullName "$dir/$edition.json" $dir.FullName "$dir/$other.json"
 if($LASTEXITCODE){throw 'Update fixture failed'}
}finally{
 $key.Dispose()
 if($dir.Parent.FullName -eq (Get-Item -LiteralPath ([IO.Path]::GetTempPath())).FullName.TrimEnd('\') -and $dir.Name -match '^Alex-Update-Fixture-[a-f0-9]{32}$' -and !$dir.LinkType -and !(Get-ChildItem $dir -Recurse -Force -Attributes ReparsePoint)){
  Remove-Item -LiteralPath $dir.FullName -Force -Recurse
 }
}

# Alex Windows x64 · v1.0.0

桌面客户端使用 WinUI 3。普通用户从 Releases 选择 EXE 即可运行。构建需要 Windows x64、PowerShell 7、Node.js 24、.NET SDK 10.0.405（含运行时 10.0.16）、.NET Framework 4.8 编译器和 tar。WebView2 版本仅保留在历史标签 webview2-final，旧入口 build.ps1 已停用。

## 构建社区版

从仓库根目录执行。先在 dist 放入本次 Release 的 alex-community-1.0.0.zip、Node.js 官方 node-v24.15.0-win-x64.zip，以及解压到 dist/dotnet10 的 SDK。校验压缩包后在空目录生成图标并预热 npm 依赖缓存。verify.ps1 在独立目录按锁文件离线安装 Node 依赖，核对源码和运行环境，编译后运行隔离自检。

~~~powershell
npm ci --no-audit --no-fund
$inputDir=New-Item -ItemType Directory -Path ("dist/icon-"+[guid]::NewGuid().ToString('N'))
$source="dist/alex-community-1.0.0.zip"
if((Get-FileHash $source).Hash -ne "d2599ec5bb355a6616c0e407b9bd91c69e9aacc9c36771825fb79c178c0d379f"){throw 'Unexpected source'}
tar.exe -xf $source -C $inputDir
node windows-winui/icon.mjs $inputDir "$inputDir/alex-community"
./windows-native/verify.ps1 -Edition Community -SourceZip $source -NodeZip dist/node-v24.15.0-win-x64.zip -Sdk dist/dotnet10 -IconFile "$inputDir/alex.ico" -Runs 1
~~~

将首行输出的 winui-Community-xxxxxxxx 目录完整路径赋给 $build，再执行以下命令。

~~~powershell
./windows-winui/package.ps1 -Build $build -Desktop release/desktop -Dist dist
./windows-native/test-updates.ps1 -Desktop release/desktop -Binary "$build/Alex-Community-1.0.0-win-x64.exe"
~~~

本地构建无需维护者私钥。独立发行请改用自己的产品名、数据目录、更新来源和验证公钥。正式客户端下载时验证更新清单签名。EXE 暂无 Windows 发行者证书。首次下载请核对 SHA-256。

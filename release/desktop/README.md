# Windows x64 桌面客户端

使用 Windows x64、PowerShell 7、.NET Framework 4.8 编译器、Node.js 24 及系统 tar。从仓库根目录运行 npm ci 安装开发依赖。

从本仓库 Releases 下载 v0.6.3-rc.27 附件 alex-community-0.6.3-rc.27.zip，保持文件名不变并放入 dist/。构建脚本会核对固定的 SHA-256，并下载校验运行环境。请勿用 GitHub 自动打包的 Source code 替代发布附件。

运行 ./release/desktop/build.ps1 生成 EXE。运行 EXE 时传入 --self-test 可在独立临时目录验证安装。若调整程序源码，需要同步构建输入的散列及版本。官方私钥不参与本地编译。独立发行请自行配置签名、公钥、产品标识、数据目录和更新来源。

桌面程序只接受通过内置公钥验证的更新包。首次下载时请核对发行者账号、版本和 SHA-256。目前没有 Windows 发布者证书。

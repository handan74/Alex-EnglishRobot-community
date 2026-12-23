# Alex Community 桌面测试版

## WebView2 归档

Git 标签 `webview2-final` 对应最后一个 WebView2 版本 `0.6.3-rc.35`。维护时保留该版本的程序、源码包和 SHA-256 校验文件。轮换脚本排除此版本，另保留最近三个不同版本。可运行 `./release/desktop/test-retain.ps1` 离线验证。

Windows x64 的单文件入口基于社区源码包 0.6.3-rc.35。启动时不读取个人版目录。无需管理员安装，不注册开机启动。程序没有代码签名，当前仅用于测试。

## 个人版与双版校验

个人版从同一套桌面源码生成。两版的系统托盘、程序目录、进程锁和更新清单相互隔离。个人版使用 `%LOCALAPPDATA%\AlexPersonal\Desktop-rc12`，社区版沿用 `%LOCALAPPDATA%\AlexCommunity\Desktop-rc12`。请勿把个人版程序或其服务器源码包转发给其他人。

先在工作区根目录生成两份源码包，校验散列并更新 `pins.json`、社区构建脚本与 `Desktop.cs` 中的固定值。执行 `node release/verify-pair.mjs`，再运行 `node release/desktop/personal.mjs` 和 `./dist/personal-desktop/build.ps1`。社区版构建方式见下文。个人版签名脚本使用同一个维护入口并加 `-Personal`，签名清单独立写到 `dist/updates-personal`。签名完成后执行 `node release/verify-pair.mjs --signed` 拒绝串包。个人版的本地测试脚本从 `dist/personal-desktop` 运行。

## 运行与退出

双击 `Alex-Community-0.6.3-rc.35-win-x64.exe`，第一次打开会在当前用户目录释放程序。Node.js 24.15.0、npm 和基础依赖已经内置。若缺少 WebView2，需同意由微软引导程序联网安装。Cloudflare 工具及 QQ 扫码组件按需下载。

- 先选微信或 QQ 进入实际接入流程。模型试聊可跳过。授权会使用系统浏览器，验证后切回桌面窗口。
- 从首页顶部的「功能自检」查看试聊模型或运行配置。只有点「一键检测」才会向模型发送样例，可能计费。首次接入也可检查。
- 首次配置后默认进入日常管理。使用顶部切换栏可返回安装与配置。验证设备后可在窗口中调整功能开关、问候时间和 QQ 语音格式。私聊可直接说出提醒和生词需求。临时模式退出会清除任务。已部署的云端和独立服务器需另行升级。
- 桌面修订版 3 将本机向导页头与标题栏合并。拖动页头空白处可移动窗口，双击可最大化或还原。右上角保留窗口控制按钮，外观可选跟随系统、浅色或深色。服务器页面、系统高对比度模式和不支持页头拖动的旧版 WebView2 保留系统标题栏。
- 首页按窗口高度调整。普通双栏窗口中，试聊和保存按钮留在底部，长列表和试聊记录只在所在区域滚动。窗口特别窄时两栏改为上下排列，可在内容区向下滚动。
- 自有服务器在第一步保存干净的服务器源码包。把它上传到服务器，按向导执行命令。建立隧道时核对系统 OpenSSH 的指纹，保持该窗口运行。请勿转发授权码。
- 关闭窗口时可选「收起到托盘」或「退出 Alex」。收起到托盘会保留进程和临时凭据。双击托盘图标可恢复窗口，再次运行同一个 EXE 也会显示已有窗口。托盘菜单可返回本机向导，当前的 SSH 管理隧道会断开。
- 退出后本机机器人停止，临时模式的数据随进程结束。主动选择常驻后，数据写入当前用户的受限文件，未额外加密。重新打开后选择「恢复运行」。退出本机程序不会停用 Cloudflare 或独立运行的服务器。
- 本版缓存和常驻数据位于 `%LOCALAPPDATA%\AlexCommunity\Desktop-rc12`，其中 `app\.alex-local` 可能包含账号和私聊数据。只转发原始 EXE，切勿转发此目录。移除时先备份需要的数据、退出账号、撤销绑定并退出程序。确认无需保留常驻数据后才可删除该版本目录和 EXE。若已部署云端或服务器实例，需要单独停用。

每次启动桌面进程检查一次对应版本的 Releases。有可用签名更新时显示更新窗口，遇到其他弹窗会延后提示。无更新、断网或未授权时不打断操作，仍可手动检查。连接已有 Cloudflare 部署后可从「日常管理」单独核对并升级 Worker。

## 维护

RC.21 起，检查更新自动核对已连接的部署。只需确认一次。自建服务器先完成 SSH 授权，缺少联动更新支持的旧服务需先单独更新。RC.14 及更早的桌面程序需先手动换用新版 EXE。旧版自建服务器需先按社区版 GUIDE.md 迁移一次。桌面升级沿用原数据目录，临时运行数据会随退出清除。程序不会注册开机自启或在后台定时检查。

### 发布更新

RC.22 修复了部分 Windows 系统检查更新时拒绝系统默认 TLS 的问题。RC.21 或更早版本无法检查时，先从托盘退出并手动打开新版。请勿移除 Launcher.cs 中的 TargetFramework 声明。离线模拟无法覆盖真实 TLS 握手，发布前应使用候选版实际的 Desktop.dll、启动程序声明的目标框架和较低的模拟版本号，在临时目录验证已发布包的发现、下载和完整性。不要激活下载的版本或使用真实聊天数据。

桌面安装包只在校验通过的 GitHub 附件域名上请求分段，收到 HTTP 200 时直接使用完整响应。进度更新后重新计算 10 分钟等待时间。中断或任何校验失败都不会激活新版本。

1. 固定公开来源为 `handan74/Alex-EnglishRobot-community`，不携带 GitHub 令牌。发布标签用 `v0.6.3-rc.35` 或 `v1.0.0` 等格式，候选版标为预发布。每次发布使用新的版本号，保持社区清单、校验脚本、桌面构建、程序集和清单版本一致。重新生成社区 ZIP 并审查后，把 SHA-256 同步到 build.ps1 和 Desktop.cs。
2. 由维护者在受信任的 Windows 账户下构建，再运行 `./release/desktop/sign-update.ps1 -Version '0.6.3-rc.35'`。签名说明默认取自 release/release-notes.json 的首条中文日志，可用 -Notes 明确覆盖。每次发版先维护此文件，最新版本放在首位，最近十版随包提供。脚本会检查 EXE 内的源码与外部 ZIP 一致，并在 `dist/updates/v0.6.3-rc.35/` 生成签名清单。它不会发布。该签名用于更新验证，Windows 发行者证书需另行办理。
3. `update-key.xml` 仅含公开验证密钥。维护者私钥由当前用户的 Windows DPAPI 保护，位于仓库外的 `%LOCALAPPDATA%\AlexCommunity-Maintainer`。不得上传或分发这个目录。妥善备份维护环境，勿重复初始化。失去原密钥后，旧安装不会接受新密钥，需要手动安装带新公钥的版本。
4. 发布前执行 `./release/desktop/test-update.ps1`、`node release/desktop/test-server.mjs`、`node release/desktop/test-server.mjs --paired` 和 `./release/desktop/test-restart.ps1 -Prepared build-xxxxxxxx`，最后一项填写当次干净构建目录名。回归测试中旧版、新版的示例版本号随本次发布一起更新。另运行下方 EXE 自检和浏览器布局测试。
5. 获准发布后，在同一个 Release 上传 `Alex-Community-0.6.3-rc.35-win-x64.exe`、`alex-community-0.6.3-rc.35.zip` 和 `alex-update.json`。不要用平台自动生成的仓库快照替代源码包。附件全部上传成功后再公开。先在独立环境验证真实跨版本更新。

### 恢复

桌面端只在新版管理页启动并授权成功后更新 `updates/active.json`。启动失败时重新打开原 EXE。如果已确认的版本不能启动，关闭程序后备份并改名此文件，再运行原 EXE。源码版在原数据目录中用 `releases/active` 标记版本。只在确认数据兼容后手动回退代码。Cloudflare 版本需要从原安装目录核对生产状态，必要时从控制台回退。代码回退无法撤销数据写入。

### 构建与自检

在个人工作区根目录用 Windows x64 PowerShell 7 运行 `./release/desktop/build.ps1`。需要校验通过的 rc.35 源码包、Node、sharp、.NET Framework 4.8 编译器以及系统 tar。构建脚本校验上游 Node、WebView2 SDK 的固定散列及微软运行时引导程序的签名。输出 EXE 和 SHA-256 文件到 `dist`。构建工具不部署、不推送、不改变个人实例。

从根目录执行 `Start-Process -FilePath ./dist/Alex-Community-0.6.3-rc.35-win-x64.exe -ArgumentList '--self-test' -WindowStyle Hidden -Wait -PassThru` 进行独立自检。使用全新的临时目录和虚构名字，不发模型请求，不绑定平台。应退出为 0，并在临时目录 `AlexDesktop-test-进程号 测试 随机值` 下生成 `pass.txt`。自检失败查看同目录的 `failure.txt`。发布前另验全新电脑、真实登录、平台收发、第三方许可和签名。

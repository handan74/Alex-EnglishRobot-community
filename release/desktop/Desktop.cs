using System;
using System.Windows.Forms;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

public sealed partial class Desktop : Form {
    readonly string root;
    readonly bool test;
    readonly EventWaitHandle wake;
    readonly WebView2 view=new WebView2();
    readonly Label status=new Label{Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleCenter};
    readonly NotifyIcon tray=new NotifyIcon();
    readonly System.Windows.Forms.Timer poll=new System.Windows.Forms.Timer{Interval=350};
    Process node;
    string local,pendingHome;
    bool ready,closing,finished,broken,checkedAtLaunch;
    IntPtr job;
    int tests;
    const string remote="http://127.0.0.1:47821";
    const string title="Alex Community";
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr attr,string name);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int kind,IntPtr info,uint length);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

    public Desktop(string folder,bool selfTest,EventWaitHandle activate,bool updatePending){
        activating=updatePending;
        root=folder;test=selfTest;wake=activate;
        Text=title;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition=FormStartPosition.CenterScreen;
        var screen=Screen.PrimaryScreen.WorkingArea;
        float scale;
        using(var g=Graphics.FromHwnd(IntPtr.Zero))scale=g.DpiX/96;
        MinimumSize=new Size(Math.Min(780,screen.Width),Math.Min(550,screen.Height));
        Size=new Size(Math.Min((int)(1280*scale),screen.Width-30),Math.Min((int)(860*scale),screen.Height-28));
        bool dark=Object.Equals(Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize","AppsUseLightTheme",1),0);
        InitFrame(scale,dark);
        status.Font=new Font("Microsoft YaHei UI",12);
        status.Text="正在启动 Alex…";
        Controls.Add(status);
        view.Dock=DockStyle.Fill;
        view.DefaultBackgroundColor=BackColor;
        Controls.Add(view);
        if(test){Opacity=0;ShowInTaskbar=false;}
        var menu=new ContextMenuStrip();
        menu.Items.Add("打开 Alex",null,(s,e)=>ShowWindow());
        menu.Items.Add("返回本机向导",null,(s,e)=>Home());
        menu.Items.Add("保存服务器源码包…",null,(s,e)=>SaveServer());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出 Alex",null,(s,e)=>Quit());
        tray.ContextMenuStrip=menu;
        tray.Icon=Icon;tray.Text="Alex Community · 双击打开";
        tray.DoubleClick+=(s,e)=>ShowWindow();
        poll.Tick+=(s,e)=>{if(wake.WaitOne(0))ShowWindow();};
        poll.Start();
        Shown+=async (s,e)=>{try{await Launch();}catch(Exception error){Fail(error);}};
        FormClosing+=OnClose;
        FormClosed+=(s,e)=>{
            poll.Dispose();tray.Dispose();menu.Dispose();
            if(job!=IntPtr.Zero)CloseHandle(job);
            if(node!=null)node.Dispose();
        };
    }
    void ShowWindow(){
        if(closing)return;
        Show();
        if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
        Activate();BringToFront();
    }
    void Home(){
        if(!ready||closing||installing)return;
        ShowWindow();
        if(MessageBox.Show(this,"返回本机向导会关闭当前页面，未保存的输入将丢失。继续吗？",title,
           MessageBoxButtons.OKCancel,MessageBoxIcon.Question)!=DialogResult.OK)return;
        try{node.StandardInput.WriteLine("home");}catch(Exception ex){Fail(ex);}
    }
    void SaveServer(){
        if(closing||test)return;
        using(var dialog=new SaveFileDialog{Title="保存干净的服务器源码包",FileName="alex-community-0.6.3-rc.35.zip",Filter="ZIP 文件 (*.zip)|*.zip"}){
            if(dialog.ShowDialog(this)!=DialogResult.OK)return;
            try{
                using(Stream data=System.Reflection.Assembly.GetEntryAssembly().GetManifestResourceStream("server.zip"))
                using(Stream output=dialog.OpenFile())data.CopyTo(output);
            }catch{MessageBox.Show(this,"无法保存，请检查文件夹权限和可用空间。",title);}
        }
    }
    void Fail(Exception error){
        if(closing)return;
        broken=true;
        if(test)File.WriteAllText(Path.Combine(root,"failure.txt"),error.ToString());
        else {
            ShowWindow();
            MessageBox.Show(this,"桌面服务未能正常运行。请退出后重试，或检查 WebView2 运行时和本机目录权限。\n\n"+error.GetType().Name+"  0x"+error.HResult.ToString("X"),title,MessageBoxButtons.OK,MessageBoxIcon.Error);
        }
        Quit();
    }
    async Task Launch(){
        CoreWebView2Environment.SetLoaderDllFolderPath(root);
        bool missing=false;
        try{CoreWebView2Environment.GetAvailableBrowserVersionString();}
        catch(WebView2RuntimeNotFoundException){if(test)throw;missing=true;}
        if(missing){
            if(MessageBox.Show(this,"Alex 需要 Microsoft Edge WebView2 运行时。现在用微软安装程序联网安装吗？",title,
                MessageBoxButtons.OKCancel,MessageBoxIcon.Question)!=DialogResult.OK){Quit();return;}
            status.Text="正在安装 WebView2，请保持联网…";
            using(var installer=Process.Start(new ProcessStartInfo(Path.Combine(root,"webview-install.exe"),"/silent /install"){
                UseShellExecute=false,CreateNoWindow=true})){
                await Task.Run(()=>installer.WaitForExit());
            }
            CoreWebView2Environment.GetAvailableBrowserVersionString();
        }
        if(closing)return;
        string runtime=Path.Combine(root,"runtime");
        var start=new ProcessStartInfo(Path.Combine(runtime,"node.exe"),"host.mjs"){
            UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=Path.Combine(root,"app"),
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        foreach(var name in new[]{"NODE_OPTIONS","NODE_PATH","NODE_EXTRA_CA_CERTS","NODE_TLS_REJECT_UNAUTHORIZED","npm_execpath","NODE_DEBUG","NODE_REDIRECT_WARNINGS"})
            start.EnvironmentVariables.Remove(name);
        start.EnvironmentVariables["PATH"]=runtime+";"+Environment.SystemDirectory+";"+Environment.GetFolderPath(Environment.SpecialFolder.Windows)+";"+Path.Combine(Environment.SystemDirectory,"OpenSSH");
        start.EnvironmentVariables["WRANGLER_SEND_METRICS"]="false";
        job=CreateJobObject(IntPtr.Zero,null);
        if(job==IntPtr.Zero)throw new InvalidOperationException("Job unavailable");
        // JOBOBJECT_EXTENDED_LIMIT_INFORMATION, x64. Terminate descendants on an abnormal exit.
        IntPtr buf=Marshal.AllocHGlobal(144);
        try{
            Marshal.Copy(new byte[144],0,buf,144);
            Marshal.WriteInt32(buf,16,0x2000);
            if(!SetInformationJobObject(job,9,buf,144))throw new InvalidOperationException("Job limits");
        }finally{Marshal.FreeHGlobal(buf);}
        node=Process.Start(start);
        if(!AssignProcessToJobObject(job,node.Handle)){node.Kill();throw new InvalidOperationException("Job assignment");}
        node.EnableRaisingEvents=true;
        node.Exited+=(s,e)=>{if(!closing&&!IsDisposed)BeginInvoke((Action)(()=>Fail(new IOException("Service stopped"))));};
        node.ErrorDataReceived+=(s,e)=>{};
        node.BeginErrorReadLine();
        node.StandardInput.AutoFlush=true;
        node.StandardInput.WriteLine("start");
        string url=await NextLink();
        if(closing)return;
        local=new Uri(url).GetLeftPart(UriPartial.Authority);
        var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(root,"webview"));
        var options=env.CreateCoreWebView2ControllerOptions();
        options.IsInPrivateModeEnabled=true;
        await view.EnsureCoreWebView2Async(env,options);
        var core=view.CoreWebView2;
        await ConnectFrame(core);
        core.Settings.AreDevToolsEnabled=false;
        core.Settings.AreDefaultContextMenusEnabled=false;
        core.Settings.AreBrowserAcceleratorKeysEnabled=false;
        core.Settings.IsPasswordAutosaveEnabled=false;
        core.Settings.IsGeneralAutofillEnabled=false;
        core.Settings.AreHostObjectsAllowed=false;
        core.Settings.IsStatusBarEnabled=false;
        core.Settings.IsSwipeNavigationEnabled=false;
        core.NavigationStarting+=(s,e)=>{
            if(installing){e.Cancel=true;return;}
            if(Allowed(e.Uri)&&Origin(e.Uri)!=local)CancelUpdate();
            if(pendingHome!=null&&e.Uri=="about:blank")return;
            if(!Allowed(e.Uri)){
                e.Cancel=true;
                if(e.IsUserInitiated)External(e.Uri,false);
            }
        };
        core.NewWindowRequested+=(s,e)=>{
            e.Handled=true;
            if(e.IsUserInitiated)External(e.Uri,false);
        };
        core.WebMessageReceived+=(s,e)=>{
            if(!Allowed(e.Source))return;
            string msg;
            try{msg=e.TryGetWebMessageAsString();}catch{return;}
            if(msg=="theme:dark"||msg=="theme:light"||msg=="theme:dark:modal"||msg=="theme:light:modal")
                ApplyTheme(msg.StartsWith("theme:dark"),msg.EndsWith(":modal"));
            if(msg=="return-for-updates"&&Origin(e.Source)==remote&&Origin(core.Source)==remote&&!closing&&!installing)
                node.StandardInput.WriteLine("paired");
            if(msg=="save-server"&&Origin(e.Source)==local)BeginInvoke((Action)SaveServer);
            if(msg!=null&&msg.StartsWith("update:")&&Origin(e.Source)==local&&Origin(core.Source)==local)
                OnUpdate(msg);
            if(msg!=null&&msg.StartsWith("auth:"))External(msg.Substring(5),true);
        };
        core.PermissionRequested+=(s,e)=>{e.State=CoreWebView2PermissionState.Deny;};
        // The upstream page opens a blank tab synchronously and updates its URL after OAuth registration.
        // Keep official login outside the embedded view on both the local and SSH pages.
        await core.AddScriptToExecuteOnDocumentCreatedAsync(@"(()=>{
          const open=window.open.bind(window);
          window.open=(url,...rest)=>{
            if(url!=='about:blank')return open(url,...rest);
            return {document:{body:{}},closed:false,close(){this.closed=true},
              location:{replace(value){window.chrome.webview.postMessage('auth:'+value)}}};
          };
        })()");
        core.NavigationCompleted+=async (s,e)=>{
            if(closing)return;
            if(core.Source=="about:blank"&&pendingHome!=null){
                string target=pendingHome;
                pendingHome=null;
                core.Navigate(target);
                return;
            }
            if(!e.IsSuccess){
                if(e.WebErrorStatus==CoreWebView2WebErrorStatus.OperationCanceled)return;
                if(!test&&Origin(core.Source)==remote){
                    MessageBox.Show(this,"服务器连接已中断。请检查 SSH 隧道后重新连接。",title);
                    node.StandardInput.WriteLine("home");return;
                }
                Fail(new IOException(e.WebErrorStatus.ToString()));return;
            }
            status.Hide();view.BringToFront();
            await UpdateFrame(core);
            ready=true;tray.Visible=!test;
            if(activating&&Origin(core.Source)==local)await FinishUpdate();
            if(!checkedAtLaunch&&!closing&&Origin(core.Source)==local){
                checkedAtLaunch=true;
                core.PostWebMessageAsString("desktop-start");
            }
            Text=title+(Origin(core.Source)==remote?"  ·  自有服务器":"");
            if(test)try{await Check(core);}catch(Exception err){Fail(err);}
        };
        core.Navigate(url);
        for(;;){
            string next=await NextLink();
            if(closing)return;
            // A fragment-only navigation would leave the old one-time session on screen.
            if(Origin(next)==local){pendingHome=next;core.Navigate("about:blank");}
        }
    }
    async Task<string> NextLink(){
        var task=node.StandardOutput.ReadLineAsync();
        if(local==null&&await Task.WhenAny(task,Task.Delay(30000))!=task)throw new TimeoutException();
        string url=await task;
        if(closing)return null;
        if(url==null||!Regex.IsMatch(url,@"^http://127\.0\.0\.1:\d{1,5}/#[a-f0-9]{64}$"))throw new InvalidDataException("Invalid start response");
        return url;
    }
    static string Origin(string address){
        Uri u;
        return Uri.TryCreate(address,UriKind.Absolute,out u)&&u.UserInfo==""?u.GetLeftPart(UriPartial.Authority):"";
    }
    bool Allowed(string address){string from=Origin(address);return from==local||from==remote;}
    void External(string url,bool auth){
        if(test||closing)return;
        Uri uri;
        if(!Uri.TryCreate(url,UriKind.Absolute,out uri)||uri.Scheme!="https"||uri.UserInfo!=""||!uri.IsDefaultPort)return;
        if(auth&&(uri.Host!="auth.openai.com"||uri.AbsolutePath!="/api/accounts/authorize"))return;
        try{Process.Start(new ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true});}
        catch{MessageBox.Show(this,"无法打开默认浏览器，请检查系统浏览器设置。",title);}
    }
    void OnClose(object sender,FormClosingEventArgs e){
        if(finished)return;
        if(e.CloseReason==CloseReason.WindowsShutDown||e.CloseReason==CloseReason.TaskManagerClosing){
            closing=true;return;
        }
        e.Cancel=true;
        if(closing||installing)return;
        if(!ready||test){Quit();return;}
        var choice=CloseChoice();
        if(choice==DialogResult.Yes)Hide();
        else if(choice==DialogResult.No)Quit();
    }
    DialogResult CloseChoice(){
        using(var box=new Form{Text="关闭 Alex 窗口",Icon=Icon,StartPosition=FormStartPosition.CenterParent,
            ShowInTaskbar=false,BackColor=Canvas,ForeColor=ForeColor,Font=new Font("Microsoft YaHei UI",10),
            MinimizeBox=false,MaximizeBox=false,FormBorderStyle=FormBorderStyle.FixedDialog}){
            float scale;
            using(var g=CreateGraphics())scale=g.DpiX/96;
            Func<int,int> px=n=>(int)(n*scale);
            box.ClientSize=new Size(px(446),px(206));
            TintCaption(box,darkMode);
            box.Controls.Add(new Label{Left=px(22),Top=px(18),Width=px(410),Height=px(30),Text="要让 Alex 继续在后台运行吗？",Font=new Font("Microsoft YaHei UI",12,FontStyle.Bold)});
            box.Controls.Add(new Label{Left=px(22),Top=px(57),Width=px(402),Height=px(77),Text="收起后，双击系统托盘里的 Alex 图标即可重新打开。\n退出会停止本机收信并清除临时数据。云端和独立运行的服务器不受影响。"});
            int left=22;
            foreach(var option in new[]{DialogResult.Cancel,DialogResult.No,DialogResult.Yes}){
                bool main=option==DialogResult.Yes;
                var b=new Button{Text=main?"收起到托盘":option==DialogResult.No?"退出 Alex":"取消",
                    Left=px(left),Top=px(145),Width=px(126),Height=px(40),FlatStyle=FlatStyle.Flat,
                    BackColor=main?Color.FromArgb(121,219,188):Canvas,
                    ForeColor=main?Color.FromArgb(14,48,41):ForeColor,DialogResult=option};
                b.FlatAppearance.BorderColor=Color.FromArgb(93,143,130);
                box.Controls.Add(b);
                if(main)box.AcceptButton=b;
                if(option==DialogResult.Cancel)box.CancelButton=b;
                left+=138;
            }
            return box.ShowDialog(this);
        }
    }
    async void Quit(){
        if(closing)return;
        closing=true;tray.Visible=false;
        CancelUpdate();
        poll.Stop();view.Hide();status.Show();status.Text="正在安全退出 Alex…";
        await Task.Yield();
        try{
            if(node!=null&&!node.HasExited){
                node.StandardInput.WriteLine("stop");
                if(!await Task.Run(()=>node.WaitForExit(16500))){
                    broken=true;node.Kill();
                }else if(node.ExitCode!=0)broken=true;
            }
        }catch{broken=true;}
        if(test&&!broken&&tests==2)File.WriteAllText(Path.Combine(root,"pass.txt"),"PASS: private launch, WebView2, both channels, server handoff UI, settings persistence and clean shutdown.");
        Environment.ExitCode=broken?1:0;
        finished=true;Close();
    }
    async Task WaitFor(CoreWebView2 core,string expr,string label){
        for(int i=0;i<70;i++){
            if(await core.ExecuteScriptAsync("Boolean("+expr+")")=="true")return;
            await Task.Delay(100);
        }
        throw new Exception("Check: "+label);
    }
    async Task Check(CoreWebView2 core){
        tests++;
        if(core.Settings.AreDefaultContextMenusEnabled||core.Settings.AreBrowserAcceleratorKeysEnabled)throw new Exception("Check: browser commands");
        await WaitFor(core,"document.querySelectorAll('#looks input').length===3 && sessionStorage.admin && !location.hash && document.getElementById('blocked').hidden","admin");
        if(tests==1){
            if(await core.ExecuteScriptAsync("document.getElementById('updates').open")== "true"){
                await WaitFor(core,"document.getElementById('updateStatus').textContent.includes('更新成功')","resume after verified restart");
                await core.ExecuteScriptAsync("document.getElementById('updateClose').click()");
                await Task.Delay(100);
            }
            await core.ExecuteScriptAsync("document.getElementById('openUpdate').click()");
            await WaitFor(core,"document.getElementById('updates').open && document.getElementById('updateStatus').textContent.includes('最新') && document.getElementById('updateCurrent').textContent.includes('"+UpdateCore.Current+"')","update bridge");
            await core.ExecuteScriptAsync("document.getElementById('updateClose').click()");
            await core.ExecuteScriptAsync("document.getElementById('openGuide').click()");
            await WaitFor(core,"document.getElementById('guide').open && document.querySelectorAll('#guide .copy-action').length===1 && document.getElementById('guideLines').textContent.includes('机器人设置')","guide");
            await core.ExecuteScriptAsync("document.getElementById('guideClose').click()");
            await WaitFor(core,"!document.querySelector('dialog[open]')","guide closed");
            await core.ExecuteScriptAsync("document.getElementById('openChecks').click()");
            await WaitFor(core,"document.getElementById('checks').open && document.querySelectorAll('#checkRows .checkRow').length===6 && document.getElementById('checkAll').hidden","home checks");
            await core.ExecuteScriptAsync("document.getElementById('checkClose').click()");
            await WaitFor(core,"!document.querySelector('dialog[open]')","checks closed");
            if(canDrag&&!SystemInformation.HighContrast){
                if(!customFrame||!maximize.Visible)throw new Exception("Check: desktop caption");
                await WaitFor(core,"getComputedStyle(document.querySelector('header')).getPropertyValue('app-region')==='drag' && getComputedStyle(document.querySelector('.appearance')).getPropertyValue('app-region')==='no-drag'","title drag");
                Rectangle initial=Bounds;
                ToggleMax();
                await Task.Delay(180);
                if(WindowState!=FormWindowState.Maximized)throw new Exception("Check: maximize");
                ToggleMax();
                await Task.Delay(180);
                if(Bounds.Size!=initial.Size)throw new Exception("Check: restore size");
            }
            foreach(string mode in new[]{"dark","light","system"}){
                await core.ExecuteScriptAsync("document.querySelector('.appearance input[value="+mode+"]').click()");
                bool dark=mode=="dark"||(mode=="system"&&await core.ExecuteScriptAsync("matchMedia('(prefers-color-scheme:dark)').matches")=="true");
                for(int i=0;i<30&&darkMode!=dark;i++)await Task.Delay(50);
                if(darkMode!=dark||BackColor!=Canvas)throw new Exception("Check: theme "+mode);
            }
            await WaitFor(core,"document.scrollingElement.scrollHeight<=innerHeight && document.scrollingElement.scrollWidth<=innerWidth && (innerWidth<760 || ['wechat','qq','save','go'].every(id=>document.getElementById(id).getBoundingClientRect().bottom<=innerHeight))","fixed dashboard");
            await WaitFor(core,"(()=>{let w=window.open('about:blank','_blank');return !!w && typeof w.location.replace==='function' && w.document.body && w.closed===false})()","authorization handoff");
            using(Stream data=System.Reflection.Assembly.GetEntryAssembly().GetManifestResourceStream("server.zip"))
            using(var hash=System.Security.Cryptography.SHA256.Create()){
                if(BitConverter.ToString(hash.ComputeHash(data)).Replace("-","")!="EEE2519A3FF4BB23F02328F4B9E85AF498A023125A0DB7CBA3FA1E3A7BEA0533")throw new InvalidDataException("Server export");
            }
            using(var file=File.Create(Path.Combine(root,"first.png")))await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
            await core.ExecuteScriptAsync("document.getElementById('wechat').click()");
            await WaitFor(core,"document.querySelector('dialog[open] [data-view=cloud]') && document.getElementById('routes').offsetWidth","wechat");
            await core.ExecuteScriptAsync("document.querySelector('[data-view=cloud]').click()");
            await WaitFor(core,"document.getElementById('cloudInstall').offsetWidth","cloud tools");
            await core.ExecuteScriptAsync("document.getElementById('back').click()");
            await WaitFor(core,"document.getElementById('routes').offsetWidth","routes");
            await core.ExecuteScriptAsync("document.querySelector('[data-view=host]').click()");
            await WaitFor(core,"document.getElementById('exportSource').offsetWidth","server export");
            await core.ExecuteScriptAsync("document.getElementById('hostNext').click()");
            await WaitFor(core,"document.getElementById('sshForm').offsetWidth","SSH");
            await core.ExecuteScriptAsync("document.getElementById('close').click()");
            await WaitFor(core,"!document.querySelector('dialog[open]')","close");
            await core.ExecuteScriptAsync("document.getElementById('qq').click()");
            await WaitFor(core,"document.getElementById('routes').offsetWidth && document.querySelector('dialog[open]')","QQ");
            await core.ExecuteScriptAsync("document.querySelector('[data-view=desktop]').click()");
            await WaitFor(core,"document.getElementById('accessKey').offsetWidth","provider");
            await core.ExecuteScriptAsync("document.getElementById('close').click();document.getElementById('nick').value='Ellie';document.getElementById('save').click()");
            await WaitFor(core,"document.getElementById('saved').classList.contains('success')","save");
            node.StandardInput.WriteLine("home");
        }else{
            await WaitFor(core,"document.getElementById('nick').value==='Ellie'","restore");
            Hide();ShowWindow();Quit();
        }
    }
}

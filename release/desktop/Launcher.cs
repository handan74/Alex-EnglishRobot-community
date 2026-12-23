using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

// csc.exe does not emit this attribute. Legacy defaults reject SystemDefault TLS.
[assembly:System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.7.2")]
[assembly: AssemblyTitle("Alex Community")]
[assembly: AssemblyProduct("Alex Community")]
[assembly: AssemblyCompany("Alex contributors")]
[assembly: AssemblyVersion("0.6.3.35")]
[assembly: AssemblyFileVersion("0.6.3.35")]
[assembly: AssemblyInformationalVersion("0.6.3-rc.35+desktop.12")]
internal static class Launcher {
    internal static string Root;
    internal static bool Testing;
    internal static EventWaitHandle Wake;
    static void SafeFolder(string dir) {
        if ((Directory.CreateDirectory(dir).Attributes & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Unexpected directory link");
    }
    static void Install() {
        SafeFolder(Root);
        string marker = Path.Combine(Root, ".build");
        string prefix = Root + Path.DirectorySeparatorChar;
        using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("bundle.zip")) {
            bool installed = File.Exists(marker) && File.ReadAllText(marker)==Bundle.Hash;
            using (var sha=SHA256.Create()) {
                if (BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","")!=Bundle.Hash)
                    throw new InvalidDataException("Damaged file");
            }
            stream.Position=0;
            // A partial switch must force a full extraction on the next launch,
            // even if the interrupted version had some equal-length files.
            if(!installed&&File.Exists(marker))File.Delete(marker);
            using (var zip = new ZipArchive(stream, ZipArchiveMode.Read)) {
                var dirs = new System.Collections.Generic.HashSet<string>();
                foreach (var entry in zip.Entries) {
                    if (String.IsNullOrEmpty(entry.Name)) continue;
                    string path = Path.GetFullPath(Path.Combine(Root,entry.FullName));
                    if(!path.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException();
                    string dir = Path.GetDirectoryName(path);
                    if(dirs.Add(dir)){
                        string current=dir;
                        while(current.Length>Root.Length) {
                            SafeFolder(current);
                            current=Path.GetDirectoryName(current);
                        }
                    }
                    var file=new FileInfo(path);
                    if(file.Exists && (file.Attributes & FileAttributes.ReparsePoint)!=0) throw new IOException();
                    if(installed && file.Exists && file.Length==entry.Length) continue;
                    string tmp=path+"."+Guid.NewGuid().ToString("N").Substring(0,8);
                    try {
                        using(Stream input=entry.Open())
                        using(var output=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write)) input.CopyTo(output);
                        if(file.Exists) File.Replace(tmp,path,null);
                        else File.Move(tmp,path);
                    }finally{if(File.Exists(tmp))File.Delete(tmp);}
                }
            }
        }
        if(!File.Exists(marker) || File.ReadAllText(marker)!=Bundle.Hash) File.WriteAllText(marker,Bundle.Hash);
    }

    [STAThread] static int Main(string[] args) {
        UpdateCore.IsolateCredentials();
        Testing=args.Length==1 && args[0]=="--self-test";
        string suffix=Testing ? "-test-"+Process.GetCurrentProcess().Id : "";
        Root=Testing ? Path.Combine(Path.GetTempPath(),"AlexDesktop"+suffix+" 测试 "+Guid.NewGuid().ToString("N").Substring(0,6))
          : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"AlexCommunity","Desktop-rc12");
        string key=@"Local\AlexCommunity-Desktop-rc12-"+System.Security.Principal.WindowsIdentity.GetCurrent().User.Value+suffix;
        bool activating=args.Length==2&&args[0]=="--activate-update";
        var continuation=Environment.GetEnvironmentVariable(UpdateCore.Continuation);
        Environment.SetEnvironmentVariable(UpdateCore.Continuation,null);
        if(activating){
            try{
                int pid=Int32.Parse(args[1]);
                using(var parent=Process.GetProcessById(pid))
                using(var signal=EventWaitHandle.OpenExisting(UpdateCore.Signal(pid))){
                    UpdateCore.Activation(Root,Application.ExecutablePath);
                    AppDomain.CurrentDomain.SetData(UpdateCore.Continuation,continuation);
                    // Hold a process handle before the old instance is allowed to exit.
                    if(parent.Handle==IntPtr.Zero||parent.HasExited)throw new IOException();
                    signal.Set();
                    if(!parent.WaitForExit(35000)||parent.ExitCode!=0)throw new IOException();
                }
            }catch{
                MessageBox.Show("未能安全切换版本。请关闭 Alex 后重新打开原来的程序。","Alex Community");
                return 1;
            }
        }
        if(!Testing){
            try{if(UpdateCore.Launch(Root,false))return 0;}
            catch{
                if(MessageBox.Show("已安装的更新无法验证或启动。要使用当前文件中的版本 "+UpdateCore.Current+" 吗？","Alex Community",
                    MessageBoxButtons.OKCancel,MessageBoxIcon.Warning)!=DialogResult.OK)return 1;
            }
        }
        bool first;
        using(Wake=new EventWaitHandle(false,EventResetMode.AutoReset,key+"-show"))
        using(var gate=new Mutex(true,key,out first)) {
            if(!first){Wake.Set();return 0;}
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Environment.ExitCode=1;
            using(var splash=new Form()){
                splash.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                splash.Text="Alex Community";
                splash.FormBorderStyle=FormBorderStyle.None;
                splash.ControlBox=false;
                splash.StartPosition=FormStartPosition.CenterScreen;
                splash.ClientSize=new Size(398,144);
                bool dark=Object.Equals(Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize","AppsUseLightTheme",1),0);
                splash.BackColor=dark?Color.FromArgb(16,25,22):Color.FromArgb(241,242,234);
                splash.ForeColor=dark?Color.FromArgb(156,227,200):Color.FromArgb(20,82,65);
                var line=new Label{Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleCenter,
                    Text="Alex   ·   正在准备桌面版",Font=new Font("Microsoft YaHei UI",13,FontStyle.Bold)};
                var bar=new ProgressBar{Dock=DockStyle.Bottom,Style=ProgressBarStyle.Marquee,Height=5};
                splash.Controls.Add(line);splash.Controls.Add(bar);
                if(Testing){splash.ShowInTaskbar=false;splash.Opacity=0;}
                splash.Shown+=async (o,e)=>{
                    try {
                        await Task.Run((Action)Install);
                        line.Text="Alex   ·   正在打开配置向导";
                        var host=Assembly.LoadFrom(Path.Combine(Root,"Desktop.dll"));
                        var window=(Form)Activator.CreateInstance(host.GetType("Desktop"),Root,Testing,Wake,activating);
                        window.FormClosed+=(s,a)=>splash.Close();
                        splash.Hide();
                        window.Show();
                    }catch(Exception ex){
                        if(Testing) File.WriteAllText(Path.Combine(Root,"failure.txt"),ex.ToString());
                        else MessageBox.Show("无法准备 Alex 桌面版。请检查可用磁盘空间和当前用户目录权限，再重新打开程序。\n\n"+ex.GetBaseException().GetType().Name,"Alex Community",MessageBoxButtons.OK,MessageBoxIcon.Error);
                        splash.Close();
                    }
                };
                Application.Run(splash);
            }
            return Environment.ExitCode;
        }
    }
}

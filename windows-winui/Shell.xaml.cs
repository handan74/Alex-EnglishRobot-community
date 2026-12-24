using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Windowing;
using Windows.Graphics;

namespace Alex.Native;

public sealed partial class Shell : Window
{
    private readonly Workspace model=new();
    private readonly Stopwatch elapsed=Stopwatch.StartNew();
    private bool ready,exiting,closePending;
    private bool managing,switching,checkingManually;
    private static void Spin(ProgressRing ring,bool active){
        ring.IsActive=active;
        ring.Visibility=ShowIf(active);
    }
    private void RenderProgress(){
        var pendingAction=privateDialog==null&&(working||managing||switching||saving||checkingManually);
        Spin(SetupRing,Setup.Visibility==Visibility.Visible&&pendingAction);
        Spin(DailyRing,Daily.Visibility==Visibility.Visible&&(pendingAction||model.Loading||loadingHistory));
        Spin(UpdateRing,checkingManually);
        UpdateIcon.Visibility=ShowIf(!checkingManually);
    }
    private readonly string output=AppContext.BaseDirectory;
    [DllImport("user32.dll")] private static extern uint GetDpiForWindow(IntPtr hwnd);

    private void Resize(int w,int h)
    {
        double factor=GetDpiForWindow(WinRT.Interop.WindowNative.GetWindowHandle(this))/96d;
        AppWindow.Resize(new SizeInt32((int)Math.Round(w*factor),(int)Math.Round(h*factor)));
    }

    public Shell()
    {
        InitializeComponent();
        Title="Alex "+HostClient.Edition+" · Windows";
        Product.Text="Alex "+HostClient.Edition;
        AppWindow.SetIcon(Path.Combine(output,"alex.ico"));
        Portrait.Source=new BitmapImage(new Uri(Path.Combine(output,"avatar.jpg")));
        WeChatIcon.Source=new BitmapImage(new Uri(Path.Combine(output,"wechat.png")));
        QqIcon.Source=new BitmapImage(new Uri(Path.Combine(output,"qq.png")));
        ExtendsContentIntoTitleBar=true;
        SetTitleBar(DragArea);
        SystemBackdrop=new MicaBackdrop();
        Resize(1120,735);
        if(AppWindow.Presenter is OverlappedPresenter presenter){
            double dpi=GetDpiForWindow(WinRT.Interop.WindowNative.GetWindowHandle(this))/96d;
            presenter.PreferredMinimumWidth=(int)(760*dpi);
            presenter.PreferredMinimumHeight=(int)(480*dpi);
        }
        foreach(var item in model.Sections){
            var row=new StackPanel{Orientation=Orientation.Horizontal,Spacing=12,Padding=new Thickness(0,5,0,5)};
            var mark=new Border{Width=4,CornerRadius=new CornerRadius(2),Height=21,Background=ModelName.Foreground};
            row.Children.Add(mark);
            Root.ActualThemeChanged+=(_,_)=>mark.Background=ModelName.Foreground;
            row.Children.Add(new FontIcon{Glyph=item.Icon,FontSize=17});
            row.Children.Add(new TextBlock{Text=item.Name,FontSize=15});
            var container=new ListViewItem{Content=row,MinHeight=40,Padding=new Thickness(5,0,0,0)};
            Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(container,item.Name);
            Nav.Items.Add(container);
        }
        Nav.SelectedIndex=0;
        Nav.IsEnabled=Refresh.IsEnabled=false;
        Nav.SelectionChanged+=async (_,_)=>{
            if(ready&&!exiting&&Nav.SelectedIndex>=0){
                RestoreFilter();
                await model.SelectAsync(Nav.SelectedIndex);
            }
        };
        WireControls();
        model.PropertyChanged+=(_,_)=>Render();
        Render();
        Root.Loaded+=Loaded;
        AppWindow.Closing+=CloseWindow;
    }

    private async void CloseWindow(AppWindow sender,AppWindowClosingEventArgs e)
    {
        if(exiting)return;
        e.Cancel=true;
        if(privateDialog!=null){quit=false;return;}
        if(launcher!=null&&!quit){AppWindow.Hide();return;}
        if(!ready||saving){closePending=true;return;}
        if(dirty&&!await MayLeaveAsync()){quit=false;return;}
        exiting=true;ready=false;
        if(model.Remote&&model.Connected&&!model.Managed)await model.LogoutAsync();
        else await model.ResetAsync("");
        if(admin!=null)await admin.DisposeAsync();
        DispatcherQueue.TryEnqueue(Close);
    }

    private void Render()
    {
        RenderWorkspace();
    }

    private async void Loaded(object sender,RoutedEventArgs args)
    {
        Root.Loaded-=Loaded;
        var first=elapsed.Elapsed.TotalMilliseconds;
        if(App.Testing){
            if(launched){
                _=Listen();
                try{
                    var reply=await LauncherCall("check");
                    if(Str(reply,"current")!="1.0.0")throw new IOException("launcher mismatch");
                    await Inspect();
                    if(Existing||init["levels"]==null)throw new IOException("unexpected test root");
                    if(admin!=null){var temp=admin;admin=null;await temp.DisposeAsync();}
                }catch(Exception ex){App.Fail(ex);return;}
            }
            await model.ConnectAsync();
        }
        else{_ = Listen();await StartManagement();await ContinueUpdate();}
        ready=Nav.IsEnabled=Refresh.IsEnabled=BotSwitcher.IsEnabled=Session.IsEnabled=true;
        if(closePending){Close();return;}
        if(!App.Testing){
            await FirstRun();
            if(launched&&!exiting)_=CheckUpdates(true);
            return;
        }
        try{
            await VerifyAsync(first,elapsed.Elapsed.TotalMilliseconds);
            exiting=true;
            await model.ResetAsync("");
            Close();
        }catch(Exception error){App.Fail(error);}
    }

    private async void RefreshClick(object sender,RoutedEventArgs e)
    {
        if(!ready)return;
        if(!model.Connected){await ShowSetup();return;}
        ready=BotSwitcher.IsEnabled=Session.IsEnabled=Refresh.IsEnabled=Nav.IsEnabled=false;
        try{
            await model.SelectAsync(Nav.SelectedIndex,true);
        }finally{
            ready=BotSwitcher.IsEnabled=Session.IsEnabled=Refresh.IsEnabled=Nav.IsEnabled=true;
            if(closePending)Close();
        }
    }
}

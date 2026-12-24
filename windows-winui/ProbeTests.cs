using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;
using System.Runtime.InteropServices.WindowsRuntime;

namespace Alex.Native;

public sealed partial class Shell
{
    private Task Idle(){
        var signal=new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        if(!DispatcherQueue.TryEnqueue(DispatcherQueuePriority.Low,()=>signal.SetResult()))throw new IOException();
        return signal.Task;
    }
    private async Task Capture(string name,UIElement? content=null){
        Root.UpdateLayout();
        var bmp=new RenderTargetBitmap();
        await bmp.RenderAsync(content??Root);
        var pixels=await bmp.GetPixelsAsync();
        using var buffer=new InMemoryRandomAccessStream();
        var encoder=await BitmapEncoder.CreateAsync(BitmapEncoder.PngEncoderId,buffer);
        encoder.SetPixelData(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Premultiplied,(uint)bmp.PixelWidth,(uint)bmp.PixelHeight,96,96,pixels.ToArray());
        await encoder.FlushAsync();
        buffer.Seek(0);
        using var file=File.Create(Path.Combine(output,name+".png"));
        await buffer.AsStreamForRead().CopyToAsync(file);
    }
    private static void Require(bool pass,string message){if(!pass)throw new InvalidOperationException(message);}
    private void VerifyTheme(bool dark){
        foreach(var group in new[]{Signals,Facts}){
            Require(group.Children.Count==3,"missing dashboard values");
            foreach(Grid row in group.Children){
                var text=(TextBlock)row.Children[1];
                var color=((SolidColorBrush)text.Foreground).Color;
                if(!new Windows.UI.ViewManagement.AccessibilitySettings().HighContrast)
                    Require(color.Equals(Accent(dark))&&Contrast(color,((SolidColorBrush)ModeButton.Background).Color)>=4.5,"status contrast "+Hex(color)+" expected "+Hex(Accent(dark)));
            }
        }
        Require(Shortcuts.ActualHeight>=30&&Shortcuts.TransformToVisual(Root).TransformPoint(new Windows.Foundation.Point(0,Shortcuts.ActualHeight)).Y<=Root.ActualHeight,"clipped shortcuts");
    }
    private static bool HasText(DependencyObject node,string text){
        if(node is TextBlock t&&t.Text==text)return true;
        for(int i=0;i<VisualTreeHelper.GetChildrenCount(node);i++)
            if(HasText(VisualTreeHelper.GetChild(node,i),text))return true;
        return false;
    }
    private async Task VerifyAsync(double first,double loaded)
    {
        Require(model.Connected && model.Data is {Calls:>24,Trend.Length:7,Services.Length:4},"dashboard");
        using var ui=Process.GetCurrentProcess();
        using var service=Process.GetProcessById(model.Client.Pid);
        var privateMiB=(ui.PrivateMemorySize64+service.PrivateMemorySize64)/1048576d;
        var startupMs=(DateTime.Now-ui.StartTime).TotalMilliseconds;
        if(Environment.GetCommandLineArgs().Contains("--idle")){
            await IdleSample.MeasureAsync(ui,service,output);
            return;
        }
        ThemeClick(DayTheme,new RoutedEventArgs());
        await Idle();
        await Task.Delay(300);
        foreach(var key in Palettes.Select(p=>p.Key).Concat(new[]{"custom:#000000","custom:#ffffff","pine"})){
            accentKey=key;ApplyTheme();await Idle();VerifyTheme(false);
            Require(Contrast(Accent(true),TintFor(Accent(true),true))>=4.5,"dark accent contrast");
        }
        await Capture("dashboard");
        SwitchPane(true);cloudMode=true;DisplayInstall();await Idle();await Capture("setup");
        Require(WeChatButton.IsEnabled&&QqButton.IsEnabled&&CloudHost.IsEnabled,"setup actions");
        await SetupTask(async()=>{
            Notice.Text="正在核对 Cloudflare 工具…";
            Require(SetupRing.IsActive&&!DailyRing.IsActive,"setup spinner");
            await Task.Delay(200);await Capture("checking");
        });
        Require(!SetupRing.IsActive,"setup spinner stopped");
        SwitchPane(false);await Idle();
        VerifyTheme(false);
        Require(Graph.Children.Count>=7&&Breakdown.Children.Count==4,"dashboard charts");
        Require(BreakdownPanel().Children.Count>=10,"usage details");
        Resize(760,480);
        ThemeClick(NightTheme,new RoutedEventArgs());
        await Task.Delay(300);
        await Capture("compact");
        VerifyTheme(true);
        Require(Root.ActualTheme==ElementTheme.Dark&&Math.Abs(ThemeGroup.ActualHeight-ModeButton.ActualHeight)<1,"theme alignment");
        var last=(ListViewItem)Nav.ContainerFromIndex(5);
        Require(last!=null&&last.TransformToVisual(Nav).TransformPoint(new Windows.Foundation.Point(0,last.ActualHeight)).Y<=Nav.ActualHeight+1,"compact navigation");
        ToggleSidebar(SidebarButton,new RoutedEventArgs());
        await Idle();await Capture("icons");
        Require(collapsed&&Daily.ColumnDefinitions[0].ActualWidth<70&&SidebarIdentity.Visibility==Visibility.Collapsed&&Nav.SelectedIndex==0,"icon rail");
        ToggleSidebar(SidebarButton,new RoutedEventArgs());
        Resize(1080,680);
        ThemeClick(DayTheme,new RoutedEventArgs());
        await Task.Delay(100);
        var counts=new[]{0,30,2,6,6,6};
        var timings=new double[120];
        var layouts=new double[120];
        for(int i=0;i<timings.Length;i++){
            int page=(i+1)%6;
            var tick=Stopwatch.GetTimestamp();
            Nav.SelectedIndex=page;
            Root.UpdateLayout();
            layouts[i]=Stopwatch.GetElapsedTime(tick).TotalMilliseconds;
            await Idle();
            Require(Heading.Text==model.Sections[page].Name,"selection");
            timings[i]=Stopwatch.GetElapsedTime(tick).TotalMilliseconds;
        }
        for(int i=1;i<6;i++){
            Nav.SelectedIndex=i;
            await model.SelectAsync(i);
            Require(model.Data?.Rows?.Length==counts[i],"rows "+i);
        }
        Require(model.Client.Count==8,"request coalescing");
        int requests=model.Client.Count;
        await VerifyFeatureReport();
        await VerifyWelcome();
        Nav.SelectedIndex=1;
        Root.UpdateLayout();
        await Idle();
        await Task.Delay(200);
        await Capture("history");
        Require(HasText(Details,"That sounds like the start of a great photo series."),"stale chat");
        Require(Paging.Visibility==Visibility.Collapsed&&historyScroll!=null&&timeline?.Count==30,"continuous transcript");
        var firstId=timeline![0].Id;
        var lastId=timeline[^1].Id;
        var countBefore=model.Client.Count;
        historyScroll!.ChangeView(null,0,null,true);
        for(int i=0;i<100&&(loadingHistory||timeline.Count==30);i++)await Task.Delay(20);
        await Task.Delay(150);await Idle();Details.UpdateLayout();
        Require(timeline.Count==60&&timeline[^1].Id==lastId&&model.Client.Count==countBefore+1,"one older batch "+timeline.Count);
        var anchor=Details.ContainerFromIndex(30) as FrameworkElement;
        Require(anchor!=null&&Math.Abs(anchor.TransformToVisual(Details).TransformPoint(new Windows.Foundation.Point()).Y)<45,"scroll anchor "+historyScroll.VerticalOffset);
        await Capture("scrolled");
        historyScroll.ChangeView(null,0,null,true);
        for(int i=0;i<100&&(loadingHistory||timeline.Count==60);i++)await Task.Delay(20);
        Require(timeline.Count==63&&!earlier&&timeline.Select(r=>r.Id).Distinct().Count()==63,"oldest message");
        Require(timeline.Where(r=>r.Day!="").Select(r=>r.Day).Distinct().Count()==timeline.Count(r=>r.Day!=""),"day group across batches");
        await LocateAsync(firstId);
        await Idle();await Task.Delay(150);
        Require(later&&timeline!.Any(m=>m.Anchor),"context with newer messages");
        historyScroll.ChangeView(null,historyScroll.ScrollableHeight,null,true);
        for(int i=0;i<100&&(loadingHistory||later);i++)await Task.Delay(20);
        Require(!later&&timeline![^1].Id==lastId,"automatic newer messages");
        priorFilter=null;SetFilter(new());
        Search.Text="camera";
        Channel.SelectedIndex=1;
        await ApplyFiltersAsync();
        Require(model.Data?.Rows is [{Text:"I finally took my camera out today."}],"filter");
        var index=await InvokeAsync("calendar",new{q="camera",platform="WeChat",month=""});
        Require(index["days"]?.AsArray().Count==1,"calendar hit");
        var targetId=model.Data!.Rows![0].Id;
        await LocateAsync(targetId);
        Require(model.Data!.Rows!.Any(m=>m.Id==targetId&&m.Anchor)&&priorFilter!=null,"context focus");
        SetFilter(priorFilter!);priorFilter=null;
        await model.SelectAsync(1);
        Require(model.Data!.Rows!.Single().Id==targetId,"return to results");
        Channel.SelectedIndex=2;
        await ApplyFiltersAsync();
        Require(model.Data?.Rows?.Length==0,"wrong platform");
        Search.Text="";Channel.SelectedIndex=0;
        await ApplyFiltersAsync();
        Nav.SelectedIndex=3;
        await model.SelectAsync(3);
        Nickname.Text="Nova";dirty=true;
        Nav.SelectedIndex=2;Nav.SelectedIndex=3;
        Require(Nickname.Text=="Nova","profile draft");
        await SaveProfileAsync();
        await model.SelectAsync(3,true);
        Require(model.Data?.Rows?[0].Text=="Nova"&&!dirty,"profile save and reload");
        await Capture("profile");
        Nav.SelectedIndex=2;
        await model.SelectAsync(2);
        await model.ManageAsync("note",new{id=0,text="I like sailing."});
        var note=model.Data!.Rows!.Single(d=>d.Text=="I like sailing.");
        await model.ManageAsync("note",new{id=note.Id,old=note.Text,text="I like sailing on weekends."});
        Require(model.Data!.Rows!.Any(n=>n.Text=="I like sailing on weekends."),"changed note");
        await Capture("memory");
        var preview=await model.ManageAsync("preview",new{target="note",id=note.Id,linked=true});
        Require(preview.Notes==1&&preview.Archive==0,"note preview");
        await model.ManageAsync("remove",new{revision=preview.Revision});
        Require(model.Data!.Rows!.Length==2,"delete note only");
        Nav.SelectedIndex=4;
        await model.SelectAsync(4);
        Require(switches.Count==6&&switches["learning"].IsOn,"settings switches");
        switches["learning"].IsOn=false;
        for(int i=0;i<100&&changingSwitch;i++)await Task.Delay(20);
        Require(!model.Data!.Rows![1].On,"pause learning");
        switches["memory"].IsOn=false;
        await Task.Delay(180);
        Require(privateDialog!=null,"memory pause missing confirmation");
        privateDialog!.Hide();
        for(int i=0;i<100&&changingSwitch;i++)await Task.Delay(20);
        Require(switches["memory"].IsOn&&model.Data!.Rows![0].On,"cancelled pause must roll back");
        await model.ManageAsync("setting",new{key="learning",value=true});
        Require(model.Data!.Rows![1].On,"resume learning");
        await Task.Delay(350);await Capture("settings");
        ThemeClick(NightTheme,new RoutedEventArgs());await Task.Delay(350);await Capture("settings-dark");
        ThemeClick(DayTheme,new RoutedEventArgs());
        Require(Tools.Children.Count==5,"settings actions");
        foreach(Func<Task> open in new Func<Task>[]{ChannelOptions,CompanionOptions,()=>Book(false),()=>Book(true),PrivacyOptions}){
            var click=open();
            for(int i=0;i<100&&privateDialog==null&&!click.IsCompleted;i++)await Task.Delay(20);
            if(click.IsFaulted)await click;
            Require(privateDialog!=null,"missing native dialog");
            await Task.Delay(160);
            privateDialog!.Hide();await click;
        }
        Nav.SelectedIndex=5;
        await model.SelectAsync(5);
        Require(Tools.Children.Count==4,"backup actions");
        await VerifyBackup();
        await Idle();await Capture("backup");
        Nav.SelectedIndex=0;
        Period.SelectedIndex=2;
        await model.SelectAsync(0);
        MetricClick(Metric,new RoutedEventArgs());
        Require(model.Data?.Trend?.Length==30&&ChartHint.Text.Contains("未知")&&ChartHint.Text.Contains("部分"),"unknown usage");
        ThemeClick(NightTheme,new RoutedEventArgs());
        await Task.Delay(350);
        await Capture("trend");
        VerifyTheme(true);
        ThemeClick(DayTheme,new RoutedEventArgs());
        await Task.Delay(300);
        VerifyTheme(false);
        ThemeClick(AutoTheme,new RoutedEventArgs());
        Nav.SelectedIndex=1;
        await model.SelectAsync(1);
        model.SetStressRows(Enumerable.Range(0,100000).Select(n=>new Detail("Alex",n.ToString())).ToArray());
        Root.UpdateLayout();
        await Idle();
        var jumps=new double[20];
        for(int i=0;i<jumps.Length;i++){
            int target=(i+1)*5000-1;
            var start=Stopwatch.GetTimestamp();
            Details.ScrollIntoView(Details.Items[target]);
            Root.UpdateLayout();
            await Idle();
            for(int attempt=0;attempt<20&&Details.ContainerFromIndex(target)==null;attempt++)await Task.Delay(10);
            Require(Details.ContainerFromIndex(target)!=null,"scroll "+target);
            jumps[i]=Stopwatch.GetElapsedTime(start).TotalMilliseconds;
        }
        var containers=Details.ItemsPanelRoot.Children.Count;
        Require(containers>0&&containers<250,"recycling");
        Nav.SelectedIndex=0;
        await model.SelectAsync(0);
        var tick2=Stopwatch.GetTimestamp();
        using(var child=Process.GetProcessById(model.Client.Pid))child.Kill();
        while(model.Connected && Stopwatch.GetElapsedTime(tick2).TotalSeconds<2)await Task.Delay(10);
        var disconnected=Stopwatch.GetElapsedTime(tick2).TotalMilliseconds;
        Require(!model.Connected && model.Data==null&&views.Values.All(v=>v.ItemsSource==null)&&chartData==null,"stale dashboard after exit");
        await model.ConnectAsync();
        Require(model.Data?.Calls>24&&Nickname.Text=="","reconnect");
        ui.Refresh();
        Require(!ui.Modules.Cast<ProcessModule>().Any(m=>m.ModuleName.Contains("WebView",StringComparison.OrdinalIgnoreCase)),"browser");
        Array.Sort(timings);
        Array.Sort(layouts);
        Array.Sort(jumps);
        var result=new{edition=HostClient.Edition,first,loaded,startupMs,privateMiB,switches=timings.Length,selectionToIdleP95=timings[113],
            slowest=timings[^1],layoutP95=layouts[113],jumpP95=jumps[18],requests,items=100000,containers,disconnected,reconnected=true};
        File.WriteAllText(Path.Combine(output,"result.json"),JsonSerializer.Serialize(result));
    }
}

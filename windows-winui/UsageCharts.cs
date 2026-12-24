using System;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Automation;
using Microsoft.UI.Xaml.Shapes;
using Windows.UI;

namespace Alex.Native;

public sealed partial class Shell
{
    private bool showTokens;
    private Snapshot? chartData;
    private void ClearCharts(){
        chartData=null;Graph.Children.Clear();Breakdown.Children.Clear();
        StartDate.Text=EndDate.Text=ChartHint.Text="";
    }
    private void MetricClick(object sender,RoutedEventArgs args)
    {
        showTokens=!showTokens;
        if(chartData!=null)DrawTrend();
    }
    private void PlotSizeChanged(object sender,SizeChangedEventArgs e){
        if(chartData!=null&&Dashboard.Visibility==Visibility.Visible)DrawTrend();
    }
    private void ShowUsage(Snapshot data,bool force=false)
    {
        if(!force&&chartData==data)return;
        chartData=data;
        DrawTrend();
        Breakdown.Children.Clear();
        var services=data.Services??[];
        var dark=Root.ActualTheme==ElementTheme.Dark;
        var accent=Accent(dark);
        var colors=new[]{accent,Mix(accent,Rgb(61,126,210),.45),Mix(accent,Rgb(218,142,55),.48),Mix(accent,Rgb(143,94,193),.46)};
        if(services.Length>4)services=[..services.Take(3),new UsageService("其他",services.Skip(3).Sum(s=>s.Calls))];
        if(services.Length==0)Breakdown.Children.Add(new TextBlock{Text="暂无调用记录",Foreground=Status.Foreground});
        int n=0;
        foreach(var s in services){
            double fraction=Math.Clamp(s.Calls/(double)Math.Max(1,data.Calls),0,1);
            var panel=new StackPanel{Spacing=5};
            var line=new Grid();
            line.Children.Add(new TextBlock{Text=s.Title,FontSize=13});
            line.Children.Add(new TextBlock{Text=$"{s.Calls:N0}  ·  {fraction:P0}",FontSize=13,
                Foreground=Status.Foreground,HorizontalAlignment=HorizontalAlignment.Right});
            panel.Children.Add(line);
            var fill=new SolidColorBrush(colors[n++]);
            var track=new Grid{Height=6,CornerRadius=new CornerRadius(3)};
            track.Children.Add(new Border{Background=Status.Foreground,Opacity=.12});
            var inner=new Grid();
            inner.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(fraction,GridUnitType.Star)});
            inner.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1-fraction,GridUnitType.Star)});
            inner.Children.Add(new Border{Background=fill,CornerRadius=new CornerRadius(3)});
            track.Children.Add(inner);
            panel.Children.Add(track);
            Breakdown.Children.Add(panel);
        }
    }

    private void DrawTrend()
    {
        Graph.Children.Clear();
        if(chartData?.Trend is not {Length:>0} days)return;
        var unit=showTokens?"Token":"次";
        TrendTitle.Text=showTokens?"每日 Token":"每日调用";
        Metric.Content=showTokens?"切换到调用":"切换到 Token";
        long? Value(UsageDay day)=>showTokens?day.Tokens:day.Calls;
        var max=Math.Max(1,days.Max(d=>Value(d)??0));
        var width=Math.Max(0,Plot.ActualWidth);
        var height=Plot.ActualHeight;
        StartDate.Text=days[0].Day;
        EndDate.Text=days.Length>1?days[^1].Day:"";
        var unknown=days.Count(d=>Value(d)==null);
        var partial=chartData.Partial||showTokens&&days.Any(d=>d.Partial);
        var peak=days.MaxBy(d=>Value(d)??-1)!;
        ChartHint.Text=(unknown==days.Length?"暂无可用统计":$"峰值  {peak.Day}  ·  {Value(peak):N0} {unit}")+
            (unknown>0?$"   /   {unknown} 天未知":"")+(partial?"   /   部分统计":"");
        if(width<20||height<25)return;
        var step=width/days.Length;
        var w=Math.Min(35,step*.65);
        for(int k=0;k<3;k++){
            var rule=new Border{Height=1,Width=width,Background=Status.Foreground,Opacity=.13};
            Canvas.SetTop(rule,20+(height-21)*k/2);Graph.Children.Add(rule);
        }
        for(int i=0;i<days.Length;i++){
            var day=days[i];
            var value=Value(day);
            var h=value==null?0:(height-23)*value.Value/max;
            var slot=new Grid{Height=height,Width=step,Background=new SolidColorBrush(Microsoft.UI.Colors.Transparent)};
            var caption=value==null?"未知":$"{value:N0} {unit}"+(showTokens&&day.Partial?"（部分）":"");
            var description=day.Day+"  ·  "+caption;
            ToolTipService.SetToolTip(slot,description);
            AutomationProperties.SetName(slot,description);
            if(value!=null){
                var bar=new Border{Width=w,Height=Math.Max(1,h),VerticalAlignment=VerticalAlignment.Bottom,Background=ModelName.Foreground,
                    CornerRadius=new CornerRadius(4,4,1,1),Opacity=day==peak?1:.58};
                slot.Children.Add(bar);
                slot.PointerEntered+=(_,_)=>bar.Opacity=1;
                slot.PointerExited+=(_,_)=>bar.Opacity=day==peak?1:.58;
            }
            if(days.Length<=7||value==null){
                var label=new TextBlock{Text=value==null?"–":value.Value.ToString("N0"),FontSize=12,
                    Foreground=Status.Foreground,HorizontalAlignment=HorizontalAlignment.Center,VerticalAlignment=VerticalAlignment.Bottom,
                    Margin=new Thickness(0,0,0,h+2)};
                label.Measure(new Windows.Foundation.Size(double.PositiveInfinity,20));
                if(label.DesiredSize.Width<=step)slot.Children.Add(label);
            }
            Canvas.SetLeft(slot,i*step);
            Graph.Children.Add(slot);
        }
    }
}

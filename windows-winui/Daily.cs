using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Automation;
using Microsoft.UI.Xaml.Input;

namespace Alex.Native;

public sealed partial class Shell
{
    private readonly DispatcherTimer searchDelay=new(){Interval=TimeSpan.FromMilliseconds(250)};
    private readonly DispatcherTimer lockTimer=new(){Interval=TimeSpan.FromMinutes(29)};
    private bool updating,dirty,saving;
    private readonly System.Collections.Generic.Dictionary<int,ListView> views=new();
    private string revision="";
    private DispatcherTimer? contentAnimation;
    private int animatedIndex=-1;
    private object? animatedData;
    private TextBox[] Fields=>[Nickname,English,Interests,StyleField,About,Recent];
    private static Visibility ShowIf(bool value)=>value?Visibility.Visible:Visibility.Collapsed;

    private void WireControls()
    {
        BotSwitcher.IsEnabled=Session.IsEnabled=false;
        InitTheme();
        views[1]=Details;
        foreach(var index in new[]{2,5}){
            var list=new ListView{SelectionMode=ListViewSelectionMode.None,Visibility=Visibility.Collapsed,
                ItemTemplate=TemplateSource.ItemTemplate,ItemsPanel=TemplateSource.ItemsPanel,ItemContainerTransitions=new Microsoft.UI.Xaml.Media.Animation.TransitionCollection()};
            AutomationProperties.SetName(list,model.Sections[index].Name);
            Lists.Children.Add(list);
            views[index]=list;
        }
        Period.SelectionChanged+=async (_,_)=>{
            if(!ready||updating||Nav.SelectedIndex!=0)return;
            model.Days=Period.SelectedIndex switch{1=>7,2=>30,_=>1};
            await model.SelectAsync(0);
        };
        Search.TextChanged+=(_,_)=>{
            if(!ready||updating)return;
            searchDelay.Stop();searchDelay.Start();
        };
        searchDelay.Tick+=async (_,_)=>{searchDelay.Stop();await ApplyFiltersAsync();};
        Search.KeyDown+=async (_,e)=>{
            if(e.Key==Windows.System.VirtualKey.Enter){searchDelay.Stop();await ApplyFiltersAsync();}
        };
        Day.DateChanged+=async (_,_)=>await ApplyFiltersAsync();
        Channel.SelectionChanged+=async (_,_)=>await ApplyFiltersAsync();
        model.Cleared+=()=>{
            privateDialog?.Hide();
            lockTimer.Stop();searchDelay.Stop();
            updating=true;
            foreach(var field in Fields)field.Text="";
            foreach(var view in views.Values)view.ItemsSource=null;
            SettingRows.Children.Clear();settingsSnapshot=null;
            ClearTimeline();
            priorFilter=null;
            ClearCharts();
            revision="";Feedback.Text="";dirty=false;
            Period.SelectedIndex=1;Day.Date=null;Search.Text="";Channel.SelectedIndex=0;
            updating=false;
        };
        lockTimer.Tick+=async (_,_)=>{
            lockTimer.Stop();
            if(model.Remote)await model.ResetAsync("本次会话已结束，请重新登录。");
        };
        foreach(var field in Fields)field.TextChanged+=(_,_)=>{
            if(!updating&&field.FocusState!=FocusState.Unfocused){dirty=true;Feedback.Text="有未保存的修改";}
        };
    }

    private void RestoreFilter()
    {
        searchDelay.Stop();updating=true;
        Search.Text=Nav.SelectedIndex==1?model.History.Q:model.Memory.Q;
        updating=false;
    }
    private async Task ApplyFiltersAsync()
    {
        var index=Nav.SelectedIndex;
        if(!ready||updating||index is not (1 or 2)||!model.Connected)return;
        searchDelay.Stop();
        var search=Search.Text.Trim();
        if(index==1)priorFilter=null;
        if(index==1)model.History=new(search,Channel.SelectedIndex switch{1=>"WeChat",2=>"QQ",_=>""},
            Day.Date?.ToString("yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture)??"");
        else model.Memory=new(search);
        await model.SelectAsync(index);
    }
    private async void ResetFilter(object sender,RoutedEventArgs e)
    {
        updating=true;Search.Text="";
        if(Nav.SelectedIndex==1){Channel.SelectedIndex=0;Day.Date=null;}
        updating=false;await ApplyFiltersAsync();
    }
    private async void PageClick(object sender,RoutedEventArgs e)=>await PageAsync(ReferenceEquals(sender,Older));
    private async Task PageAsync(bool older)
    {
        var data=model.Data;
        if(data?.Rows is not {Length:>0} rows||!(older?data.Older:data.Newer))return;
        if(Nav.SelectedIndex==2)model.Memory=model.Memory with {Offset=Math.Max(0,model.Memory.Offset+(older?20:-20))};
        else return;
        await model.SelectAsync(Nav.SelectedIndex);
    }
    private void Jump(object sender,RoutedEventArgs e)=>Nav.SelectedIndex=int.Parse((string)((Button)sender).Tag);

    private void SetFields(Snapshot data)
    {
        if(data.Rows is not {Length:6} rows)return;
        updating=true;
        var fields=Fields;
        for(int i=0;i<fields.Length;i++)fields[i].Text=rows[i].Text;
        revision=data.Revision??"";
        dirty=false;updating=false;
    }
    private void DiscardClick(object sender,RoutedEventArgs e)
    {
        if(model.Data!=null)SetFields(model.Data);
        Feedback.Text="已恢复上次读取的资料";
    }
    private async void SaveClick(object sender,RoutedEventArgs e)=>await SaveProfileAsync();
    private async Task SaveProfileAsync()
    {
        if(saving||Nav.SelectedIndex!=3||model.Data==null)return;
        if(Fields.All(f=>string.IsNullOrWhiteSpace(f.Text))){Feedback.Text="请至少填写一项。";return;}
        saving=true;EditActions.IsHitTestVisible=false;Editor.IsEnabled=Nav.IsEnabled=BotSwitcher.IsEnabled=Refresh.IsEnabled=Session.IsEnabled=false;
        RenderProgress();Feedback.Text="正在保存…";
        try{
            await model.SaveAsync(revision,new{nickname=Nickname.Text,english=English.Text,interests=Interests.Text,
                style=StyleField.Text,about=About.Text,recent=Recent.Text});
            if(model.Data!=null)SetFields(model.Data);
            Feedback.Text="已保存到机器人。";
        }catch(OperationError error) when(error.Message!="locked"){
            Feedback.Text=error.Message switch{
                "conflict"=>"资料已在别处更新。请先复制草稿，再刷新并放弃旧修改。",
                "invalid"=>"资料未通过检查，请移除敏感凭据或无效内容。",
                _=>"未能确认保存，请先刷新核对。"
            };
        }catch{await model.ResetAsync("会话已断开，请重新登录并核对资料。");}
        finally{
            saving=false;RenderProgress();EditActions.IsHitTestVisible=true;Editor.IsEnabled=Nav.IsEnabled=BotSwitcher.IsEnabled=Refresh.IsEnabled=Session.IsEnabled=true;
            if(closePending){closePending=false;Close();}
        }
    }

    private void AnimateContent(int index,object? data){
        if(App.Testing)return;
        if(index==animatedIndex&&ReferenceEquals(data,animatedData))return;
        animatedIndex=index;animatedData=data;
        var surface=(UIElement)(Setup.Visibility==Visibility.Visible?Setup:Daily);
        contentAnimation?.Stop();surface.Opacity=0;
        var started=DateTime.UtcNow;
        contentAnimation=new DispatcherTimer{Interval=TimeSpan.FromMilliseconds(16)};
        contentAnimation.Tick+=(_,_)=>{
            var t=Math.Clamp((DateTime.UtcNow-started).TotalMilliseconds/140d,0,1);
            surface.Opacity=1-Math.Pow(1-t,3);
            if(t>=1){contentAnimation!.Stop();contentAnimation=null;surface.Opacity=1;}
        };
        contentAnimation.Start();
    }

    private void RenderWorkspace()
    {
        var i=Nav.SelectedIndex;
        var data=model.Data;
        AnimateContent(i,data);
        foreach(ListViewItem item in Nav.Items)
            ((StackPanel)item.Content).Children[0].Opacity=item.IsSelected?1:0;
        Heading.Text=model.Title;
        ActionText.Text=model.ActionLabel;
        Robot.Text=model.Label??"Alex";
        ToolTipService.SetToolTip(BotSwitcher,"切换机器人 · "+Robot.Text);
        AutomationProperties.SetName(BotSwitcher,"切换机器人 · "+Robot.Text);
        Mode.Text=model.Managed?LocationName:model.Remote?(model.Connected?"云端 · 临时登录":"云端 · 未登录"):App.Testing?"本机 · 自检":"未登录";
        HostIcon.Glyph=model.Remote?"\uE753":"\uE7F4";
        SessionText.Text=model.Managed&&!temporaryTicket?"退出并撤销设备":model.Remote&&model.Connected?"退出登录":"会话说明";
        ToolTipService.SetToolTip(Session,SessionText.Text);
        AutomationProperties.SetName(Session,SessionText.Text);
        var description=i switch{
            0=>"北京时间  "+data?.Updated+" 更新",
            1=>"按北京时间筛选，微信和 QQ 按时间合并",
            2=>"搜索长期记忆，手填资料单独保留",
            3=>"切换页面会保留草稿，保存后生效",
            4=>"设置作用于当前机器人，微信和 QQ 共享记忆",
            _=>"当前空间概况 · 恢复到新的空白空间，原数据保留"
        };
        Status.Text=data==null?model.Status:(model.Managed?LocationName:model.Remote?"云端":"模拟数据")+"   /   "+description;
        Period.Visibility=ShowIf(i==0&&model.Connected);
        AddNote.Visibility=ShowIf(i==2&&data!=null);
        ReturnResults.Visibility=ShowIf(i==1&&priorFilter!=null);
        MoreOptions.Visibility=ShowIf(data!=null&&(i==1&&priorFilter==null||i==3));
        MoreOptions.Content=i==1?"导出与管理":"清空资料";
        RenderTools(i,data);
        RenderSettings(i==4?data:null);
        Dashboard.Visibility=Shortcuts.Visibility=ShowIf(data!=null&&i==0);
        Editor.Visibility=EditActions.Visibility=ShowIf(data!=null&&i==3);
        var filter=i==1||i==2;
        Filters.Visibility=ShowIf(filter&&model.Connected);
        Channel.Visibility=Day.Visibility=CalendarIndex.Visibility=ShowIf(i==1);
        Search.PlaceholderText=i==1?"搜索聊天记录":"搜索记忆";
        foreach(var pair in views)pair.Value.Visibility=ShowIf(data!=null&&pair.Key==i);
        var rows=i==3?null:data?.Rows;
        if(i==1)RenderTimeline(data);
        else if(views.TryGetValue(i,out var view)&&!ReferenceEquals(view.ItemsSource,rows))
            view.ItemsSource=rows;
        RenderProgress();
        Empty.Visibility=ShowIf(rows is {Length:0});
        Empty.Text=filter&&Search.Text.Length>0?"没有匹配项，请更换关键词。":"暂无记录";
        Paging.Visibility=ShowIf(i==2&&data!=null&&(data.Older||data.Newer));
        PageCount.Text=rows==null?"":"本页 "+rows.Length+" 条";
        Older.IsEnabled=data?.Older==true;Newer.IsEnabled=data?.Newer==true;
        if(data==null){
            if(model.Connected&&i!=0)return;
            ModelName.Text=Calls.Text=Tokens.Text=Cost.Text=Identity.Text=Errors.Text="";
            Signals.Children.Clear();Facts.Children.Clear();ClearCharts();
            return;
        }
        if(i==3&&!dirty)SetFields(data);
        if(i!=0||ReferenceEquals(chartData,data))return;
        var known=!string.IsNullOrWhiteSpace(data.Model);
        ModelName.Text=known?data.Model!:"型号未上报";
        ToolTipService.SetToolTip(ModelName,known?data.Model:"当前服务未返回聊天模型名称，点击查看原因。");
        ModelHelp.Visibility=ShowIf(!known);
        Identity.Text=model.Label+"   ·   "+data.Platform;
        Calls.Text=data.Calls.ToString("N0");
        Tokens.Text=data.Tokens?.ToString("N0")??"未知";
        Errors.Text=data.Failed.ToString("N0");Cost.Text=data.Cost??"未知";
        Signals.Children.Clear();Facts.Children.Clear();
        void Line(StackPanel parent,string label,string? value){
            if(value==null)return;
            var grid=new Grid();
            grid.Children.Add(new TextBlock{Text=label,FontSize=14});
            grid.Children.Add(new TextBlock{Text=value,Style=(Style)Root.Resources["StatusValue"]});
            parent.Children.Add(grid);
        }
        Line(Signals,"定时触发",data.Pulse);
        Line(Signals,"微信轮询",data.Wx);
        Line(Signals,"QQ 连接",data.Qq);
        Line(Facts,"学习模式",data.Learning);
        Line(Facts,"聊天存档",data.Archive.ToString("N0")+" 条");
        Line(Facts,"长期记忆",data.Notes.ToString("N0")+" 条");
        ShowUsage(data);
    }
}

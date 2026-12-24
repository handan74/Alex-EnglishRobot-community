using System;
using System.Collections.Generic;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Automation;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Alex.Native;

public sealed partial class Shell
{
    private Snapshot? settingsSnapshot;
    private readonly Dictionary<string,ToggleSwitch> switches=new();
    private bool changingSwitch;
    private void RenderSettings(Snapshot? snapshot){
        SettingScroll.Visibility=ShowIf(snapshot!=null);
        if(snapshot==null){if(!model.Connected)switches.Clear();return;}
        if(ReferenceEquals(settingsSnapshot,snapshot))return;
        settingsSnapshot=snapshot;
        SettingRows.Children.Clear();switches.Clear();
        foreach(var item in snapshot.Rows??[]){
            var line=new Grid{ColumnSpacing=16,Padding=new Thickness(16,12,14,12),
                CornerRadius=new CornerRadius(10),MinHeight=66};
            line.Style=(Style)Root.Resources["SettingCard"];
            line.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
            line.ColumnDefinitions.Add(new ColumnDefinition{Width=GridLength.Auto});
            var title=Info(item.Title);title.FontWeight=Microsoft.UI.Text.FontWeights.SemiBold;title.FontSize=15;
            var hint=Info(item.Meta);hint.Style=(Style)Root.Resources["Hint"];hint.FontSize=13;
            var left=Form(title,hint);left.Spacing=3;left.VerticalAlignment=VerticalAlignment.Center;
            var toggle=new ToggleSwitch{OnContent=null,OffContent=null,IsOn=item.On,MinWidth=0,Width=48,
                HorizontalAlignment=HorizontalAlignment.Right,VerticalAlignment=VerticalAlignment.Center,
                IsEnabled=item.Action!=""||item.Key=="memory",Tag=item};
            AutomationProperties.SetName(toggle,item.Title);
            AutomationProperties.SetHelpText(toggle,item.Meta);
            toggle.Toggled+=ChangeSwitch;
            Grid.SetColumn(toggle,1);
            line.Children.Add(left);line.Children.Add(toggle);
            switches.Add(item.Key,toggle);SettingRows.Children.Add(line);
        }
    }
    private async void ChangeSwitch(object sender,RoutedEventArgs args){
        if(sender is not ToggleSwitch toggle||toggle.Tag is not Detail row||toggle.IsOn==row.On)return;
        if(changingSwitch){toggle.IsOn=row.On;return;}
        var desired=toggle.IsOn;
        var source=settingsSnapshot;
        changingSwitch=true;
        try{
            if(!ready||!model.Connected||source!=model.Data||Nav.SelectedIndex!=4||!toggle.IsEnabled)return;
            SettingRows.IsHitTestVisible=false;
            await ManageAsync(async()=>{
                if(row.Key=="memory"&&!desired){
                    if(!await Confirm("暂停长期记忆？","将清空近期上下文并暂停自动学习。已有长期笔记、存档和手填资料保留。","继续验证"))return;
                    await VerifiedAsync("pauseMemory");
                    await RefreshData("长期记忆已暂停。");
                }else if(row.Action=="开启并导入"){
                    if(!await Confirm("开启聊天存档？",row.Meta,"开启并导入"))return;
                    await model.ManageAsync("enableArchive",new{importRecent=true});
                }else{
                    if(desired&&row.Key is "recall" or "images" or "audio" or "learning" or "enabled"){
                        var note=row.Key=="enabled"?"继续保存新聊天，暂停期间的消息不会补存。":row.Meta;
                        if(!await Confirm("开启"+row.Title+"？",note,"开启"))return;
                    }
                    await model.ManageAsync("setting",new{key=row.Key,value=desired});
                }
            });
        }finally{
            if(ReferenceEquals(source,settingsSnapshot))toggle.IsOn=row.On;
            SettingRows.IsHitTestVisible=true;changingSwitch=false;
        }
    }
}

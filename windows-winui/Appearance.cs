using System;
using System.IO;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;
using Microsoft.UI.Xaml.Automation;
using Microsoft.UI.Xaml.Media;
using Windows.UI;

namespace Alex.Native;

public sealed partial class Shell
{
    private static string ThemeFile=>Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Alex"+HostClient.Edition,"WinUI","appearance.txt");
    private static string SidebarFile=>Path.Combine(Path.GetDirectoryName(ThemeFile)!,"sidebar.txt");
    private sealed record ThemePalette(string Key,string Name,Color Color);
    private static Color Rgb(byte r,byte g,byte b)=>Color.FromArgb(255,r,g,b);
    private static readonly ThemePalette[] Palettes=[
        new("pine","松林绿",Rgb(28,128,103)),
        new("ocean","海湾蓝",Rgb(47,112,190)),
        new("violet","紫罗兰",Rgb(119,88,190)),
        new("amber","琥珀金",Rgb(184,118,24)),
        new("rose","玫瑰红",Rgb(190,70,102)),
        new("slate","石墨灰",Rgb(88,103,116))
    ];
    private bool collapsed;
    private DispatcherTimer? sidebarAnimation;
    private double sidebarWidth;
    private string accentKey="pine";
    private static string Hex(Color c)=>$"#{c.R:X2}{c.G:X2}{c.B:X2}";
    private static bool TryHex(string text,out Color color){
        color=default;
        var value=text.Trim().TrimStart('#');
        if(value.Length!=6)return false;
        try{color=Rgb(Convert.ToByte(value[..2],16),Convert.ToByte(value.Substring(2,2),16),Convert.ToByte(value.Substring(4,2),16));return true;}
        catch(FormatException){return false;}
    }
    private ThemePalette? SelectedPalette=>Palettes.FirstOrDefault(p=>p.Key==accentKey);
    private Color BaseAccent(){
        if(accentKey.StartsWith("custom:",StringComparison.OrdinalIgnoreCase)&&TryHex(accentKey[7..],out var custom))return custom;
        return SelectedPalette?.Color??Palettes[0].Color;
    }
    private string AccentName()=>SelectedPalette?.Name??(accentKey.StartsWith("custom:",StringComparison.OrdinalIgnoreCase)?"自定义":"松林绿");
    private static Color Mix(Color a,Color b,double amount){
        amount=Math.Clamp(amount,0,1);
        return Rgb((byte)Math.Round(a.R+(b.R-a.R)*amount),(byte)Math.Round(a.G+(b.G-a.G)*amount),(byte)Math.Round(a.B+(b.B-a.B)*amount));
    }
    private static double Luma(Color c){
        static double Linear(double v)=>v<=.04045?v/12.92:Math.Pow((v+.055)/1.055,2.4);
        return .2126*Linear(c.R/255d)+.7152*Linear(c.G/255d)+.0722*Linear(c.B/255d);
    }
    private static double Contrast(Color a,Color b){
        double x=Luma(a)+.05,y=Luma(b)+.05;
        return Math.Max(x,y)/Math.Min(x,y);
    }
    private static Color TintFor(Color accent,bool dark)=>dark?Mix(Rgb(32,38,36),accent,.16):Mix(Rgb(252,253,252),accent,.10);
    private Color Accent(bool dark){
        var original=BaseAccent();
        var end=dark?Microsoft.UI.Colors.White:Microsoft.UI.Colors.Black;
        for(int i=0;i<40;i++){
            var candidate=Mix(original,end,i/40d);
            if(Contrast(candidate,TintFor(candidate,dark))>=4.6)return candidate;
        }
        return end;
    }
    private ResourceDictionary? ThemeDictionary(string key)=>Root.Resources.ThemeDictionaries[key] as ResourceDictionary;
    private void SetBrush(string key,Color light,Color dark){
        var lightDict=ThemeDictionary("Light");var darkDict=ThemeDictionary("Default");
        // Update existing brushes so controls already on screen repaint immediately.
        if(lightDict?[key] is SolidColorBrush day)day.Color=light;
        if(darkDict?[key] is SolidColorBrush night)night.Color=dark;
    }
    private void ApplyAccent(){
        var light=Accent(false);var dark=Accent(true);
        SetBrush("Pine",light,dark);
        SetBrush("ToggleSwitchFillOn",light,dark);
        SetBrush("ToggleSwitchStrokeOn",light,dark);
        SetBrush("ToggleSwitchKnobFillOn",Microsoft.UI.Colors.White,Rgb(18,35,45));
        SetBrush("ToggleSwitchFillOnPointerOver",Mix(light,Microsoft.UI.Colors.White,.18),Mix(dark,Microsoft.UI.Colors.White,.18));
        SetBrush("ToggleSwitchStrokeOnPointerOver",Mix(light,Microsoft.UI.Colors.White,.18),Mix(dark,Microsoft.UI.Colors.White,.18));
        SetBrush("ToggleSwitchKnobFillOnPointerOver",Microsoft.UI.Colors.White,Rgb(18,35,45));
        SetBrush("Tint",TintFor(light,false),TintFor(dark,true));
        SetBrush("AlexBubble",Mix(Rgb(240,242,239),light,.07),Mix(Rgb(52,61,57),dark,.12));
        SetBrush("MyBubble",Mix(Rgb(250,250,250),light,.16),Mix(Rgb(32,34,38),dark,.26));
        if(ThemeSwatch!=null)ThemeSwatch.Background=new SolidColorBrush(Root.ActualTheme==ElementTheme.Dark?dark:light);
        if(ThemeLabel!=null){ThemeLabel.Text=AccentName();ToolTipService.SetToolTip(ThemePicker,$"主题色 · {AccentName()}");}
    }
    private void SaveAppearance(){
        if(App.Testing)return;
        try{
            Directory.CreateDirectory(Path.GetDirectoryName(ThemeFile)!);
            File.WriteAllText(ThemeFile,$"{Root.RequestedTheme}|{accentKey}");
        }catch(IOException){Status.Text="主题已切换，本机未能保存。";}
        catch(UnauthorizedAccessException){Status.Text="主题已切换，本机未能保存。";}
    }
    private void ApplySidebar(bool compact){
        collapsed=compact;
        var target=compact?56d:174d;
        if(App.Testing){Daily.ColumnDefinitions[0].Width=new GridLength(target);}
        else{
            sidebarAnimation?.Stop();
            sidebarWidth=Daily.ColumnDefinitions[0].Width.Value;
            var from=sidebarWidth;
            var started=DateTime.UtcNow;
            sidebarAnimation=new DispatcherTimer{Interval=TimeSpan.FromMilliseconds(16)};
            sidebarAnimation.Tick+=(_,_)=>{
                var t=Math.Clamp((DateTime.UtcNow-started).TotalMilliseconds/220d,0,1);
                var eased=1-Math.Pow(1-t,3);
                sidebarWidth=from+(target-from)*eased;
                Daily.ColumnDefinitions[0].Width=new GridLength(sidebarWidth);
                if(t>=1){sidebarAnimation!.Stop();sidebarAnimation=null;Daily.ColumnDefinitions[0].Width=new GridLength(target);}
            };
            sidebarAnimation.Start();
        }
        SidebarIdentity.Visibility=SessionText.Visibility=ShowIf(!compact);
        CompactBot.Visibility=ShowIf(compact);
        Grid.SetRow(BotSwitcher,compact?1:0);
        Grid.SetColumnSpan(BotSwitcher,compact?2:1);
        Grid.SetColumnSpan(SidebarButton,compact?2:1);
        Grid.SetColumn(SidebarButton,compact?0:1);
        SidebarButton.HorizontalAlignment=HorizontalAlignment.Center;
        PaneStripe.Width=compact?1.5:4;
        var name=compact?"展开侧栏":"收起侧栏";
        ToolTipService.SetToolTip(SidebarButton,name);
        AutomationProperties.SetName(SidebarButton,name);
        Session.HorizontalContentAlignment=compact?HorizontalAlignment.Center:HorizontalAlignment.Left;
        var sidebarTextOpacity=compact?0d:1d;
        SidebarIdentity.Opacity=sidebarTextOpacity;SessionText.Opacity=sidebarTextOpacity;
        foreach(ListViewItem item in Nav.Items){
            var row=(StackPanel)item.Content;
            row.Spacing=compact?10:12;
            row.Children[2].Visibility=ShowIf(!compact);
            ToolTipService.SetToolTip(item,compact?((TextBlock)row.Children[2]).Text:null);
        }
    }
    private void ToggleSidebar(object sender,RoutedEventArgs args){
        ApplySidebar(!collapsed);
        if(App.Testing)return;
        try{
            Directory.CreateDirectory(Path.GetDirectoryName(SidebarFile)!);
            File.WriteAllText(SidebarFile,collapsed?"icons":"full");
        }catch(Exception e) when(e is IOException or UnauthorizedAccessException){Status.Text="侧栏已切换，偏好未能保存到本机。";}
    }
    private void InitTheme(){
        ApplySidebar(false);
        if(!App.Testing){
            try{
                if(File.Exists(SidebarFile)&&new FileInfo(SidebarFile).Length<=16)ApplySidebar(File.ReadAllText(SidebarFile)=="icons");
                if(File.Exists(ThemeFile)&&new FileInfo(ThemeFile).Length<=96){
                    var saved=File.ReadAllText(ThemeFile).Trim();var parts=saved.Split('|',2);
                    if(Enum.TryParse<ElementTheme>(parts[0],out var value)&&Enum.IsDefined(value))Root.RequestedTheme=value;
                    if(parts.Length==2&&!string.IsNullOrWhiteSpace(parts[1]))accentKey=parts[1].Trim().ToLowerInvariant();
                    if(!accentKey.StartsWith("custom:",StringComparison.OrdinalIgnoreCase)&&SelectedPalette==null)accentKey="pine";
                }
            }catch(IOException){}catch(UnauthorizedAccessException){}
        }
        Root.ActualThemeChanged+=(_,_)=>DispatcherQueue.TryEnqueue(ApplyTheme);
        Root.Loaded+=(_,_)=>ApplyTheme();
    }
    private void ThemeClick(object sender,RoutedEventArgs e){
        Root.RequestedTheme=ReferenceEquals(sender,AutoTheme)?ElementTheme.Default:ReferenceEquals(sender,DayTheme)?ElementTheme.Light:ElementTheme.Dark;
        ApplyTheme();SaveAppearance();
    }
    private void ThemePickerClick(object sender,RoutedEventArgs e){
        var flyout=new Flyout{Placement=FlyoutPlacementMode.BottomEdgeAlignedRight,ShowMode=FlyoutShowMode.Standard};
        var panel=new StackPanel{Spacing=10,Width=310,Padding=new Thickness(4)};
        panel.Children.Add(Subhead("主题"));
        panel.Children.Add(Info("选择界面明暗模式和强调色。主题只保存在当前 Windows 用户和当前版本中。"));
        var modes=new Grid{ColumnSpacing=6};
        modes.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
        modes.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
        modes.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
        var modeButtons=new[]{("跟随系统",ElementTheme.Default),("浅色",ElementTheme.Light),("深色",ElementTheme.Dark)};
        for(var i=0;i<modeButtons.Length;i++){
            var index=i;var button=new Button{Content=modeButtons[i].Item1,Padding=new Thickness(6,5,6,5),CornerRadius=new CornerRadius(8),HorizontalAlignment=HorizontalAlignment.Stretch};
            Grid.SetColumn(button,i);modes.Children.Add(button);
            button.Click+=(_,_)=>{Root.RequestedTheme=modeButtons[index].Item2;ApplyTheme();SaveAppearance();};
        }
        panel.Children.Add(modes);panel.Children.Add(Subhead("强调色"));
        var colors=new Grid{ColumnSpacing=7,RowSpacing=7};
        for(var i=0;i<Palettes.Length;i++){
            var palette=Palettes[i];var button=new Button{Tag=palette.Key,Padding=new Thickness(5),CornerRadius=new CornerRadius(8)};
            ToolTipService.SetToolTip(button,palette.Name);
            var swatch=new StackPanel{Spacing=4,HorizontalAlignment=HorizontalAlignment.Center};
            swatch.Children.Add(new Border{Width=24,Height=24,CornerRadius=new CornerRadius(12),Background=new SolidColorBrush(palette.Color)});
            swatch.Children.Add(new TextBlock{Text=palette.Name,FontSize=11,HorizontalAlignment=HorizontalAlignment.Center});button.Content=swatch;
            Grid.SetRow(button,i/3);Grid.SetColumn(button,i%3);colors.Children.Add(button);
            button.Click+=(_,_)=>{accentKey=palette.Key;ApplyTheme();SaveAppearance();};
        }
        for(var i=0;i<3;i++)colors.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
        for(var i=0;i<2;i++)colors.RowDefinitions.Add(new RowDefinition{Height=GridLength.Auto});
        panel.Children.Add(colors);
        var picker=new ColorPicker{Color=BaseAccent(),IsAlphaEnabled=false,IsMoreButtonVisible=false,HorizontalAlignment=HorizontalAlignment.Stretch};
        picker.ColorChanged+=(_,args)=>{accentKey="custom:"+Hex(args.NewColor).ToLowerInvariant();ApplyTheme();SaveAppearance();};
        panel.Children.Add(Subhead("自定义强调色"));
        panel.Children.Add(picker);
        flyout.Content=new ScrollViewer{Content=panel,MaxHeight=Math.Max(180,Root.ActualHeight-118),VerticalScrollBarVisibility=ScrollBarVisibility.Auto};flyout.XamlRoot=Root.XamlRoot;flyout.ShowAt(ThemeGroup);
    }
    private void ApplyTheme(){
        ApplyAccent();
        var dark=Root.ActualTheme==ElementTheme.Dark;
        var bar=AppWindow.TitleBar;
        bar.ButtonForegroundColor=dark?Microsoft.UI.Colors.White:Microsoft.UI.Colors.Black;
        bar.ButtonBackgroundColor=Microsoft.UI.Colors.Transparent;
        bar.ButtonInactiveBackgroundColor=Microsoft.UI.Colors.Transparent;
        var buttons=new[]{AutoTheme,DayTheme,NightTheme};
        var bg=Accent(dark);var fg=dark?Microsoft.UI.Colors.Black:Microsoft.UI.Colors.White;
        var selected=(int)Root.RequestedTheme;
        for(int i=0;i<buttons.Length;i++){
            var button=buttons[i];var high=new Windows.UI.ViewManagement.AccessibilitySettings().HighContrast;
            button.Background=new SolidColorBrush(i==selected?bg:Microsoft.UI.Colors.Transparent);
            button.Foreground=i==selected?new SolidColorBrush(fg):Status.Foreground;
            if(high){button.Background=i==selected?ModelName.Foreground:new SolidColorBrush(Microsoft.UI.Colors.Transparent);button.Foreground=i==selected?Root.Background:Status.Foreground;}
            AutomationProperties.SetItemStatus(button,i==selected?"当前选择":"");
        }
        if(ThemeSwatch!=null)ThemeSwatch.Background=new SolidColorBrush(bg);
        foreach(ListViewItem item in Nav.Items)((Border)((StackPanel)item.Content).Children[0]).Background=ModelName.Foreground;
        if(chartData!=null)ShowUsage(chartData,true);
    }
}

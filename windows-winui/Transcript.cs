using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Documents;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.ApplicationModel.DataTransfer;
using Windows.Storage.Streams;
using Windows.Media.Core;
using Windows.Media.Playback;

namespace Alex.Native;

public sealed partial class Shell
{
    private Filter? priorFilter;
    private long returnId;
    private void BindBubble(ListViewBase sender,ContainerContentChangingEventArgs args)
    {
        if(args.InRecycleQueue)return;
        args.ItemContainer.HorizontalContentAlignment=HorizontalAlignment.Stretch;
    }
    private void BubbleSizeChanged(object sender,SizeChangedEventArgs args)
    {
        if(sender is Grid bubble&&Details.ActualWidth>0)
            bubble.MaxWidth=Math.Clamp(Details.ActualWidth*.79,220,800);
    }
    private static void Mark(TextBlock block,Detail? row)
    {
        block.TextHighlighters.Clear();
        if(row==null||string.IsNullOrEmpty(row.Highlight))return;
        var mark=new TextHighlighter{Background=new SolidColorBrush(Microsoft.UI.Colors.Gold),Foreground=new SolidColorBrush(Microsoft.UI.Colors.Black)};
        for(int at=0;(at=row.Text.IndexOf(row.Highlight,at,StringComparison.OrdinalIgnoreCase))>=0;at+=row.Highlight.Length)
            mark.Ranges.Add(new TextRange{StartIndex=at,Length=row.Highlight.Length});
        block.TextHighlighters.Add(mark);
    }
    private void HighlightMessage(object sender,RoutedEventArgs args)
    {
        var block=(TextBlock)sender;
        Mark(block,block.DataContext as Detail);
    }
    private void MessageChanged(FrameworkElement sender,DataContextChangedEventArgs args)=>Mark((TextBlock)sender,args.NewValue as Detail);
    private static void CopyText(string text)
    {
        var package=new DataPackage();
        package.SetText(text);
        Clipboard.SetContent(package);
    }
    private void CopyBubble(object sender,RoutedEventArgs args)
    {
        if(!model.Connected||((Button)sender).DataContext is not Detail row)return;
        try{CopyText(row.Text);Status.Text="已复制消息正文。";}catch{Status.Text="剪贴板正忙，请稍后再试。";}
    }
    private void SetFilter(Filter filter)
    {
        searchDelay.Stop();updating=true;model.History=filter;
        Search.Text=filter.Q;
        Channel.SelectedIndex=filter.Platform switch{"QQ"=>2,"WeChat"=>1,_=>0};
        Day.Date=DateTimeOffset.TryParse(filter.Day,out var day)?day:null;
        updating=false;
    }
    private async Task LocateAsync(long id)
    {
        priorFilter=initialRows?.Any(row=>row.Id==id)==true?model.History:
            model.History with{Before=id+1,After=0,Around=0};
        SetFilter(new(Around:id));
        await model.SelectAsync(1);
    }
    private async void ContextClick(object sender,RoutedEventArgs e)
    {
        if(ready&&((HyperlinkButton)sender).DataContext is Detail row)await LocateAsync(row.Id);
    }
    private async void ReturnClick(object sender,RoutedEventArgs e)
    {
        if(!ready||priorFilter==null)return;
        returnId=model.History.Around;
        SetFilter(priorFilter);priorFilter=null;
        await model.SelectAsync(1);
    }
    private async void AttachmentClick(object sender,RoutedEventArgs e)
    {
        if(((HyperlinkButton)sender).DataContext is not Detail row)return;
        await ManageAsync(async()=>{
            var result=await model.Client.ReadAsync("attachment",new{id=row.Id});
            if(!model.Connected||result.File==null)return;
            var parts=result.File.Split(',',2);
            var type=parts[0][5..^7];
            using var stream=new InMemoryRandomAccessStream();
            using(var writer=new DataWriter(stream)){
                writer.WriteBytes(Convert.FromBase64String(parts[1]));
                await writer.StoreAsync();
                writer.DetachStream();
            }
            stream.Seek(0);
            if(type.StartsWith("image/")){
                var image=new BitmapImage{DecodePixelWidth=1000};
                await image.SetSourceAsync(stream);
                await ShowPrivate(Dialog("存档图片",new Image{Source=image,MaxHeight=420,Stretch=Stretch.Uniform}));
            }else{
                using var player=new MediaPlayer();
                using var source=MediaSource.CreateFromStream(stream,type);
                player.Source=source;
                var media=new MediaPlayerElement{AreTransportControlsEnabled=true,Height=110,MinWidth=320};
                media.SetMediaPlayer(player);
                try{await ShowPrivate(Dialog("存档语音",media));}
                finally{player.Pause();media.SetMediaPlayer(null);}
            }
        });
    }
}

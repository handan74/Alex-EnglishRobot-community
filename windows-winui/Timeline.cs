using System;
using System.Collections.ObjectModel;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Alex.Native;

public sealed partial class Shell
{
    // The first batch belongs to the workspace cache. Adjacent batches are local
    // to this list, so scrolling never clears the current view or changes filters.
    private ObservableCollection<Detail>? timeline;
    private Detail[]? initialRows;
    private ScrollViewer? historyScroll;
    private bool earlier,later,loadingHistory,positioning;
    private double lastOffset;

    private static T? Descendant<T>(DependencyObject root) where T:DependencyObject {
        for(int i=0;i<VisualTreeHelper.GetChildrenCount(root);i++){
            var child=VisualTreeHelper.GetChild(root,i);
            if(child is T match)return match;
            if(Descendant<T>(child) is T nested)return nested;
        }
        return null;
    }
    private void ClearTimeline(){
        timeline=null;initialRows=null;positioning=loadingHistory=earlier=later=false;
        Details.ItemsSource=null;
    }
    private void RenderTimeline(Snapshot? snapshot){
        if(snapshot?.Rows is not {Length:>0} rows){ClearTimeline();return;}
        if(ReferenceEquals(initialRows,rows))return;
        initialRows=rows;
        earlier=snapshot.Older;later=snapshot.Newer;
        loadingHistory=false;positioning=true;
        var current=timeline=new ObservableCollection<Detail>(rows);
        Details.ItemsSource=current;
        var target=rows.FirstOrDefault(r=>r.Anchor)??rows.FirstOrDefault(r=>r.Id==returnId)??rows[^1];
        returnId=0;
        DispatcherQueue.TryEnqueue(DispatcherQueuePriority.Low,()=>{
            if(current!=timeline)return;
            Details.UpdateLayout();
            var scroller=Descendant<ScrollViewer>(Details);
            if(scroller!=historyScroll){
                if(historyScroll!=null)historyScroll.ViewChanged-=HistoryScrolled;
                historyScroll=scroller;
                if(scroller!=null)scroller.ViewChanged+=HistoryScrolled;
            }
            Details.ScrollIntoView(target);
            Details.UpdateLayout();
            lastOffset=historyScroll?.VerticalOffset??0;
            positioning=false;
            if(historyScroll?.ScrollableHeight==0&&earlier)_=ExtendTimeline(true);
        });
    }
    private void HistoryScrolled(object? sender,ScrollViewerViewChangedEventArgs e){
        if(sender is not ScrollViewer scroll||scroll!=historyScroll)return;
        var movement=scroll.VerticalOffset-lastOffset;
        lastOffset=scroll.VerticalOffset;
        if(positioning||loadingHistory||!ready||Nav.SelectedIndex!=1||Daily.Visibility!=Visibility.Visible||!model.Connected)return;
        var margin=Math.Clamp(scroll.ViewportHeight*.65,100,360);
        if(movement<0&&scroll.VerticalOffset<=margin&&earlier)_=ExtendTimeline(true);
        else if(movement>0&&scroll.ScrollableHeight-scroll.VerticalOffset<=margin&&later)_=ExtendTimeline(false);
    }
    private async Task ExtendTimeline(bool older){
        if(loadingHistory||positioning||timeline is not {Count:>0} items||!(older?earlier:later)||!model.Connected)return;
        var first=items[0].Id;var last=items[^1].Id;
        var filter=model.History;
        var owner=model.Client;
        var view=model.Data;
        bool CurrentView()=>timeline==items&&model.Data==view&&model.History==filter&&model.Connected&&owner==model.Client&&Nav.SelectedIndex==1;
        loadingHistory=true;RenderProgress();
        Status.Text=older?"正在读取之前的消息…":"正在读取后续消息…";
        try{
            var page=await owner.ReadAsync("history",new{filter.Q,filter.Day,filter.Platform,before=older?first:0L,after=older?0L:last});
            if(!CurrentView())return;
            var batch=(page.Rows??[]).Where(r=>older?r.Id<first:r.Id>last).DistinctBy(r=>r.Id).OrderBy(r=>r.Id).ToArray();
            if(older)earlier=page.Older&&batch.Length>0;
            else later=page.Newer&&batch.Length>0;
            if(batch.Length>0){
                positioning=true;
                if(older){
                    // A date label belongs only to the first message of its day.
                    var day=batch.LastOrDefault(r=>r.Day!="")?.Day;
                    var same=day!=null&&items[0].Day==day;
                    var panel=(ItemsStackPanel)Details.ItemsPanelRoot;
                    int index=Math.Max(0,panel.FirstVisibleIndex);
                    // Use the next full row if the date heading above the first
                    // bubble is moving to the previous batch.
                    if(index==0&&same&&panel.LastVisibleIndex>0)index++;
                    double? Top(int at)=> (Details.ContainerFromIndex(at) as FrameworkElement)?
                        .TransformToVisual(Details).TransformPoint(new Windows.Foundation.Point()).Y;
                    var before=Top(index)??0;
                    for(int n=batch.Length-1;n>=0;n--)items.Insert(0,batch[n]);
                    if(same)items[batch.Length]=items[batch.Length] with{Day=""};
                    index+=batch.Length;
                    Details.UpdateLayout();
                    if(Top(index)==null){
                        Details.ScrollIntoView(items[index],ScrollIntoViewAlignment.Leading);
                        Details.UpdateLayout();
                    }
                    if(historyScroll is { } viewport&&Top(index) is double after&&Math.Abs(after-before)>1)
                        viewport.ChangeView(null,Math.Max(0,viewport.VerticalOffset+after-before),null,true);
                }else{
                    if(batch[0].Day==items.LastOrDefault(r=>r.Day!="")?.Day)batch[0]=batch[0] with{Day=""};
                    foreach(var item in batch)items.Add(item);
                }
                Details.UpdateLayout();
                lastOffset=historyScroll?.VerticalOffset??0;
            }
            Status.Text="按北京时间筛选，微信和 QQ 按时间合并";
        }catch(OperationError error) when(error.Message=="locked"){
            if(model.Connected&&model.Client==owner)await model.ResetAsync("会话已失效，请重新登录。");
        }catch(Exception){
            if(CurrentView())Status.Text="消息暂时无法加载，向回滚动后再试或点击刷新。";
        }finally{
            if(timeline==items){
                loadingHistory=positioning=false;RenderProgress();
            }
        }
    }
}

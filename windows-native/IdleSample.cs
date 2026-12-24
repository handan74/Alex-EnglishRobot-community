using System;
using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Threading.Tasks;

namespace Alex.Native;

internal static class IdleSample
{
    internal static async Task MeasureAsync(Process ui,Process service,string output)
    {
        await Task.Delay(5000);
        ui.Refresh();service.Refresh();
        var initial=ui.TotalProcessorTime+service.TotalProcessorTime;
        var tick=Stopwatch.GetTimestamp();
        await Task.Delay(TimeSpan.FromMinutes(2));
        ui.Refresh();service.Refresh();
        var elapsedSeconds=Stopwatch.GetElapsedTime(tick).TotalSeconds;
        var cpuSeconds=(ui.TotalProcessorTime+service.TotalProcessorTime-initial).TotalSeconds;
        var privateMiB=(ui.PrivateMemorySize64+service.PrivateMemorySize64)/1048576d;
        var result=new{edition=HostClient.Edition,elapsedSeconds,cpuSeconds,oneCorePercent=100*cpuSeconds/elapsedSeconds,privateMiB};
        File.WriteAllText(Path.Combine(output,"idle.json"),JsonSerializer.Serialize(result));
    }
}

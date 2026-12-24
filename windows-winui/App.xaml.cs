using System;
using System.IO;
using System.Linq;
using Microsoft.UI.Xaml;
using Windows.Graphics;

namespace Alex.Native;

public partial class App : Application
{
    private Shell? shell;
    internal static readonly bool Testing = Environment.GetCommandLineArgs().Contains("--self-test");
    public App()
    {
        InitializeComponent();
        if(Testing)UnhandledException+=(_,e)=>Fail(e.Exception);
    }

    internal static void Fail(Exception e)
    {
        File.WriteAllText(Path.Combine(AppContext.BaseDirectory,"failure.txt"),e.ToString());
        Environment.Exit(2);
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        shell=new Shell();
        if(Testing){
            shell.AppWindow.IsShownInSwitchers=false;
            shell.AppWindow.Move(new PointInt32(-16000,-16000));
            shell.AppWindow.Show(false);
        } else shell.Activate();
    }
}

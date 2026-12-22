// The desktop host has no terminal. Allocate one only for interactive Windows OpenSSH.
// OpenSSH reads the user's answers directly. No prompt or credential passes through Alex.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
internal static class SshConsole {
    [DllImport("kernel32.dll")] static extern bool AllocConsole();
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern IntPtr CreateFile(string path,uint access,uint share,IntPtr security,uint mode,uint flags,IntPtr template);
    [DllImport("kernel32.dll")] static extern bool SetStdHandle(int which,IntPtr handle);
    [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr attr,string name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job,int kind,IntPtr info,uint length);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll")] static extern IntPtr GetConsoleWindow();
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h,int how);

    static int Main(string[] args){
        if(args.Length!=3||!Regex.IsMatch(args[0],@"\A[a-zA-Z0-9.:\-]{1,253}\z")||
           !Regex.IsMatch(args[1],@"\A[a-zA-Z0-9_][a-zA-Z0-9_.\-]{0,63}\z")||
           !Regex.IsMatch(args[2],@"\A[0-9]{1,5}\z"))return 2;
        string ssh=Path.Combine(Environment.SystemDirectory,"OpenSSH","ssh.exe");
        // Nest under the desktop job so cancelling a connection stops just this tunnel.
        IntPtr job=CreateJobObject(IntPtr.Zero,null);
        IntPtr buf=Marshal.AllocHGlobal(144);
        try{
            Marshal.Copy(new byte[144],0,buf,144);
            Marshal.WriteInt32(buf,16,0x2000);
            if(job==IntPtr.Zero||!SetInformationJobObject(job,9,buf,144)||
               !AssignProcessToJobObject(job,Process.GetCurrentProcess().Handle))return 3;
        }finally{Marshal.FreeHGlobal(buf);}
        if(!AllocConsole())return 4;
        var input=CreateFile("CONIN$",0xc0000000,3,IntPtr.Zero,3,0,IntPtr.Zero);
        var output=CreateFile("CONOUT$",0xc0000000,3,IntPtr.Zero,3,0,IntPtr.Zero);
        if(input==new IntPtr(-1)||output==new IntPtr(-1)||!SetStdHandle(-10,input)||!SetStdHandle(-11,output)||!SetStdHandle(-12,output))return 5;
        ShowWindow(GetConsoleWindow(),5);
        Console.Title="Alex Community  |  OpenSSH  |  "+args[0];
        Console.WriteLine("Alex  /  OpenSSH   "+args[1]+"@"+args[0]+"   port "+args[2]);
        Console.WriteLine("Verify the server fingerprint before accepting. Keep this window open while connected.\n");
        string options="-F none -N -T -a -x -o ExitOnForwardFailure=yes -o ConnectTimeout=12 "+
            "-o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o StrictHostKeyChecking=ask -o BatchMode=no "+
            "-L 127.0.0.1:47821:127.0.0.1:47821 -p "+args[2]+" -l "+args[1]+" "+args[0];
        using(var process=Process.Start(new ProcessStartInfo(ssh,options){UseShellExecute=false})){
            process.WaitForExit();
            return process.ExitCode;
        }
    }
}

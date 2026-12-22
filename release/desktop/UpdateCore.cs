using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

internal sealed class ReleaseInfo {
    public string version{get;set;}
    public string notes{get;set;}
    public string sha256{get;set;}
    public string repo{get;set;}
    public string product{get;set;}
    public long size{get;set;}
    internal string FileName {get{return "Alex-Community-"+version+"-win-x64.exe";}}
    internal string Envelope;
}

internal static class UpdateCore {
    internal const string Repo="handan74/Alex-EnglishRobot-community";
    internal static readonly bool Personal=false;
    internal const string TokenName="ALEX_PERSONAL_GITHUB_TOKEN";
    internal const string ReadName="ALEX_PERSONAL_UPDATE_TOKEN";
    internal static string MirrorCredential {
        get {return Personal ? AppDomain.CurrentDomain.GetData(ReadName) as string : null;}
    }
    internal static string Credential {
        get {return Personal ? AppDomain.CurrentDomain.GetData(TokenName) as string : null;}
    }
    internal static void IsolateCredentials(){
        if(Personal)AppDomain.CurrentDomain.SetData(ReadName,Environment.GetEnvironmentVariable(ReadName));
        Environment.SetEnvironmentVariable(ReadName,null);
        if(Personal)AppDomain.CurrentDomain.SetData(TokenName,Environment.GetEnvironmentVariable(TokenName));
        Environment.SetEnvironmentVariable(TokenName,null);
    }
    internal const string Metadata="alex-update.json";
    internal const int MaxManifest=48000;
    internal static readonly string Current=Assembly.GetEntryAssembly()
        .GetCustomAttribute<AssemblyInformationalVersionAttribute>().InformationalVersion.Split('+')[0];
    internal static Version Rank(string value){
        if(value==null||!Regex.IsMatch(value,@"\A(0|[1-9][0-9]{0,4})\.(0|[1-9][0-9]{0,4})\.(0|[1-9][0-9]{0,4})(-rc\.[1-9][0-9]{0,4})?\z"))return null;
        var parts=value.Split('-');
        return new Version(parts[0]+"."+(parts.Length==1?"100000":parts[1].Substring(3)));
    }
    sealed class Signed {public string payload{get;set;}public string signature{get;set;}}
    internal static ReleaseInfo Verify(string json){
        try{
            if(json.Length>MaxManifest)throw new InvalidDataException();
            var parser=new JavaScriptSerializer{MaxJsonLength=MaxManifest,RecursionLimit=6};
            var signed=parser.Deserialize<Signed>(json);
            byte[] data=Convert.FromBase64String(signed.payload);
            using(var rsa=new RSACryptoServiceProvider(new CspParameters(24){Flags=CspProviderFlags.CreateEphemeralKey}))
            using(var key=new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("update-key.xml"))){
                rsa.FromXmlString(key.ReadToEnd());
                if(!rsa.VerifyData(data,"SHA256",Convert.FromBase64String(signed.signature)))throw new InvalidDataException();
            }
            var item=parser.Deserialize<ReleaseInfo>(new UTF8Encoding(false,true).GetString(data));
            if(item.product!="alex-community-win-x64"||item.repo!=Repo||Rank(item.version)==null||
                !Regex.IsMatch(item.sha256,@"\A[A-F0-9]{64}\z")||item.size<1||item.size>256*1024*1024||
                String.IsNullOrWhiteSpace(item.notes)||item.notes.Length>4000)throw new InvalidDataException();
            item.Envelope=json;
            return item;
        }catch(Exception ex){throw new InvalidDataException("Invalid release signature or metadata",ex);}
    }
    internal static string Folder(string root){
        string path=Path.Combine(root,"updates");
        if((Directory.CreateDirectory(path).Attributes&FileAttributes.ReparsePoint)!=0)throw new IOException();
        return path;
    }
    internal static string Binary(string root,ReleaseInfo item){
        return Path.Combine(Folder(root),item.sha256+".exe");
    }
    internal static void CheckFile(FileStream stream,ReleaseInfo item){
        using(var sha=SHA256.Create()){
            if(stream.Length!=item.size||BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","")!=item.sha256)
                throw new InvalidDataException("Update checksum mismatch");
        }
    }
    internal static void Write(string root,string name,ReleaseInfo item){
        var target=Path.Combine(Folder(root),name);
        var temp=target+"."+Guid.NewGuid().ToString("N");
        try{
            File.WriteAllText(temp,item.Envelope);
            if(File.Exists(target))File.Replace(temp,target,null);
            else File.Move(temp,target);
        }finally{if(File.Exists(temp))File.Delete(temp);}
    }
    internal static ReleaseInfo Read(string root,string name){
        var file=new FileInfo(Path.Combine(root,"updates",name));
        if(!file.Exists)return null;
        if(file.Length>MaxManifest||(file.Attributes&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException();
        return Verify(File.ReadAllText(file.FullName));
    }
    internal static bool Newer(string current,string version){
        return Rank(version)!=null && Rank(version)>Rank(current) &&
            (current.Contains("-rc.")||!version.Contains("-rc."));
    }
    internal static void CheckBinary(string path,ReleaseInfo item){
        if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new IOException();
        using(var file=File.OpenRead(path))CheckFile(file,item);
        var meta=FileVersionInfo.GetVersionInfo(path);
        if(meta.ProductName!="Alex Community"||meta.ProductVersion.Split('+')[0]!=item.version)
            throw new InvalidDataException("Wrong application");
    }
    internal static string Signal(int pid){return @"Local\AlexCommunity-update-"+pid;}
    internal const string Continuation="ALEX_CONFIRMED_UPDATE";
    internal static bool Launch(string root,bool activate,string plan=null){
        var item=Read(root,activate?"staged.json":"active.json");
        if(item==null||!Newer(Current,item.version))return false;
        var path=Binary(root,item);
        using(var file=File.OpenRead(path)){
            CheckBinary(path,item);
            int pid=Process.GetCurrentProcess().Id;
            var args=activate?"--activate-update "+pid:"";
            var start=new ProcessStartInfo(path,args){UseShellExecute=false,WorkingDirectory=Folder(root)};
            start.EnvironmentVariables.Remove(Continuation);
            if(activate&&plan!=null)start.EnvironmentVariables[Continuation]=plan;
            if(!String.IsNullOrEmpty(Credential))start.EnvironmentVariables[TokenName]=Credential;
            if(!String.IsNullOrEmpty(MirrorCredential))start.EnvironmentVariables[ReadName]=MirrorCredential;
            using(var signal=activate?new System.Threading.EventWaitHandle(false,System.Threading.EventResetMode.AutoReset,Signal(pid)):null)
            using(var child=Process.Start(start)){
                return child!=null && (!activate||signal.WaitOne(15000));
            }
        }
    }
    internal static ReleaseInfo Activation(string root,string executable){
        var item=Read(root,"staged.json");
        if(item==null||item.version!=Current||!String.Equals(executable,Binary(root,item),StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException();
        CheckBinary(executable,item);
        return item;
    }
    internal static void Confirm(string root,string executable){
        var item=Activation(root,executable);
        ReleaseInfo prior=null;
        try{prior=Read(root,"active.json");}catch{}
        Write(root,"active.json",item);
        // Remove only an authenticated, superseded copy in our private cache.
        if(prior!=null&&prior.sha256!=item.sha256){
            try{
                string old=Binary(root,prior);
                CheckBinary(old,prior);
                File.Delete(old);
            }catch(IOException){}catch(UnauthorizedAccessException){}catch(InvalidDataException){}
        }
    }
}

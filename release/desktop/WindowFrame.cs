using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

public sealed partial class Desktop {
    // Retain WS_CAPTION and WS_THICKFRAME so Windows still owns sizing, snapping
    // and the system menu. Only the local dashboard supplies its own caption.
    const int WM_NCCALCSIZE=0x83, WM_NCHITTEST=0x84, WM_NCMOUSEMOVE=0xa0,
        WM_NCLBUTTONDOWN=0xa1, WM_NCLBUTTONDBLCLK=0xa3, WM_NCMOUSELEAVE=0x2a2;
    const int HTMAXBUTTON=9, HTTOP=12, HTTOPLEFT=13, HTTOPRIGHT=14;
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd,int attr,ref int value,int size);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int w,int h,uint flags);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [StructLayout(LayoutKind.Sequential)]
    struct Tracking { public int size,flags; public IntPtr hwnd; public int time; }
    [DllImport("user32.dll")] static extern bool TrackMouseEvent(ref Tracking tracking);

    bool darkMode,customFrame,canDrag,pressedMax;
    int buttonWidth,buttonHeight,grip;
    CaptionButton minimize,maximize,exit;
    readonly ToolTip hints=new ToolTip();

    sealed class CaptionButton : Button {
        public bool Snap,Hot;
        public string Glyph;
        public CaptionButton(string name,string glyph,EventHandler action){
            AccessibleName=name;
            Glyph=glyph;
            TabStop=false;
            FlatStyle=FlatStyle.Flat;
            FlatAppearance.BorderSize=0;
            Click+=action;
        }
        protected override void WndProc(ref Message m){
            // Forward maximize hit testing to the top-level HWND for Win+Z.
            if(Snap&&m.Msg==WM_NCHITTEST){m.Result=new IntPtr(-1);return;}
            base.WndProc(ref m);
        }
        protected override void OnMouseEnter(EventArgs e){Hot=true;Invalidate();base.OnMouseEnter(e);}
        protected override void OnMouseLeave(EventArgs e){Hot=false;Invalidate();base.OnMouseLeave(e);}
        protected override void OnPaint(PaintEventArgs e){
            bool danger=Hot&&Glyph=="\uE8BB";
            e.Graphics.Clear(Hot?FlatAppearance.MouseOverBackColor:BackColor);
            TextRenderer.DrawText(e.Graphics,Glyph,Font,ClientRectangle,danger?Color.White:ForeColor,
                TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter|TextFormatFlags.NoPadding);
        }
    }

    void InitFrame(float scale,bool dark){
        buttonWidth=(int)Math.Round(46*scale);
        buttonHeight=(int)Math.Round(34*scale);
        grip=(int)Math.Ceiling(5*scale);
        minimize=new CaptionButton("最小化","\uE921",(s,e)=>WindowState=FormWindowState.Minimized);
        maximize=new CaptionButton("最大化","\uE922",(s,e)=>ToggleMax()){Snap=true};
        exit=new CaptionButton("关闭","\uE8BB",(s,e)=>Close());
        var font=new Font("Segoe MDL2 Assets",10*scale,GraphicsUnit.Pixel);
        foreach(var button in new[]{minimize,maximize,exit}){
            button.Visible=false;
            button.Font=font;
            Controls.Add(button);
            if(button!=maximize)hints.SetToolTip(button,button.AccessibleName);
        }
        FormClosed+=(s,e)=>{hints.Dispose();font.Dispose();};
        ApplyTheme(dark);
    }
    static void TintCaption(Form window,bool dark){
        if(SystemInformation.HighContrast)return;
        int mode=dark?1:0,canvas=ColorTranslator.ToWin32(window.BackColor),ink=ColorTranslator.ToWin32(window.ForeColor);
        // Unsupported attributes on older Windows versions leave their defaults intact.
        DwmSetWindowAttribute(window.Handle,20,ref mode,4);
        DwmSetWindowAttribute(window.Handle,35,ref canvas,4);
        DwmSetWindowAttribute(window.Handle,36,ref ink,4);
    }
    Color Canvas {get{return darkMode?Color.FromArgb(16,25,22):Color.FromArgb(241,242,234);}}
    void ApplyTheme(bool dark,bool modal=false){
        darkMode=dark;
        // Match the WebView's ::backdrop where the native controls cover the page.
        BackColor=modal?(dark?Color.FromArgb(8,15,12):Color.FromArgb(193,202,194)):Canvas;
        ForeColor=dark?Color.FromArgb(228,240,233):Color.FromArgb(24,62,54);
        view.DefaultBackgroundColor=Canvas;
        TintCaption(this,dark);
        foreach(var b in new[]{minimize,maximize,exit}){
            b.FlatAppearance.MouseOverBackColor=b==exit?Color.FromArgb(196,43,28):
                dark?Color.FromArgb(41,63,54):Color.FromArgb(220,229,219);
            b.Invalidate();
        }
    }
    async Task ConnectFrame(CoreWebView2 core){
        try{core.Settings.IsNonClientRegionSupportEnabled=true;canDrag=true;}
        catch(NotImplementedException){canDrag=false;}
        await core.AddScriptToExecuteOnDocumentCreatedAsync(@"(()=>{
            if(window!==top)return;
            addEventListener('DOMContentLoaded',()=>{
                const root=document.documentElement,media=matchMedia('(prefers-color-scheme:dark)');
                const sync=()=>{
                    const choice=root.dataset.theme;
                    const dark=choice==='dark'||(choice!=='light'&&media.matches);
                    chrome.webview.postMessage((dark?'theme:dark':'theme:light')+(document.querySelector('dialog:modal')?':modal':''));
                };
                new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['data-theme']});
                new MutationObserver(sync).observe(root,{subtree:true,attributes:true,attributeFilter:['open']});
                media.addEventListener('change',sync);
                sync();
            },{once:true});
        })()");
    }
    async Task UpdateFrame(CoreWebView2 core){
        bool use=false;
        if(canDrag&&!SystemInformation.HighContrast&&Origin(core.Source)==local){
            use=await core.ExecuteScriptAsync(@"(()=>{
                const root=document.documentElement,head=document.querySelector('header .logo');
                if(!head||!CSS.supports('app-region','drag'))return false;
                root.classList.add('desktopFrame');
                if(getComputedStyle(head.parentElement).getPropertyValue('app-region')!=='drag'){
                    root.classList.remove('desktopFrame');
                    return false;
                }
                const reserve=()=>{
                    const width="+(buttonWidth*3)+@"/devicePixelRatio;
                    root.style.setProperty('--caption-width',(width+16)+'px');
                    root.style.setProperty('--caption-height',("+buttonHeight+@"/devicePixelRatio+8)+'px');
                    root.classList.toggle('compactFrame',innerWidth-width<400);
                };
                reserve();
                addEventListener('resize',reserve);
                return true;
            })()")=="true";
        }
        if(closing)return;
        customFrame=use;
        foreach(var b in new[]{minimize,maximize,exit}){
            b.Visible=use;
            if(use)b.BringToFront();
        }
        // SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_NOZORDER | SWP_NOMOVE | SWP_NOSIZE
        SetWindowPos(Handle,IntPtr.Zero,0,0,0,0,0x37);
        LayoutFrame();
    }
    void ToggleMax(){
        WindowState=IsZoomed(Handle)?FormWindowState.Normal:FormWindowState.Maximized;
    }
    // WinForms restores a saved client size through AdjustWindowRect. Account for
    // the caption and top resize edge that now live inside our client area.
    bool inPositionChange;
    protected override void SetBoundsCore(int x,int y,int width,int height,BoundsSpecified specified){
        if(inPositionChange&&specified==BoundsSpecified.All&&WindowState==FormWindowState.Normal&&width==Width&&height>Height
            &&height==base.SizeFromClientSize(ClientSize).Height)height=Height;
        base.SetBoundsCore(x,y,width,height,specified);
    }
    void LayoutFrame(){
        bool zoomed=IsZoomed(Handle);
        int space=customFrame&&!zoomed?grip:0;
        if(Padding.Top!=space)Padding=new Padding(0,space,0,0);
        if(!customFrame){view.Region=null;return;}
        int x=ClientSize.Width;
        foreach(var b in new[]{exit,maximize,minimize}){
            x-=buttonWidth;
            b.SetBounds(x,space,buttonWidth,buttonHeight-space);
        }
        // Keep the WebView HWND out of the caption hit area, including when
        // HTTRANSPARENT forwards the maximize hover to the parent.
        var content=new Region(view.ClientRectangle);
        content.Exclude(new Rectangle(x,0,3*buttonWidth,buttonHeight-space));
        view.Region=content;
        maximize.Glyph=zoomed?"\uE923":"\uE922";
        maximize.AccessibleName=zoomed?"还原":"最大化";
        maximize.Invalidate();
    }
    protected override void OnResize(EventArgs e){
        base.OnResize(e);
        if(customFrame&&WindowState!=FormWindowState.Minimized)LayoutFrame();
    }
    void MaxHover(bool hot){
        if(maximize.Hot==hot)return;
        maximize.Hot=hot;
        maximize.Invalidate();
        if(hot){
            // TME_NONCLIENT | TME_LEAVE
            var t=new Tracking{size=Marshal.SizeOf(typeof(Tracking)),flags=18,hwnd=Handle};
            TrackMouseEvent(ref t);
        }
    }
    protected override void OnMouseCaptureChanged(EventArgs e){
        if(pressedMax&&!Capture){pressedMax=false;MaxHover(false);}
        base.OnMouseCaptureChanged(e);
    }
    protected override void OnMouseUp(MouseEventArgs e){
        if(pressedMax&&e.Button==MouseButtons.Left){
            pressedMax=false;
            Capture=false;
            MaxHover(false);
            if(maximize.Bounds.Contains(e.Location))ToggleMax();
        }
        base.OnMouseUp(e);
    }
    protected override void WndProc(ref Message m){
        if(customFrame){
            if(m.Msg==0x47 && !inPositionChange){
                // WM_WINDOWPOSCHANGED wraps Form.RestoreWindowBoundsIfNecessary.
                inPositionChange=true;
                try{base.WndProc(ref m);}finally{inPositionChange=false;}
                return;
            }
            if(m.Msg==WM_NCCALCSIZE&&m.WParam!=IntPtr.Zero){
                // First RECT of NCCALCSIZE_PARAMS. Preserve the OS side/bottom insets
                // and the offscreen resize border above a maximized work area.
                int left=Marshal.ReadInt32(m.LParam),top=Marshal.ReadInt32(m.LParam,4);
                base.WndProc(ref m);
                int inset=IsZoomed(m.HWnd)?Marshal.ReadInt32(m.LParam)-left:0;
                Marshal.WriteInt32(m.LParam,4,top+inset);
                m.Result=IntPtr.Zero;
                return;
            }
            if(m.Msg==WM_NCHITTEST){
                long pos=m.LParam.ToInt64();
                Point p=PointToClient(new Point((short)pos,(short)(pos>>16)));
                if(maximize.Bounds.Contains(p)){m.Result=new IntPtr(HTMAXBUTTON);return;}
                if(!IsZoomed(m.HWnd)&&p.Y>=0&&p.Y<grip){
                    m.Result=new IntPtr(p.X<grip?HTTOPLEFT:p.X>=ClientSize.Width-grip?HTTOPRIGHT:HTTOP);
                    return;
                }
            }
            if(m.Msg==WM_NCMOUSEMOVE){
                MaxHover(m.WParam.ToInt32()==HTMAXBUTTON);
            }else if(m.Msg==WM_NCMOUSELEAVE)MaxHover(false);
            else if((m.Msg==WM_NCLBUTTONDOWN||m.Msg==WM_NCLBUTTONDBLCLK)&&m.WParam.ToInt32()==HTMAXBUTTON){
                Capture=true;
                pressedMax=true;
                return;
            }
        }
        base.WndProc(ref m);
    }
}

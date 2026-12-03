// A bare hidden browser window for testing the built page; the page gets no Node access.
const {app,BrowserWindow}=require('electron');
app.whenReady().then(()=>{const window=new BrowserWindow({show:false,focusable:false,skipTaskbar:true,width:1280,height:860,webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false}});window.loadURL('about:blank');});
app.on('window-all-closed',()=>app.quit());

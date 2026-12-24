// A stand-in for a browser window: something for Trace to float over, and to copy real text with formatting from.
import { app, BrowserWindow, Menu } from 'electron';
Menu.setApplicationMenu(null);
app.whenReady().then(() => {
  const page = new BrowserWindow({ width: 900, height: 700, title: 'Web page', backgroundColor: '#ffffff' });
  page.loadURL('data:text/html,' + encodeURIComponent('<title>Web page</title><body style="margin:60px auto;max-width:900px;font:20px/1.7 Georgia,serif;color:#222"><h1>The bakery on the corner</h1>' + '<p>I walk to the <a href="#">bakery</a> most mornings, and the owner <b>usually knows</b> what I want before I reach the counter. Some days there is a queue out of the door, and we talk about the weather until the bread is ready.</p>'.repeat(8)));
});

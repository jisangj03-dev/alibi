'use strict';
// One app, two processes. "You" owns the camera and the filter. "Them" is the far end of a real
// WebRTC call with its own SmartSpectra session (the native SDK keeps per-process state, so the
// two readers must not share a process). Signalling and Them's readings go over a child-process pipe.
const path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const { app, BrowserWindow, ipcMain, session, screen } = require('electron');
const { bindSmartSpectraIpc } = require('@smartspectra/node-sdk/main');

const viewer = process.argv.includes('--viewer');
const rigArg = process.argv.find((a) => a.startsWith('--rig='));
const rig = rigArg ? JSON.parse(Buffer.from(rigArg.slice(6), 'base64').toString()) : null;

function apiKey() {
  if (process.env.SMARTSPECTRA_API_KEY) return process.env.SMARTSPECTRA_API_KEY.trim();
  try { return (/^SMARTSPECTRA_API_KEY=(.+)$/m.exec(fs.readFileSync(path.join(__dirname, '.env'), 'utf8')) || [])[1]?.trim() || ''; }
  catch { return ''; }
}

app.setPath('userData', path.join(app.getPath('appData'), viewer ? 'alibi-them' : 'alibi-you'));
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns,CalculateNativeWinOcclusion'); // both ends are this computer; a covered window must keep working
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

let win, them;
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, permission, done, d) => {
    const cameraOnly = d.mediaTypes?.length === 1 && d.mediaTypes[0] === 'video';
    done(!viewer && permission === 'media' && cameraOnly && (d.requestingUrl || wc.getURL()).startsWith('file://'));
  });
  const area = screen.getPrimaryDisplay().workArea, youW = Math.round(area.width * 0.62);
  win = new BrowserWindow({
    x: area.x + (viewer ? youW : 0), y: area.y, width: viewer ? area.width - youW : youW, height: area.height,
    backgroundColor: viewer ? '#17191c' : '#f3f1ea', autoHideMenuBar: true, title: viewer ? 'Them' : 'You',
    webPreferences: { preload: path.join(__dirname, 'dist/preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  bindSmartSpectraIpc(win);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  if (rig) win.webContents.on('console-message', (e) => fs.appendFileSync(rig.log, JSON.stringify({ console: e.message, who: viewer ? 'them' : 'you' }) + '\n'));

  ipcMain.handle('config', () => ({ key: apiKey(), rig }));
  const saved = path.join(__dirname, 'readings', `${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.jsonl`); // only when the person ticked "save the numbers"
  ipcMain.on('log', (_e, line) => { if (!rig) fs.mkdirSync(path.dirname(saved), { recursive: true }); fs.appendFileSync(rig?.log || saved, JSON.stringify(line) + '\n'); });
  ipcMain.handle('shot', async () => { if (rig) fs.writeFileSync(`${rig.log}.${Date.now()}.png`, (await win.webContents.capturePage()).toPNG()); });
  if (rig?.record) { // {dir, fps}: saves only this app's own window, never the desktop
    fs.mkdirSync(rig.record.dir, { recursive: true });
    const snap = async () => {
      const t0 = Date.now(), shot = await win.webContents.capturePage().catch(() => null);
      if (shot && !shot.isEmpty()) fs.writeFile(path.join(rig.record.dir, `${viewer ? 'them' : 'you'}-${t0}.jpg`), shot.toJPEG(92), () => {});
      if (!win.isDestroyed()) setTimeout(snap, Math.max(0, 1000 / rig.record.fps - (Date.now() - t0)));
    };
    win.webContents.once('did-finish-load', snap);
  }
  ipcMain.on('done', () => app.quit());

  const toWin = (m) => { if (!win.isDestroyed()) win.webContents.send('peer', m); };
  if (viewer) {
    ipcMain.on('peer', (_e, m) => { if (process.connected) process.send(m); });
    process.on('message', toWin);
    process.on('disconnect', () => app.quit());
  } else {
    ipcMain.on('peer', (_e, m) => { if (them?.connected) them.send(m); });
    ipcMain.on('call', () => {
      if (them?.connected) return;
      them = spawn(process.execPath, [__dirname, '--viewer', ...(rigArg ? [rigArg] : [])], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
      them.on('message', toWin);
      them.on('exit', () => toWin({ t: 'gone' }));
    });
  }
  win.loadFile(path.join(__dirname, 'src', viewer ? 'them.html' : 'you.html'));
});
app.on('window-all-closed', () => app.quit());
app.on('quit', () => them?.kill());

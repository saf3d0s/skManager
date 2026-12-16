import { app, BrowserWindow, powerMonitor, session, shell } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { closeDb, initDb } from './db';
import { registerIpc } from './ipc';
import { startScheduler, stopScheduler } from './scheduler';
import { backfillKeyLast4, refreshAll } from './service';

let mainWindow: BrowserWindow | null = null;

function resolveAppIcon(): string | null {
  const candidates = [
    join(app.getAppPath(), 'build', 'icon.png'),
    join(__dirname, '../../build/icon.png'),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

function createWindow(): void {
  const appIcon = resolveAppIcon();
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 860,
    minHeight: 600,
    title: 'skManager',
    icon: appIcon ?? undefined,
    show: false,
    backgroundColor: '#EFEFF2',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow?.webContents.getURL()) {
      event.preventDefault();
    }
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  void app.whenReady().then(() => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.skmanager.app');
    }

    initDb(join(app.getPath('userData'), 'skmanager.db'));
    registerIpc();
    void backfillKeyLast4();

    // 开发模式下替换 Dock 图标，打包后由应用包内的 icon.icns 提供
    if (process.platform === 'darwin' && process.env.ELECTRON_RENDERER_URL) {
      const devIcon = resolveAppIcon();
      if (devIcon && app.dock) app.dock.setIcon(devIcon);
    }

    // 生产构建下收紧渲染进程的 CSP；开发模式保留 Vite HMR 所需的内联脚本与连接
    if (!process.env.ELECTRON_RENDERER_URL) {
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [
              "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'none'",
            ],
          },
        });
      });
    }

    createWindow();
    startScheduler();

    powerMonitor.on('resume', () => {
      void refreshAll();
    });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
        void refreshAll();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    stopScheduler();
    closeDb();
  });
}

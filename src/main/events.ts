import { BrowserWindow } from 'electron';
import type { RefreshProgress } from '@shared/types';

let dataChangedTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleDataChanged(): void {
  if (dataChangedTimer) return;
  dataChangedTimer = setTimeout(() => {
    dataChangedTimer = null;
    broadcastDataChanged();
  }, 200);
}

export function broadcastRefreshProgress(progress: RefreshProgress): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('refresh:progress', progress);
  }
}

export function broadcastDataChanged(): void {
  if (dataChangedTimer) {
    clearTimeout(dataChangedTimer);
    dataChangedTimer = null;
  }
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('data:changed');
    }
  }
}

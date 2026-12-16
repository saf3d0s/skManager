import { BrowserWindow } from 'electron';

export function broadcastDataChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('data:changed');
    }
  }
}

import { clipboard, ipcMain } from 'electron';
import type { AddCredentialInput, Settings, UpdateCredentialInput } from '@shared/types';
import * as service from './service';
import { applyPollInterval } from './scheduler';
import { broadcastDataChanged } from './events';

export function registerIpc(): void {
  ipcMain.handle('providers:list', () => service.getProviderMetas());

  ipcMain.handle('credentials:list', () => service.listCredentials());
  ipcMain.handle('credentials:get', (_event, id: string) => service.getCredentialDetail(id));
  ipcMain.handle('credentials:add', (_event, input: AddCredentialInput) =>
    service.addCredential(input),
  );
  ipcMain.handle('credentials:update', (_event, id: string, input: UpdateCredentialInput) =>
    service.updateCredential(id, input),
  );
  ipcMain.handle('credentials:remove', (_event, id: string) => service.removeCredential(id));
  ipcMain.handle('credentials:reveal', (_event, id: string) => service.revealCredential(id));
  ipcMain.handle('credentials:searchKey', (_event, keyword: string) =>
    service.searchCredentialIds(keyword),
  );

  ipcMain.handle('overview:get', () => service.getOverview());
  ipcMain.handle('usage:daily', (_event, id: string, days: number) =>
    service.getDailyUsage(id, days),
  );

  ipcMain.handle('refresh:all', () => service.refreshAll());
  ipcMain.handle('refresh:one', (_event, id: string) => service.refreshCredential(id));
  ipcMain.handle('refresh:getProgress', () => service.getRefreshProgress());

  ipcMain.handle('settings:get', () => service.getSettings());
  ipcMain.handle('settings:set', (_event, patch: Partial<Settings>) => {
    const next = service.setSettings(patch);
    applyPollInterval(next.pollIntervalSec);
    broadcastDataChanged();
    return next;
  });

  ipcMain.handle('clipboard:write', (_event, text: string) => {
    clipboard.writeText(String(text ?? ''));
    return true;
  });
}

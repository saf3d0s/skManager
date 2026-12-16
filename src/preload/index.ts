import { contextBridge, ipcRenderer } from 'electron';
import type {
  AddCredentialInput,
  Settings,
  SkApi,
  UpdateCredentialInput,
} from '@shared/types';

const api: SkApi = {
  providers: {
    list: () => ipcRenderer.invoke('providers:list'),
  },
  credentials: {
    list: () => ipcRenderer.invoke('credentials:list'),
    get: (id: string) => ipcRenderer.invoke('credentials:get', id),
    add: (input: AddCredentialInput) => ipcRenderer.invoke('credentials:add', input),
    update: (id: string, input: UpdateCredentialInput) =>
      ipcRenderer.invoke('credentials:update', id, input),
    remove: (id: string) => ipcRenderer.invoke('credentials:remove', id),
    reveal: (id: string) => ipcRenderer.invoke('credentials:reveal', id),
  },
  overview: {
    get: () => ipcRenderer.invoke('overview:get'),
  },
  usage: {
    daily: (id: string, days: number) => ipcRenderer.invoke('usage:daily', id, days),
  },
  refresh: {
    all: () => ipcRenderer.invoke('refresh:all'),
    one: (id: string) => ipcRenderer.invoke('refresh:one', id),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch: Partial<Settings>) => ipcRenderer.invoke('settings:set', patch),
  },
  clipboard: {
    write: (text: string) => ipcRenderer.invoke('clipboard:write', text),
  },
  onDataChanged: (cb: () => void) => {
    ipcRenderer.removeAllListeners('data:changed');
    ipcRenderer.on('data:changed', () => cb());
  },
};

contextBridge.exposeInMainWorld('sk', api);

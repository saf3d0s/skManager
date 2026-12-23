import { useCallback, useEffect, useRef, useState } from 'react';
import type { CredentialSummary, OverviewData, ProviderMeta, RefreshProgress, Settings } from '@shared/types';
import { ListPage } from './components/ListPage';
import { DetailPage } from './components/DetailPage';
import { CredentialModal } from './components/CredentialModal';
import { SettingsModal } from './components/SettingsModal';
import { DeleteCredentialModal } from './components/DeleteCredentialModal';

type ModalState =
  | { type: 'add' }
  | { type: 'edit'; id: string }
  | { type: 'delete'; id: string }
  | { type: 'settings' }
  | null;

export default function App() {
  const [providers, setProviders] = useState<ProviderMeta[]>([]);
  const [credentials, setCredentials] = useState<CredentialSummary[]>([]);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);

  const [refreshProgress, setRefreshProgress] = useState<RefreshProgress>({
    running: false, total: 0, completed: 0, refreshed: 0, failed: 0,
  });
  const loadState = useRef({ running: null as Promise<void> | null, dirty: false });
  const mounted = useRef(false);

  const loadAll = useCallback(() => {
    const state = loadState.current;
    state.dirty = true;
    if (state.running) return state.running;
    state.running = (async () => {
      while (state.dirty && mounted.current) {
        state.dirty = false;
        try {
          const [providerList, credentialList, overviewData] = await Promise.all([
            window.sk.providers.list(),
            window.sk.credentials.list(),
            window.sk.overview.get(),
          ]);
          if (!mounted.current) return;
          setProviders(providerList);
          setCredentials(credentialList);
          setOverview(overviewData);
        } catch (err) {
          if (mounted.current) setBanner(err instanceof Error ? err.message : '数据加载失败');
        }
      }
    })().finally(() => { state.running = null; });
    return state.running;
  }, []);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    let progressReceived = false;
    const unsubscribeProgress = window.sk.onRefreshProgress((progress) => {
      progressReceived = true;
      if (active) setRefreshProgress(progress);
    });
    void window.sk.refresh.getProgress().then((progress) => {
      if (active && !progressReceived) setRefreshProgress(progress);
    }).catch(() => undefined);
    const unsubscribeData = window.sk.onDataChanged(() => {
      setDataVersion((version) => version + 1);
      void loadAll();
    });
    void loadAll();
    void window.sk.settings.get().then((next) => {
      if (active) setSettings(next);
    }).catch(() => undefined);
    return () => {
      active = false;
      mounted.current = false;
      unsubscribeData();
      unsubscribeProgress();
    };
  }, [loadAll]);

  useEffect(() => {
    if (!settings) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme =
        settings.theme === 'system' ? (media.matches ? 'dark' : 'light') : settings.theme;
    };
    apply();
    if (settings.theme === 'system') {
      media.addEventListener('change', apply);
      return () => media.removeEventListener('change', apply);
    }
  }, [settings]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setBanner(null);
    try {
      const result = await window.sk.refresh.all();
      if (result.failed > 0) {
        setBanner(`${result.failed} 个账户刷新失败，已保留上次成功数据`);
      }
      await loadAll();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : '刷新失败');
    } finally {
      setRefreshing(false);
    }
  };

  const deleteTarget =
    modal?.type === 'delete' ? (credentials.find((item) => item.id === modal.id) ?? null) : null;

  return (
    <div className="appRoot">
      {banner && (
        <div className="banner">
          <span>{banner}</span>
          <button type="button" className="btn" onClick={() => setBanner(null)}>
            关闭
          </button>
        </div>
      )}

      {selectedId ? (
        <DetailPage
          credentialId={selectedId}
          dataVersion={dataVersion}
          settings={settings}
          onBack={() => setSelectedId(null)}
          onEdit={() => setModal({ type: 'edit', id: selectedId })}
          onDeleted={() => {
            setSelectedId(null);
            void loadAll();
          }}
        />
      ) : (
        <ListPage
          credentials={credentials}
          overview={overview}
          settings={settings}
          refreshing={refreshing || refreshProgress.running}
          refreshProgress={refreshProgress}
          onRefresh={() => void handleRefresh()}
          onAdd={() => setModal({ type: 'add' })}
          onOpen={(id) => setSelectedId(id)}
          onEdit={(id) => setModal({ type: 'edit', id })}
          onDelete={(id) => setModal({ type: 'delete', id })}
          onSettings={() => setModal({ type: 'settings' })}
        />
      )}

      {modal?.type === 'add' && (
        <CredentialModal
          providers={providers}
          mode="add"
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            void loadAll();
          }}
        />
      )}

      {modal?.type === 'edit' && (
        <CredentialModal
          providers={providers}
          mode="edit"
          credentialId={modal.id}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            void loadAll();
          }}
        />
      )}

      {modal?.type === 'delete' && deleteTarget && (
        <DeleteCredentialModal
          credentialId={deleteTarget.id}
          credentialName={deleteTarget.name}
          onClose={() => setModal(null)}
          onDeleted={() => {
            setModal(null);
            if (selectedId === deleteTarget.id) setSelectedId(null);
            void loadAll();
          }}
        />
      )}

      {modal?.type === 'settings' && settings && (
        <SettingsModal
          settings={settings}
          onClose={() => setModal(null)}
          onSaved={(next) => {
            setSettings(next);
            setModal(null);
          }}
        />
      )}
    </div>
  );
}

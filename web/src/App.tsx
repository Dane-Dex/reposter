import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, errorMessage } from './api';
import { AuthGate } from './components/AuthGate';
import { BootScreen } from './components/BootScreen';
import { ChannelsTab } from './components/ChannelsTab';
import { ErrorBanner } from './components/ErrorBanner';
import { HistoryTab } from './components/HistoryTab';
import { SourceDetail } from './components/SourceDetail';
import { SourcesTab } from './components/SourcesTab';
import { TabBar } from './components/TabBar';
import type { TabId } from './components/TabBar';
import type { TelegramContext } from './telegram';
import type { ApiState } from './types';

const TAB_TITLES: Record<TabId, string> = {
  sources: 'Источники',
  channels: 'Каналы',
  history: 'История',
};

interface AppProps {
  telegram: TelegramContext;
}

export default function App({ telegram }: AppProps) {
  const [state, setState] = useState<ApiState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('sources');
  const [openSourceId, setOpenSourceId] = useState<number | null>(null);
  const [authRequired, setAuthRequired] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const next = await api.getState();
      setState(next);
      setError(null);
    } catch (loadError) {
      // Outside Telegram there is no initData, so let the server decide: a 401
      // means a real browser, while an answer means a local dev session.
      if (loadError instanceof ApiError && (loadError.status === 401 || loadError.status === 403)) {
        setAuthRequired(true);
      } else {
        setError(errorMessage(loadError));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (authRequired) {
    return <AuthGate />;
  }

  if (state === null) {
    return (
      <BootScreen
        loading={loading}
        error={error}
        onRetry={() => {
          void reload();
        }}
      />
    );
  }

  const openSource =
    openSourceId === null ? null : (state.sources.find((source) => source.id === openSourceId) ?? null);
  const userName = telegram.user?.first_name ?? null;

  return (
    <div className="app">
      <header className="app__header">
        <h1 className="app__title">{TAB_TITLES[tab]}</h1>
        {userName !== null && <span className="app__user">{userName}</span>}
      </header>

      {error !== null && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <main>
        {tab === 'sources' && (
          <SourcesTab
            sources={state.sources}
            channels={state.channels}
            stats={state.stats}
            onReload={reload}
            onOpenSource={(id) => setOpenSourceId(id)}
            onError={(message) => setError(message)}
          />
        )}
        {tab === 'channels' && (
          <ChannelsTab channels={state.channels} onReload={reload} onError={(message) => setError(message)} />
        )}
        {tab === 'history' && <HistoryTab />}
      </main>

      <TabBar active={tab} onChange={setTab} />

      {openSource !== null && (
        <SourceDetail
          source={openSource}
          channels={state.channels}
          onClose={() => setOpenSourceId(null)}
          onReload={reload}
          onError={(message) => setError(message)}
        />
      )}
    </div>
  );
}

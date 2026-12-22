import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { I18nProvider, useI18n } from './i18n';
import { AppHeader, type TabKey } from './components/layout/AppHeader';
import { TabBar } from './components/layout/TabBar';
import { SampleNotice } from './components/layout/SampleNotice';
import { RescueScreen } from './components/rescue/RescueScreen';
import { CompassScreen } from './components/compass/CompassScreen';
import { usePersistentState } from './lib/usePersistentState';
import { readStored, writeStored, STORAGE_KEYS } from './lib/storage';
import { fetchHealth } from './api/client';
import { S } from './i18n/space';
import type { Lang } from './types';

const CompassSpace = lazy(() => import('./components/space/CompassSpace'));
const SpaceScreen = lazy(() => import('./components/space/SpaceScreen'));

type ApiStatus = 'checking' | 'ok' | 'off';

export default function App() {
  const initialLang = readStored<Lang>(STORAGE_KEYS.lang, 'ko');
  return (
    <I18nProvider initialLang={initialLang}>
      <Shell />
    </I18nProvider>
  );
}

function Shell() {
  const { t, l, lang } = useI18n();
  const [mode, setMode] = usePersistentState<'3d' | 'list'>('space:mode', '3d');
  const [openId, setOpenId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const opened = useCallback(() => setOpenId(null), []);
  const [tab, setTab] = useState<TabKey>('rescue');
  const [selectedCrewId, setSelectedCrewId] = useState<string | null>(null);
  const [favorites, setFavorites] = usePersistentState<string[]>(STORAGE_KEYS.favorites, []);
  const [mindGuard, setMindGuard] = usePersistentState<boolean>(STORAGE_KEYS.mindGuard, false);
  const [noticeOpen, setNoticeOpen] = useState(true);
  const [apiStatus, setApiStatus] = useState<ApiStatus>('checking');

  useEffect(() => {
    writeStored(STORAGE_KEYS.lang, lang);
  }, [lang]);

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal).then((health) => {
      setApiStatus(health?.ok ? 'ok' : 'off');
    });
    return () => controller.abort();
  }, []);

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const openCrew = (id: string) => {
    if (mode === '3d') setOpenId(id);
    else setSelectedCrewId(id);
    setTab('rescue');
  };

  const changeTab = (next: TabKey) => {
    setTab(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const apiLabel =
    apiStatus === 'ok' ? t('api.status.ok') : apiStatus === 'checking' ? t('api.status.checking') : t('api.status.off');

  const fail = (bad?: boolean) => {
    setFailed(Boolean(bad));
    setMode('list');
  };

  if (mode === '3d') {
    return (
      <div className="flex h-dvh flex-col overflow-hidden bg-paper text-ink">
        <AppHeader tab={tab} onTabChange={changeTab} mindGuard={mindGuard} onToggleMindGuard={() => setMindGuard(!mindGuard)} />
        <main className="flex min-h-0 flex-1 flex-col">
          <Suspense fallback={<p className="grid flex-1 place-items-center bg-[#3b5088] text-[17px] font-bold text-surface">{l(S.loading)}</p>}>
            {tab === 'compass' ? (
              <CompassSpace favorites={favorites} onOpenCrew={openCrew} onMap={() => changeTab('rescue')} onFail={() => fail(true)} />
            ) : (
            <SpaceScreen
              favorites={favorites}
              onToggleFavorite={toggleFavorite}
              mindGuard={mindGuard}
              openId={openId}
              onOpened={opened}
              onList={fail}
            />
            )}
          </Suspense>
        </main>
        <p className="bg-surface px-2 py-1.5 text-center text-[13px] tracking-tight text-ink-soft short:hidden">{l(S.npcNote)} {l(S.notAdvice)}</p>
        <div className="h-16 shrink-0 md:hidden" />
        <TabBar tab={tab} onTabChange={changeTab} />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      <AppHeader tab={tab} onTabChange={changeTab} mindGuard={mindGuard} onToggleMindGuard={() => setMindGuard(!mindGuard)} />

      <main className="mx-auto w-full max-w-[1240px] flex-1 px-3 pt-4 pb-6 sm:px-5 lg:pb-8">
        <div className={tab === 'rescue' && selectedCrewId ? 'hidden lg:block' : undefined}>
          <SampleNotice open={noticeOpen} onToggle={() => setNoticeOpen((prev) => !prev)} />
        </div>

        {tab === 'rescue' && !selectedCrewId && (
          <button type="button" data-testid="to-3d" onClick={() => setMode('3d')} className="mb-4 inline-flex min-h-11 items-center rounded-pill bg-accent px-5 text-[15px] font-bold text-accent-on">
            {l(S.to3d)}
          </button>
        )}
        {failed && tab === 'rescue' && <p className="mb-3 text-[14px] text-ink-soft">{l(S.noWebgl)}</p>}
        {tab === 'rescue' ? (
          <RescueScreen
            favorites={favorites}
            onToggleFavorite={toggleFavorite}
            mindGuard={mindGuard}
            selectedCrewId={selectedCrewId}
            onSelectCrew={setSelectedCrewId}
          />
        ) : (
          <CompassScreen favorites={favorites} onOpenCrew={openCrew} />
        )}
      </main>

      <footer className="mt-auto border-t border-line bg-surface/60 pb-24 md:pb-6">
        <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-1 px-4 py-5 sm:px-5">
          <p className="text-[13px] leading-relaxed text-ink-soft">{t('notice.footer')}</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-pill ${apiStatus === 'ok' ? 'bg-success' : apiStatus === 'checking' ? 'bg-accent-strong' : 'bg-line-strong'}`}
              />
              {apiLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{t('app.tagline')}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">v0.4.0</span>
          </p>
        </div>
      </footer>

      <TabBar tab={tab} onTabChange={changeTab} />
    </div>
  );
}

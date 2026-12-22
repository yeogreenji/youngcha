import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Clock3, Flag, HeartPulse, List, MessagesSquare, PackageOpen, Pencil, Radio, Search, Send, Shirt, Star, Trash2 } from 'lucide-react';
import type { ChatMessage, Crew } from '../../types';
import { crews as builtin, searchCrews } from '../../data/crews';
import { makeCrew, padCode, parseCode, seedOf, type CustomCrew } from '../../data/customCrews';
import { findUsStocks, type UsStock } from '../../api/client';
import { play } from '../../lib/sound';
import { useBackGuard } from '../../lib/useBackGuard';
import { messagesFor } from '../../data/messages';
import { SpaceEngine, type PlanetSpec, type PlanetSpot, type Spot } from '../../space/engine';
import { CAPES, SUITS, type HeroLook, type Role } from '../../space/hero';
import { sessionOf } from '../../lib/marketHours';
import { floorOf } from '../../lib/elevator';
import { formatMoney, parseNumber } from '../../lib/format';
import { usePersistentState } from '../../lib/usePersistentState';
import { cn } from '../../lib/cn';
import { useI18n } from '../../i18n';
import { S } from '../../i18n/space';
import { CharacterAvatar } from '../ui/CharacterAvatar';
import { FloorBadgeChip } from '../ui/FloorBadgeChip';
import { ElevatorCalculator } from '../rescue/ElevatorCalculator';
import { MicButton, Sheet, SoundButton, bigBtn, field, fontsFor, plainBtn, primaryBtn } from './parts';

type View = 'map' | 'planet' | 'base' | 'hero';
type SheetKey = 'create' | 'checkin' | 'reason' | 'elevator' | 'satellite' | 'flag' | null;
/** 구조한 동료 이름 */
const MATES = ['버팀이', '콩이', '두리', '보리', '하늘', '모찌', '단비', '초코', '누리', '봄이', '산들', '별이'];
/** 몇 명 구하면 열리는 우주복 */
const EXTRA_SUITS: [string, number][] = [['#3f5277', 3], ['#f6f1e7', 6], ['#c8493c', 10]];
const BEAT = 640;
type Mood = 'hold' | 'shaky' | 'calm';
interface Reason { id: string; text: string; made: string; opens: string; open: boolean }

const MOODS: { key: Mood; color: string }[] = [
  { key: 'hold', color: '#f2bf4e' },
  { key: 'shaky', color: '#ee7443' },
  { key: 'calm', color: '#7fb566' },
];
const DEFAULT_LOOK: HeroLook = { suit: SUITS[0], cape: CAPES[1], role: 'pilot', skin: '#ffdcbc', hair: '#3a2a22' };
const day = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(d);
const fill = (text: string, vars: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));

const specOf = (c: Crew): PlanetSpec => ({
  id: c.id,
  market: c.market,
  tone: c.tone,
  seed: seedOf(c.ticker) % 99991,
  floors: c.refPrice / c.floorUnit,
  founder: 'founder' in c ? (c as CustomCrew).founder : null,
  crowd: !('custom' in c),
});

export default function SpaceScreen({ mindGuard, openId, onOpened, onList, favorites, onToggleFavorite }: { favorites: string[]; onToggleFavorite: (id: string) => void; mindGuard: boolean; openId: string | null; onOpened: () => void; onList: (failed?: boolean) => void }) {
  const { l } = useI18n();
  const [, setReady] = useState(false);
  const [custom, setCustom] = usePersistentState<CustomCrew[]>('space:crews', []);
  const [look, setLook] = usePersistentState<HeroLook>('space:hero', DEFAULT_LOOK);
  const [visited, setVisited] = usePersistentState<string[]>('space:visited', []);
  const [checkins, setCheckins] = usePersistentState<Record<string, Mood>>('space:checkins', {});
  const [reasons, setReasons] = usePersistentState<Record<string, Reason[]>>('space:reasons', {});
  const [avg, setAvg] = usePersistentState<Record<string, string>>('space:avg', {});
  const [hinted, setHinted] = usePersistentState<boolean>('space:hinted', false);
  const [rescues, setRescues] = usePersistentState<number>('space:rescues', 0);

  const all = useMemo<Crew[]>(() => [...builtin, ...custom], [custom]);
  const [view, setView] = useState<View>('map');
  const [crewId, setCrewId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetKey>(null);
  const [code, setCode] = useState<{ code: string; market: 'KR' | 'US'; name?: string } | null>(null);
  const [us, setUs] = useState<{ q: string; items: UsStock[] | null } | null>(null);
  const [good, setGood] = useState(0);
  const beat0 = useRef(0);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [beat, setBeat] = useState(0);
  const [busy, setBusy] = useState(false);
  const [fade, setFade] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<SpaceEngine | null>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const crew = all.find((c) => c.id === crewId) ?? null;
  const today = day();

  const handlers = useRef({ planet: (_: string) => {}, spot: (_: Spot) => {}, rescued: () => {} });
  handlers.current.planet = (id) => {
    if (busy) return;
    setSearching(false);
    setPicked(id);
  };
  handlers.current.spot = (spot) => goSpot(spot);
  handlers.current.rescued = () => {
    setRescues((n) => n + 1);
    const n = rescues + 1;
    play('rescue');
    const open = EXTRA_SUITS.some(([, need]) => need === n);
    setToast(fill(l(S.rescuedNew), { who: MATES[rescues % MATES.length], n }) + (open ? `. ${l(S.unlock)}` : ''));
    window.setTimeout(() => engine.current?.setMate(n), 2500);
  };

  useEffect(() => {
    if (!canvas.current) return;
    try {
      engine.current = new SpaceEngine(canvas.current, look, {
        onPlanet: (id) => handlers.current.planet(id),
        onSpot: (spot) => handlers.current.spot(spot),
        onProgress: (r) => {
          if (bar.current) bar.current.style.transform = `scaleX(${r})`;
        },
        onRescued: () => handlers.current.rescued(),
      });
      setReady(true);
      if (canvas.current) (canvas.current as HTMLCanvasElement & { stats?: () => unknown }).stats = () => engine.current?.stats();
    } catch {
      onList(true);
      return;
    }
    return () => {
      engine.current?.dispose();
      engine.current = null;
    };
    // 엔진은 한 번만 만듭니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => engine.current?.setPlanets(all.map(specOf)), [all]);
  useEffect(() => engine.current?.setHero(look), [look]);
  useEffect(() => {
    const m = MOODS.find((x) => x.key === checkins[today]);
    engine.current?.setMood(m?.color ?? null);
  }, [checkins, today]);
  useEffect(() => engine.current?.refreshLabels());
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const myRatio = useCallback(
    (c: Crew) => {
      const v = parseNumber(avg[c.id] ?? '');
      if (v === null || v <= 0 || mindGuard) return null;
      return floorOf(v, c.floorUnit) / Math.max(1, (c.refPrice / c.floorUnit) * 1.3);
    },
    [avg, mindGuard],
  );
  useEffect(() => {
    if (view === 'planet' && crew) engine.current?.setMyFloor(myRatio(crew));
  }, [view, crew, myRatio]);
  useEffect(() => {
    if (view === 'planet' && crew) engine.current?.setReasons((reasons[crew.id] ?? []).length);
  }, [view, crew, reasons]);

  const monthCount = Object.keys(checkins).filter((d) => d.startsWith(today.slice(0, 7))).length;
  useEffect(() => {
    if (view === 'planet') engine.current?.setGarden(monthCount);
  }, [view, crewId, monthCount]);

  const swap = async (fn: () => void, text = '') => {
    setFade(true);
    await fontsFor(text);
    window.setTimeout(() => {
      fn();
      window.setTimeout(() => setFade(false), 90);
    }, 260);
  };
  const remember = (id: string) => setVisited((v) => (v.includes(id) ? v : [...v, id]));

  const landOn = (c: Crew, founding = false) => {
    const e = engine.current;
    if (!e) return;
    setPicked(null);
    setBusy(true);
    play('fly');
    void fontsFor(l(c.name) + ('founder' in c ? (c as CustomCrew).founder : ''));
    e.flyTo(c.id, () =>
      swap(() => {
        setCrewId(c.id);
        setView('planet');
        e.setNight(sessionOf(c.market) === 'closed');
        e.land(specOf(c), {
          founding,
          onReady: () => {
            setBusy(false);
            if (founding) setToast(fill(l(S.founded), { name: l(c.name) }));
          },
        });
        e.setReasons((reasons[c.id] ?? []).length);
        e.setMyFloor(myRatio(c));
        e.setMate(rescues);
        e.setGarden(monthCount);
        play('pop');
        if (!hinted) {
          setHinted(true);
          if (!founding) setToast(l(S.spinHint));
        }
        remember(c.id);
      }),
    );
  };
  const toBase = (c: Crew) => {
    setPicked(null);
    setSheet(null);
    setPulling(false);
    swap(() => {
      setCrewId(c.id);
      setView('base');
      engine.current?.enterBase(specOf(c), l(c.name), c.ticker);
      remember(c.id);
    }, l(c.name) + c.ticker);
  };
  const toMap = () => {
    setSheet(null);
    setPulling(false);
    swap(() => {
      setView('map');
      setCrewId(null);
      engine.current?.showMap();
    });
  };
  const toPlanet = () => {
    if (!crew) return;
    swap(() => {
      setView('planet');
      engine.current?.setNight(sessionOf(crew.market) === 'closed');
      engine.current?.land(specOf(crew), { founding: false });
      engine.current?.setReasons((reasons[crew.id] ?? []).length);
      engine.current?.setMyFloor(myRatio(crew));
      engine.current?.setMate(rescues);
      engine.current?.setGarden(monthCount);
    }, l(crew.name));
  };
  function goSpot(any: Spot) {
    const spot = any as PlanetSpot;
    if (!crew || busy) return;
    const e = engine.current!;
    setSheet(null);
    play('tap');
    if (spot === 'rope') {
      setPulling(true);
      setGood(0);
      beat0.current = performance.now();
      e.startPull();
    } else if (spot === 'base') e.goSpot('base', () => toBase(crew));
    else if (spot === 'rocket') e.goSpot('rocket', toMap);
    else if (spot === 'garden') e.goSpot('garden', () => setSheet('checkin'));
    else if (spot === 'snack')
      e.goSpot('snack', () => {
        e.treat();
        play('snack');
        setToast(l(S.snackDone));
      });
    else e.goSpot(spot, () => setSheet(spot));
  }
  const stopPull = () => {
    setPulling(false);
    engine.current?.stopPull();
  };
  const heave = () => {
    const off = (performance.now() - beat0.current) % BEAT;
    const hit = off < 150 || off > BEAT - 130;
    engine.current?.pull(hit ? 0.085 : 0.042);
    play(hit ? 'perfect' : 'heave');
    setGood((g) => (hit ? g + 1 : 0));
    setBeat((b) => b + 1);
    navigator.vibrate?.(12);
  };

  // 나침반 탭에서 구조대를 열었을 때
  useEffect(() => {
    if (!openId) return;
    const c = all.find((x) => x.id === openId);
    if (c) toBase(c);
    onOpened();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);

  // 폰 뒤로 가기: 창 → 통신실 → 행성 → 지도 순서로 돌아갑니다.
  useBackGuard(view !== 'map' || Boolean(sheet) || Boolean(picked), () => {
    if (pulling) {
      stopPull();
      return true;
    }
    if (sheet || picked) {
      setSheet(null);
      setPicked(null);
      return view !== 'map';
    }
    if (view === 'base') {
      toPlanet();
      return true;
    }
    if (view === 'planet') toMap();
    else if (view === 'hero') {
      setView('map');
      engine.current?.showMap();
    }
    return false;
  });

  // ── 검색 ────────────────────────────────────────────────────────────
  const q = padCode(query.trim());
  const found = useMemo(() => (q ? searchCrews(q, 'ALL', all) : []), [q, all]);
  const parsed = parseCode(q);
  // 이름이 맞는 행성이 있으면 새로 만들기보다 먼저 연결합니다.
  const low = q.toLowerCase();
  const exact =
    all.find((c) => c.ticker.toLowerCase() === low) ??
    all.find((c) => [...c.aliases, c.name.ko, c.name.en].some((a) => a.toLowerCase() === low)) ??
    (low.length >= 3 ? found.find((c) => [...c.aliases, c.name.ko, c.name.en].some((a) => a.toLowerCase().startsWith(low))) : undefined);
  const askUs = /^[a-z][a-z .&-]*$/i.test(q);
  useEffect(() => {
    if (!askUs) return setUs(null);
    const stop = new AbortController();
    const t = window.setTimeout(() => findUsStocks(q, stop.signal).then((items) => !stop.signal.aborted && setUs({ q, items })), 260);
    return () => {
      window.clearTimeout(t);
      stop.abort();
    };
  }, [q, askUs]);
  const usReady = us?.q === q ? us.items : undefined;
  const usItems = (usReady ?? []).filter((u) => !all.some((c) => c.ticker === u.ticker));
  /** 직접 만들기를 보여 줄지: 한국 번호이거나, 미국 목록을 불러올 수 없을 때만 */
  const manual = parsed && !exact && (parsed.market === 'KR' || usReady === null) ? parsed : null;
  const pick = (c: Crew) => {
    setQuery('');
    setSearching(false);
    (document.activeElement as HTMLElement | null)?.blur();
    if (view === 'map') setPicked(c.id);
  };
  const startCreate = (target: { code: string; market: 'KR' | 'US'; name?: string }) => {
    (document.activeElement as HTMLElement | null)?.blur();
    setCode(target);
    setSearching(false);
    setPicked(null);
    setSheet('create');
  };
  const submit = () => {
    if (exact) {
      pick(exact);
      if (!visited.includes(exact.id)) landOn(exact);
    } else if (usItems[0]) startCreate({ code: usItems[0].ticker, market: 'US', name: usItems[0].name });
    else if (manual) startCreate(manual);
    else if (found[0]) pick(found[0]);
  };

  const pickedCrew = all.find((c) => c.id === picked) ?? null;
  const session = crew ? sessionOf(crew.market) : 'closed';
  const pill = 'rounded-pill bg-surface text-ink shadow-card';

  return (
    <section className="sp-root relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#3b5088] md:flex-row" data-testid="space" data-view={view} data-busy={busy || fade}>
      <div className={cn('relative min-h-0 min-w-0', view === 'base' ? 'h-[38%] shrink-0 md:h-auto md:flex-1' : 'flex-1')}>
        <canvas ref={canvas} className="absolute inset-0 block h-full w-full touch-none" aria-label={l(S.npcNote)} />

        {/* 위치를 따라다니는 이름표 */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {view === 'map' &&
            all.map((c) => (
              <button
                key={c.id}
                ref={(el) => engine.current?.registerLabel(`p:${c.id}`, el) ?? undefined}
                type="button"
                data-testid={`planet-${c.ticker}`}
                onClick={() => handlers.current.planet(c.id)}
                className="sp-label pointer-events-auto flex min-h-11 flex-col items-center justify-center rounded-[16px] bg-surface/95 px-3 py-1 leading-tight shadow-card"
              >
                <span className="max-w-[9.5rem] truncate text-[16px] text-ink">{l(c.name)}</span>
                <span className="text-[14px] text-ink-soft">{c.ticker}</span>
              </button>
            ))}
          {view === 'planet' && (
            <span ref={(el) => engine.current?.registerLabel('s:me', el) ?? undefined} className="sp-label rounded-pill bg-accent px-2.5 py-0.5 text-[14px] font-extrabold text-accent-on">
              {l(S.me)}
            </span>
          )}
          {view === 'planet' &&
            (['rope', 'base', 'reason', 'elevator', 'satellite', 'snack', 'garden', 'rocket'] as const).map((k) => (
              <button
                key={k}
                ref={(el) => engine.current?.registerLabel(`s:${k}`, el) ?? undefined}
                type="button"
                data-testid={`spot-${k}`}
                onClick={() => goSpot(k)}
                className={cn('sp-label pointer-events-auto min-h-9 rounded-pill bg-surface/95 px-3 text-[14px] font-bold text-ink shadow-card', (busy || sheet) && 'opacity-0')}
              >
                {l(S[k])}
              </button>
            ))}
        </div>

        {/* 지도 화면 위쪽: 종목번호 */}
        {view === 'map' && (
          <div className="absolute inset-x-3 top-3 z-10 mx-auto max-w-[460px]">
            <form
              className="flex items-center gap-1 rounded-pill bg-surface p-1.5 pl-4 shadow-lift"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <Search className="size-5 shrink-0 text-ink-muted" aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearching(true);
                  setPicked(null);
                }}
                onFocus={() => setSearching(true)}
                data-testid="space-code"
                aria-label={l(S.search)}
                placeholder={l(S.search)}
                autoComplete="off"
                autoCapitalize="characters"
                enterKeyHint="go"
                className="min-w-0 flex-1 bg-transparent px-1.5 text-[16px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-muted"
              />
              <MicButton
                onText={(text) => {
                  setQuery(text.replace(/[\s.]/g, ''));
                  setSearching(true);
                }}
              />
              <button type="submit" disabled={!q} data-testid="space-go" className="min-h-11 shrink-0 rounded-pill bg-accent px-5 text-[16px] font-extrabold text-accent-on disabled:opacity-45">
                {l(S.go)}
              </button>
            </form>

            {searching && q && (
              <div className="mt-2 overflow-hidden rounded-[22px] bg-surface p-2 shadow-lift">
                {found.slice(0, 4).map((c) => (
                  <button key={c.id} type="button" onClick={() => pick(c)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-[16px] px-3 text-left hover:bg-surface-2">
                    <span className="truncate text-[16px] font-bold">{l(c.name)}</span>
                    <span className="text-[14px] text-ink-soft">{c.ticker}</span>
                  </button>
                ))}
                {usItems.map((u) => (
                  <button key={u.ticker} type="button" data-testid={`us-${u.ticker}`} onClick={() => startCreate({ code: u.ticker, market: 'US', name: u.name })} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-[16px] px-3 text-left hover:bg-surface-2">
                    <span className="truncate">{u.name}</span>
                    <span className="flex shrink-0 items-center gap-2 text-[14px] text-ink-soft">
                      {u.ticker}
                      <span className="rounded-pill bg-accent-soft px-2 py-0.5 text-[13px] text-accent-ink">{l(S.newPlanet)}</span>
                    </span>
                  </button>
                ))}
                {askUs && usReady === undefined && !found.length && <p className="p-3 text-[15px] text-ink-soft">{l(S.checking)}</p>}
                {parsed?.market === 'US' && usReady && !usReady.length && !found.length && (
                  <p className="p-3 text-[15px] text-ink-soft" data-testid="space-unlisted">{l(S.notListed)}</p>
                )}
                {manual && (
                  <div className="p-3" data-testid="space-unknown">
                    <p className="sp-title text-[19px]">{l(S.notFound)}</p>
                    <p className="mt-0.5 text-[15px] text-ink-soft">{fill(l(S.notFoundBody), { code: manual.code })}</p>
                    <button type="button" onClick={() => startCreate(manual)} data-testid="space-found" className={cn(primaryBtn, 'mt-3 w-full')}>
                      <Flag className="size-5" aria-hidden="true" />
                      {l(S.notFoundCta)}
                    </button>
                  </div>
                )}
                {!found.length && !parsed && !askUs && <p className="p-3 text-[15px] leading-relaxed text-ink-soft">{l(S.noMatch)}</p>}
              </div>
            )}
          </div>
        )}

        {/* 지도 화면 아래쪽 */}
        {view === 'map' && !pickedCrew && !sheet && !busy && (
          <div className="absolute inset-x-3 bottom-3 z-10 flex justify-center gap-2 md:justify-end">
            <button
              type="button"
              data-testid="space-dress"
              onClick={() => {
                setView('hero');
                engine.current?.showHero();
              }}
              className={cn(bigBtn, 'bg-surface text-ink shadow-lift')}
            >
              <Shirt className="size-5" aria-hidden="true" />
              {l(S.dress)}
            </button>
            <button type="button" data-testid="space-list" onClick={() => onList()} className={cn(bigBtn, 'bg-surface text-ink shadow-lift')}>
              <List className="size-5" aria-hidden="true" />
              {l(S.list)}
            </button>
          </div>
        )}
        {view === 'map' && pickedCrew && !busy && (
          <Sheet title={l(pickedCrew.name)} onClose={() => setPicked(null)} testId="planet-card">
            <p className="-mt-2 text-[15px] text-ink-soft">
              {pickedCrew.ticker}, {l(S[sessionOf(pickedCrew.market)])}
            </p>
            <div className="mt-4 grid gap-2">
              {visited.includes(pickedCrew.id) && (
                <button type="button" onClick={() => toBase(pickedCrew)} data-testid="go-direct" className={primaryBtn}>
                  <MessagesSquare className="size-5" aria-hidden="true" />
                  {l(S.direct)}
                </button>
              )}
              <button type="button" onClick={() => landOn(pickedCrew)} data-testid="go-land" className={visited.includes(pickedCrew.id) ? plainBtn : primaryBtn}>
                {l(S.land)}
              </button>
              <button type="button" aria-pressed={favorites.includes(pickedCrew.id)} onClick={() => (play('pop'), onToggleFavorite(pickedCrew.id))} data-testid="card-star" className={plainBtn}>
                <Star className="size-5" fill={favorites.includes(pickedCrew.id) ? 'currentColor' : 'none'} aria-hidden="true" />
                {l(favorites.includes(pickedCrew.id) ? S.unstar : S.star)}
              </button>
            </div>
            {'custom' in pickedCrew && (
              <ManagePlanet
                key={pickedCrew.id}
                name={l(pickedCrew.name)}
                onRename={(name) => setCustom((p) => p.map((c) => (c.id === pickedCrew.id ? { ...c, name: { ko: name, en: name }, aliases: [c.ticker, name] } : c)))}
                onDelete={() => {
                  setPicked(null);
                  setCustom((p) => p.filter((c) => c.id !== pickedCrew.id));
                  if (favorites.includes(pickedCrew.id)) onToggleFavorite(pickedCrew.id);
                }}
              />
            )}
          </Sheet>
        )}

        {/* 행성·통신실 위쪽 */}
        {(view === 'planet' || view === 'base') && crew && !pulling && (
          <div className="absolute inset-x-3 top-3 z-10 flex items-start gap-2">
            <button type="button" onClick={view === 'base' ? toPlanet : toMap} data-testid="space-back" className={cn(pill, 'inline-flex min-h-11 items-center gap-1.5 px-4 text-[15px] font-bold')}>
              <ArrowLeft className="size-5" aria-hidden="true" />
              {l(view === 'base' ? S.toPlanet : S.leave)}
            </button>
            {view === 'planet' && (
              <div className={cn(pill, 'ml-auto min-w-0 rounded-[18px] px-4 py-2 text-right')} title={l(S.hoursNote)}>
                <p className="truncate text-[16px] leading-tight font-extrabold">{l(crew.name)}</p>
                <p className="flex items-center justify-end gap-1 text-[13px] text-ink-soft">
                  <Clock3 className="size-3.5" aria-hidden="true" />
                  {l(S[session])}
                </p>
              </div>
            )}
          </div>
        )}

        {view === 'planet' && !pulling && !sheet && !busy && (
          <>
            <button type="button" aria-label={l(S.turnL)} data-testid="turn-left" onClick={() => engine.current?.rotate(-1.05)} className="absolute top-[70px] left-3 z-10 grid size-11 place-items-center rounded-pill bg-surface/90 text-ink shadow-card">
              <ChevronLeft className="size-6" aria-hidden="true" />
            </button>
            <button type="button" aria-label={l(S.turnR)} data-testid="turn-right" onClick={() => engine.current?.rotate(1.05)} className="absolute top-[70px] left-16 z-10 grid size-11 place-items-center rounded-pill bg-surface/90 text-ink shadow-card">
              <ChevronRight className="size-6" aria-hidden="true" />
            </button>
          </>
        )}
        {(view === 'map' || (view === 'planet' && !pulling)) && !sheet && !pickedCrew && <SoundButton className={cn('absolute right-3 z-10', view === 'map' ? 'top-[76px]' : 'top-[78px]')} />}

        {/* 행성 아래쪽 버튼 */}
        {view === 'planet' && crew && !pulling && !sheet && !busy && (
          <div className="absolute inset-x-3 bottom-3 z-10 mx-auto grid max-w-[460px] grid-cols-[1.25fr_1fr_1fr_1fr] gap-2 short:right-3 short:left-auto short:mx-0 short:w-[250px] short:grid-cols-2">
            <button type="button" onClick={() => goSpot('rope')} data-testid="act-rope" className="min-h-16 rounded-[20px] bg-accent text-[23px] text-accent-on shadow-lift active:scale-95">
              {l(S.pull1)}
              {l(S.pull2)}!
            </button>
            {([
              ['base', S.base, Radio, () => goSpot('base')],
              ['checkin', S.checkin, HeartPulse, () => setSheet('checkin')],
              ['reason', S.reason, PackageOpen, () => goSpot('reason')],
            ] as const).map(([key, label, Icon, run]) => (
              <button key={key} type="button" onClick={run} data-testid={`act-${key}`} className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-[20px] bg-surface text-[15px] text-ink shadow-lift active:scale-95">
                <Icon className="size-5" aria-hidden="true" />
                {l(label)}
              </button>
            ))}
          </div>
        )}

        {/* 영차 밧줄 */}
        {pulling && (
          <div className="absolute inset-x-3 bottom-3 z-10 mx-auto max-w-[460px] rounded-[26px] bg-surface p-4 shadow-lift sm:right-4 sm:bottom-4 sm:left-auto sm:w-[330px] short:p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[17px] font-extrabold">{l(S.pullTitle)}</p>
              <button type="button" onClick={stopPull} data-testid="pull-stop" className="min-h-11 shrink-0 px-2 text-[15px] font-bold text-ink-soft">
                {l(S.stop)}
              </button>
            </div>
            <div className="mt-1 h-3.5 overflow-hidden rounded-pill bg-line">
              <span ref={bar} data-testid="pull-bar" className="block h-full origin-left rounded-pill bg-accent" style={{ transform: 'scaleX(0)' }} />
            </div>
            <button type="button" onPointerDown={heave} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && heave()} data-testid="pull" className="sp-beat mt-3 min-h-24 w-full touch-manipulation rounded-[24px] bg-accent text-[44px] leading-none font-black text-accent-on select-none active:scale-[0.96]">
              {l(beat % 2 ? S.pull2 : S.pull1)}!
            </button>
            <p className={cn('mt-2 text-center text-[15px]', good ? 'text-accent-ink' : 'text-ink-soft')} data-testid="beat-note">{good ? `${l(S.perfect)} ×${good}` : l(S.beatHint)}</p>
          </div>
        )}

        {view === 'hero' && (
          <Wardrobe
            look={look}
            rescues={rescues}
            onChange={setLook}
            onClose={() => {
              setView('map');
              engine.current?.showMap();
            }}
          />
        )}
        {sheet === 'create' && code && (
          <CreateSheet
            code={code}
            onClose={() => setSheet(null)}
            onCreate={(c) => {
              setCustom((prev) => [...prev.filter((x) => x.id !== c.id), c]);
              setSheet(null);
              setQuery('');
              setBusy(true);
              window.setTimeout(() => landOn(c, true), 350);
            }}
          />
        )}
        {sheet === 'checkin' && (
          <Sheet title={l(S.checkinTitle)} onClose={() => setSheet(null)} testId="sheet-checkin">
            <div className="grid grid-cols-3 gap-2">
              {MOODS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  data-testid={`mood-${m.key}`}
                  aria-pressed={checkins[today] === m.key}
                  onClick={() => setCheckins((prev) => ({ ...prev, [today]: m.key }))}
                  className={cn('flex min-h-24 flex-col items-center justify-center gap-2 rounded-[22px] text-[16px] font-bold', checkins[today] === m.key ? 'bg-primary text-surface' : 'bg-surface-2 text-ink')}
                >
                  <span aria-hidden="true" className="size-8 rounded-pill" style={{ background: m.color }} />
                  {l(S[m.key])}
                </button>
              ))}
            </div>
            {checkins[today] && (
              <p className="mt-3 text-[15px] leading-relaxed text-ink-soft" data-testid="checkin-done">
                {fill(l(S.checkinDone), { n: Object.keys(checkins).filter((d) => d.startsWith(today.slice(0, 7))).length })}
              </p>
            )}
          </Sheet>
        )}
        {sheet === 'reason' && crew && (
          <ReasonSheet
            items={reasons[crew.id] ?? []}
            onChange={(items) => setReasons((prev) => ({ ...prev, [crew.id]: items }))}
            onClose={() => setSheet(null)}
          />
        )}
        {sheet === 'elevator' && crew && (
          <ElevatorSheet crew={crew} mindGuard={mindGuard} value={avg[crew.id] ?? ''} onChange={(v) => setAvg((p) => ({ ...p, [crew.id]: v }))} onClose={() => setSheet(null)} />
        )}
        {sheet === 'satellite' && (
          <Sheet title={l(S.adTitle)} onClose={() => setSheet(null)}>
            <p className="text-[16px] leading-relaxed text-ink-soft">{l(S.adBody)}</p>
          </Sheet>
        )}
        {sheet === 'flag' && crew && (
          <Sheet title={l(crew.name)} onClose={() => setSheet(null)}>
            <p className="text-[16px] leading-relaxed text-ink-soft">{'founder' in crew ? fill(l(S.flagBody), { name: (crew as CustomCrew).founder }) : l(S.flagSample)}</p>
          </Sheet>
        )}

        {toast && (
          <p role="status" className="absolute inset-x-4 top-20 z-30 mx-auto w-fit rounded-pill bg-primary px-5 py-3 text-center text-[16px] font-bold text-surface shadow-lift" data-testid="space-toast">
            {toast}
          </p>
        )}
        <div aria-hidden="true" className={cn('pointer-events-none absolute inset-0 z-40 bg-[#3b5088] transition-opacity duration-200', fade ? 'opacity-100' : 'opacity-0')} />
      </div>

      {view === 'base' && crew && <Comms key={crew.id} crew={crew} mindGuard={mindGuard} onSent={() => engine.current?.say()} />}
    </section>
  );
}

function Comms({ crew, mindGuard, onSent }: { crew: Crew; mindGuard: boolean; onSent: () => void }) {
  const { l, t } = useI18n();
  const [notes, setNotes] = usePersistentState<ChatMessage[]>(`notes:${crew.id}`, []);
  const [draft, setDraft] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const sample = useMemo(() => messagesFor(crew.id), [crew.id]);
  const list = [...sample, ...notes];
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [list.length]);
  const send = () => {
    const text = draft.trim();
    if (!text) return;
    const time = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
    setNotes((p) => [...p, { id: `note-${Date.now()}`, crewId: crew.id, author: t('chat.you'), character: 'rabbit', badge: { type: 'rookie' }, time, text: { ko: text, en: text }, kind: 'chat', localOnly: true }]);
    setDraft('');
    onSent();
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-surface text-ink md:w-[420px] md:flex-none" data-testid="comms">
      <div className="border-b border-line px-4 py-2.5">
        <p className="text-[18px] font-extrabold">
          {l(crew.name)} <span className="text-[14px] font-semibold text-ink-soft">{crew.ticker}</span>
        </p>
        <p className="text-[13.5px] text-ink-soft">{l(sample.length ? S.chatSample : S.chatLocal)}</p>
      </div>
      <div ref={box} className="yc-scroll min-h-0 flex-1 space-y-3.5 overflow-y-auto bg-surface-2 px-4 py-3" data-testid="comms-list">
        {!list.length && <p className="py-8 text-center text-[16px] text-ink-soft">{l(S.chatEmpty)}</p>}
        {list.map((m) =>
          m.kind === 'system' ? (
            <p key={m.id} className="text-center text-[13.5px] text-ink-soft">{l(m.text)}</p>
          ) : m.localOnly ? (
            <div key={m.id} className="flex justify-end">
              <p className="max-w-[82%] rounded-[20px] rounded-br-[6px] bg-primary px-4 py-2.5 text-[16px] leading-relaxed whitespace-pre-wrap text-surface">{l(m.text)}</p>
            </div>
          ) : (
            <div key={m.id} className="flex items-start gap-2">
              <CharacterAvatar character={m.character} size={38} />
              <div className="min-w-0 max-w-[82%]">
                <p className="mb-1 flex items-center gap-1.5 text-[14px] font-bold">
                  {m.author} <FloorBadgeChip badge={m.badge} mindGuard={mindGuard} size="md" />
                </p>
                <p className="rounded-[20px] rounded-tl-[6px] bg-surface px-4 py-2.5 text-[16px] leading-relaxed whitespace-pre-wrap">{l(m.text)}</p>
              </div>
            </div>
          ),
        )}
      </div>
      <form
        className="flex items-center gap-1.5 border-t border-line p-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input value={draft} onChange={(e) => setDraft(e.target.value)} data-testid="comms-input" aria-label={l(S.chatPh)} placeholder={l(S.chatPh)} className={cn(field, 'rounded-pill bg-surface-2')} />
        <MicButton onText={(text) => setDraft((d) => (d ? `${d} ${text}` : text))} />
        <button type="submit" disabled={!draft.trim()} aria-label={l(S.send)} data-testid="comms-send" className="grid size-12 shrink-0 place-items-center rounded-pill bg-accent text-accent-on disabled:opacity-45">
          <Send className="size-5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

function Wardrobe({ look, rescues, onChange, onClose }: { rescues: number; look: HeroLook; onChange: (l: HeroLook) => void; onClose: () => void }) {
  const { l } = useI18n();
  const swatch = (label: string, key: 'suit' | 'cape' | 'skin' | 'hair', colors: (string | null)[]) => (
    <div>
      <p className="mb-1.5 text-[15px] font-bold">{label}</p>
      <div className="flex flex-wrap gap-2">
        {colors.map((c, i) => (
          <button
            key={c ?? 'none'}
            type="button"
            aria-label={c ? `${label} ${i + 1}` : `${label} ${l(S.none)}`}
            aria-pressed={look[key] === c}
            data-testid={`${key}-${i}`}
            onClick={() => onChange({ ...look, [key]: c })}
            className={cn('grid size-11 place-items-center rounded-pill text-[13px] font-bold ring-offset-2 ring-offset-surface', look[key] === c ? 'ring-3 ring-primary' : 'ring-1 ring-line-strong')}
            style={{ background: c ?? undefined }}
          >
            {c ? null : l(S.none)}
          </button>
        ))}
      </div>
    </div>
  );
  const roles: Role[] = ['pilot', 'mechanic', 'comms', 'medic'];
  return (
    <Sheet title={l(S.shop)} onClose={onClose} testId="sheet-shop">
      <div className="space-y-4">
        {swatch(l(S.suit), 'suit', [...SUITS, ...EXTRA_SUITS.filter(([, n]) => rescues >= n).map(([c]) => c)])}
        {EXTRA_SUITS.some(([, n]) => rescues < n) && (
          <p className="-mt-2 text-[14px] text-ink-soft">
            {l(S.suit)} +1: {fill(l(S.locked), { n: EXTRA_SUITS.find(([, n]) => rescues < n)![1] })}
          </p>
        )}
        {swatch(l(S.cape), 'cape', [null, ...CAPES])}
        <div>
          <p className="mb-1.5 text-[15px] font-bold">{l(S.role)}</p>
          <div className="grid grid-cols-4 gap-1.5">
            {roles.map((r) => (
              <button key={r} type="button" aria-pressed={look.role === r} data-testid={`role-${r}`} onClick={() => onChange({ ...look, role: r })} className={cn('min-h-11 rounded-[14px] text-[15px] font-bold', look.role === r ? 'bg-primary text-surface' : 'bg-surface-2 text-ink')}>
                {l(S[r])}
              </button>
            ))}
          </div>
        </div>
        {swatch(l(S.hair), 'hair', ['#3a2a22', '#6b4429', '#1f1c20', '#b9793a', '#d8d3cc'])}
        {swatch(l(S.skin), 'skin', ['#ffdcbc', '#f3c199', '#d99b6c', '#a86c48'])}
        <p className="text-[14px] leading-relaxed text-ink-soft">{l(S.shopNote)}</p>
      </div>
    </Sheet>
  );
}

function CreateSheet({ code, onClose, onCreate }: { code: { code: string; market: 'KR' | 'US'; name?: string }; onClose: () => void; onCreate: (c: CustomCrew) => void }) {
  const { l } = useI18n();
  const [name, setName] = useState((code.name ?? '').slice(0, 24));
  const [price, setPrice] = useState('');
  const [founder, setFounder] = useState('');
  const [err, setErr] = useState<'name' | 'price' | null>(null);
  return (
    <Sheet title={`${l(S.createTitle)} ${code.code}`} onClose={onClose} testId="sheet-create">
      <form
        className="space-y-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          const p = parseNumber(price);
          if (!name.trim()) return setErr('name');
          if (p === null || p <= 0) return setErr('price');
          onCreate(makeCrew(code.code, code.market, name.trim().slice(0, 24), p, founder.trim().slice(0, 8) || l(S.me)));
        }}
      >
        <label className="block text-[15px] font-bold">
          {l(S.name)}
          <span className="mt-1 flex items-center gap-1">
            <input value={name} maxLength={24} onChange={(e) => (setName(e.target.value), setErr(null))} data-testid="new-name" className={field} />
            <MicButton onText={setName} />
          </span>
          {err !== 'name' && <span className="mt-1 block text-[14px] font-normal text-ink-soft">{l(code.name ? S.officialName : S.krManual)}</span>}
          {err === 'name' && <span className="mt-1 block text-[14px] text-danger">{l(S.needName)}</span>}
        </label>
        <label className="block text-[15px] font-bold">
          {l(S.price)}, {code.market === 'KR' ? '원' : 'USD'}
          <input value={price} inputMode="decimal" onChange={(e) => (setPrice(e.target.value), setErr(null))} data-testid="new-price" className={cn(field, 'mt-1')} />
          <span className={cn('mt-1 block text-[14px] font-normal', err === 'price' ? 'text-danger' : 'text-ink-soft')}>{l(err === 'price' ? S.needPrice : S.priceHelp)}</span>
        </label>
        <label className="block text-[15px] font-bold">
          {l(S.founder)}
          <input value={founder} maxLength={8} onChange={(e) => setFounder(e.target.value)} data-testid="new-founder" className={cn(field, 'mt-1')} />
        </label>
        <p className="flex items-center justify-between text-[15px] text-ink-soft">
          {l(S.privateRoom)}
          <span className="rounded-pill bg-surface-2 px-3 py-1 text-[13px] font-bold">{l(S.soon)}</span>
        </p>
        <button type="submit" data-testid="new-submit" className={cn(primaryBtn, 'w-full')}>
          <Flag className="size-5" aria-hidden="true" />
          {l(S.create)}
        </button>
        <p className="text-[14px] leading-relaxed text-ink-soft">{l(S.createNote)}</p>
      </form>
    </Sheet>
  );
}

function ReasonSheet({ items, onChange, onClose }: { items: Reason[]; onChange: (items: Reason[]) => void; onClose: () => void }) {
  const { l } = useI18n();
  const [text, setText] = useState('');
  const [months, setMonths] = useState(3);
  const [err, setErr] = useState(false);
  const today = day();
  const bury = () => {
    if (!text.trim()) return setErr(true);
    const d = new Date();
    d.setMonth(d.getMonth() + months);
    onChange([{ id: String(Date.now()), text: text.trim(), made: today, opens: day(d), open: false }, ...items]);
    setText('');
  };
  return (
    <Sheet title={l(S.reasonTitle)} onClose={onClose} testId="sheet-reason">
      <p className="text-[15px] leading-relaxed text-ink-soft">{l(S.reasonBody)}</p>
      <div className="relative mt-3">
        <textarea value={text} rows={3} onChange={(e) => (setText(e.target.value), setErr(false))} data-testid="reason-text" aria-label={l(S.reasonPh)} placeholder={l(S.reasonPh)} className={cn(field, 'py-3 pr-12 leading-relaxed')} />
        <MicButton className="absolute right-1 bottom-2.5" onText={(v) => setText((p) => (p ? `${p} ${v}` : v))} />
      </div>
      {err && <p className="text-[14px] text-danger">{l(S.needReason)}</p>}
      <p className="mt-2 mb-1.5 text-[15px] font-bold">{l(S.reasonWhen)}</p>
      <div className="grid grid-cols-3 gap-1.5">
        {([[1, S.m1], [3, S.m3], [6, S.m6]] as const).map(([m, label]) => (
          <button key={m} type="button" aria-pressed={months === m} onClick={() => setMonths(m)} className={cn('min-h-11 rounded-[14px] text-[15px] font-bold', months === m ? 'bg-primary text-surface' : 'bg-surface-2')}>
            {l(label)}
          </button>
        ))}
      </div>
      <button type="button" onClick={bury} data-testid="reason-bury" className={cn(primaryBtn, 'mt-3 w-full')}>
        {l(S.bury)}
      </button>
      <ul className="mt-4 space-y-3">
        {items.map((r) => {
          const open = r.open || r.opens <= today;
          return (
            <li key={r.id} className="border-t border-line pt-3" data-testid="reason-item">
              {open ? (
                <>
                  <p className="text-[14px] text-ink-soft">{fill(l(S.opened), { date: r.made })}</p>
                  <p className="mt-1 text-[17px] leading-relaxed font-bold whitespace-pre-wrap">{r.text}</p>
                  <div className="mt-1 flex items-center justify-between">
                    <p className="text-[15px] text-ink-soft">{l(S.ask)}</p>
                    <button type="button" onClick={() => onChange(items.filter((x) => x.id !== r.id))} className="min-h-11 px-2 text-[14px] text-ink-soft underline">
                      {l(S.remove)}
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <p className="text-[16px] font-bold">{fill(l(S.opensOn), { date: r.opens })}</p>
                  <button type="button" data-testid="reason-open" onClick={() => onChange(items.map((x) => (x.id === r.id ? { ...x, open: true } : x)))} className="min-h-11 text-[15px] font-bold text-accent-ink underline underline-offset-4">
                    {l(S.openNow)}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-[14px] leading-relaxed text-ink-soft">{l(S.plus)}</p>
    </Sheet>
  );
}

function ElevatorSheet({ crew, mindGuard, value, onChange, onClose }: { crew: Crew; mindGuard: boolean; value: string; onChange: (v: string) => void; onClose: () => void }) {
  const { l, lang } = useI18n();
  const [calc, setCalc] = useState(false);
  const n = parseNumber(value);
  return (
    <Sheet title={l(S.elevator)} onClose={onClose} testId="sheet-elevator">
      {mindGuard ? (
        <p className="text-[16px]">{l(S.guard)}</p>
      ) : (
        <>
          <p className="text-[15px] text-ink-soft">{fill(l(S.unit), { unit: formatMoney(crew.floorUnit, crew.currency, lang) })}</p>
          <label className="mt-3 block text-[15px] font-bold">
            {l(S.myFloor)}
            <input value={value} inputMode="decimal" onChange={(e) => onChange(e.target.value)} data-testid="my-avg" className={cn(field, 'mt-1')} />
          </label>
          {n !== null && n > 0 && (
            <p className="mt-2 text-[17px] font-bold" data-testid="my-floor">
              {fill(l(S.myFloorHelp), { n: floorOf(n, crew.floorUnit) })}
            </p>
          )}
        </>
      )}
      <button type="button" onClick={() => setCalc((v) => !v)} aria-expanded={calc} className={cn(plainBtn, 'mt-4 w-full')}>
        {l(S.calc)}
      </button>
      {calc && (
        <div className="mt-3">
          <ElevatorCalculator crew={crew} mindGuard={mindGuard} />
        </div>
      )}
    </Sheet>
  );
}

function ManagePlanet({ name, onRename, onDelete }: { name: string; onRename: (name: string) => void; onDelete: () => void }) {
  const { l } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [sure, setSure] = useState(false);
  if (editing)
    return (
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) onRename(draft.trim().slice(0, 24));
          setEditing(false);
        }}
      >
        <input value={draft} maxLength={24} onChange={(e) => setDraft(e.target.value)} aria-label={l(S.name)} data-testid="rename-input" className={field} />
        <button type="submit" data-testid="rename-save" className={cn(plainBtn, 'shrink-0')}>{l(S.save)}</button>
      </form>
    );
  return (
    <div className="mt-2 flex justify-between text-[15px] text-ink-soft">
      <button type="button" onClick={() => setEditing(true)} data-testid="rename" className="inline-flex min-h-11 items-center gap-1.5">
        <Pencil className="size-4" aria-hidden="true" />
        {l(S.edit)}
      </button>
      <button type="button" onClick={() => (sure ? onDelete() : setSure(true))} data-testid="delete" className={cn('inline-flex min-h-11 items-center gap-1.5', sure && 'text-danger')}>
        <Trash2 className="size-4" aria-hidden="true" />
        {l(sure ? S.delSure : S.del)}
      </button>
    </div>
  );
}

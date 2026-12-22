import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { allCrews } from '../../data/crews';
import { FOMC_2027, FOMC_SOURCE } from '../../data/fomc';
import { SpaceEngine, type Spot, type StationSpot } from '../../space/engine';
import { SUITS, type HeroLook } from '../../space/hero';
import { sessionOf, type Session } from '../../lib/marketHours';
import { readStored } from '../../lib/storage';
import { usePersistentState } from '../../lib/usePersistentState';
import { useBackGuard } from '../../lib/useBackGuard';
import { play } from '../../lib/sound';
import { cn } from '../../lib/cn';
import { useI18n } from '../../i18n';
import { S } from '../../i18n/space';
import { MicButton, Sheet, SoundButton, bigBtn, field, fontsFor, plainBtn, primaryBtn } from './parts';

const SPOTS: StationSpot[] = ['telescope', 'signal', 'comet', 'post', 'school', 'stars'];
interface MyEvent { id: string; name: string; date: string }
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const daysTo = (date: string) => Math.round((Date.parse(date) - Date.parse(today())) / 86_400_000);
const fill = (text: string, v: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

/** 주식 나침반: 돌려 보는 우주 관측소 */
export default function CompassSpace({ favorites, onOpenCrew, onMap, onFail }: { favorites: string[]; onOpenCrew: (id: string) => void; onMap: () => void; onFail: () => void }) {
  const { l } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<SpaceEngine | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState<StationSpot | null>(null);
  const [mine, setMine] = usePersistentState<MyEvent[]>('space:events', []);
  const go = useRef<(s: Spot) => void>(() => {});
  go.current = (spot) => {
    play('tap');
    setOpen(null);
    engine.current?.goSpot(spot, () => setOpen(spot as StationSpot));
  };

  const events = useMemo(
    () =>
      [...FOMC_2027.map((date) => ({ id: date, name: '', date })), ...mine]
        .filter((e) => daysTo(e.date) >= 0)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [mine],
  );
  const stars = favorites.map((id) => allCrews().find((c) => c.id === id)).filter((c) => c !== undefined);

  useEffect(() => {
    let dead = false;
    void fontsFor('').then(() => {
      if (dead || !canvas.current) return;
      try {
        const look = readStored<HeroLook>('space:hero', { suit: SUITS[0], cape: '#3f62b0', role: 'pilot', skin: '#ffdcbc', hair: '#3a2a22' });
        const e = new SpaceEngine(canvas.current, look, { onPlanet: () => {}, onSpot: (s) => go.current(s), onProgress: () => {}, onRescued: () => {} });
        engine.current = e;
        e.setNight(sessionOf('KR') === 'closed' && sessionOf('US') === 'closed');
        e.land({ id: 'station', market: 'KR', tone: 'violet', seed: 4242, floors: 10, founder: null, crowd: false }, { founding: false, station: true });
        (canvas.current as HTMLCanvasElement & { stats?: () => unknown }).stats = () => e.stats();
        setReady(true);
      } catch {
        onFail();
      }
    });
    return () => {
      dead = true;
      engine.current?.dispose();
      engine.current = null;
    };
    // 엔진은 한 번만 만듭니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => engine.current?.refreshLabels());
  useEffect(() => engine.current?.setStars(stars.length), [stars.length, ready]);
  useEffect(() => engine.current?.setComets(events.slice(0, 5).map((e) => daysTo(e.date))), [events, ready]);
  useBackGuard(Boolean(open), () => {
    setOpen(null);
    return false;
  });

  return (
    <section className="sp-root relative min-h-0 flex-1 overflow-hidden bg-[#3b5088]" data-testid="station" data-ready={ready}>
      <canvas ref={canvas} className="absolute inset-0 block h-full w-full touch-none" aria-label={l(S.station)} />
      <h1 className="sp-title absolute top-3 left-3 z-10 rounded-pill bg-surface px-5 py-2.5 text-[19px] text-ink shadow-card">{l(S.station)}</h1>
      {!open && <SoundButton className="absolute top-3 right-3 z-10" />}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {SPOTS.map((k) => (
          <button
            key={k}
            ref={(el) => engine.current?.registerLabel(`s:${k}`, el) ?? undefined}
            type="button"
            data-testid={`spot-${k}`}
            onClick={() => go.current(k)}
            className={cn('sp-label pointer-events-auto min-h-11 rounded-pill bg-surface/95 px-4 text-[17px] text-ink shadow-card', open && 'opacity-0')}
          >
            {l(S[k])}
          </button>
        ))}
      </div>
      {ready && !open && (
        <>
          <button type="button" aria-label={l(S.turnL)} data-testid="turn-left" onClick={() => engine.current?.rotate(-1.05)} className="absolute bottom-4 left-4 z-10 grid size-14 place-items-center rounded-pill bg-surface text-ink shadow-lift">
            <ChevronLeft className="size-7" aria-hidden="true" />
          </button>
          <button type="button" aria-label={l(S.turnR)} data-testid="turn-right" onClick={() => engine.current?.rotate(1.05)} className="absolute right-4 bottom-4 z-10 grid size-14 place-items-center rounded-pill bg-surface text-ink shadow-lift">
            <ChevronRight className="size-7" aria-hidden="true" />
          </button>
          <p className="sp-title pointer-events-none absolute inset-x-20 bottom-6 z-10 mx-auto w-fit rounded-[18px] bg-primary px-4 py-2 text-center text-[15px] leading-snug text-surface">{l(S.spinHint)}</p>
        </>
      )}

      {open === 'telescope' && (
        <Sheet title={l(S.telescopeTitle)} onClose={() => setOpen(null)} testId="st-telescope">
          {([['KR', S.kr, S.krHours], ['US', S.us, S.usHours]] as const).map(([m, name, hours]) => {
            const now: Session = sessionOf(m);
            return (
              <div key={m} className="flex items-center gap-3 border-t border-line py-3.5 first:border-t-0">
                <span aria-hidden="true" className={cn('size-4 shrink-0 rounded-pill', now === 'closed' ? 'bg-line-strong' : 'bg-accent')} />
                <div>
                  <p className="sp-title text-[19px]">{l(name)}, {l(S[now])}</p>
                  <p className="text-[15px] text-ink-soft">{l(hours)}</p>
                </div>
              </div>
            );
          })}
          <p className="mt-1 text-[15px] leading-relaxed text-ink-soft">{l(S.hoursNote)} {l(S.indexNote)}</p>
        </Sheet>
      )}
      {open === 'signal' && <CheckLights onClose={() => setOpen(null)} />}
      {open === 'comet' && (
        <Sheet title={l(S.cometTitle)} onClose={() => setOpen(null)} testId="st-comet">
          <p className="-mt-1 text-[15px] text-ink-soft">{l(S.cometNote)}</p>
          <ul className="mt-2">
            {events.slice(0, 4).map((e) => (
              <li key={e.id} className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
                <span className="sp-title w-[4.6rem] shrink-0 text-[19px] text-accent-ink">D-{daysTo(e.date) || 'day'}</span>
                <span className="min-w-0 flex-1 text-[16px] leading-snug">
                  {e.name || l(S.fomc)}
                  <span className="block text-[14px] text-ink-soft">{e.date}</span>
                </span>
                {e.name && (
                  <button type="button" aria-label={`${e.name} ${l(S.remove)}`} onClick={() => setMine((p) => p.filter((x) => x.id !== e.id))} className="grid size-11 place-items-center text-ink-muted">
                    <X className="size-5" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="text-[14px] leading-relaxed text-ink-soft">
            {l(S.fomcNote)}{' '}
            <a href={FOMC_SOURCE} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{l(S.source)}</a>
          </p>
          <AddEvent onAdd={(e) => setMine((p) => [...p, e])} />
        </Sheet>
      )}
      {open === 'post' && (
        <Sheet title={l(S.postTitle)} onClose={() => setOpen(null)} testId="st-post">
          <p className="text-[16px] leading-relaxed text-ink-soft">{l(S.postNote)}</p>
          <div className="mt-4 grid gap-2">
            {([['https://dart.fss.or.kr/', S.dart], ['https://www.sec.gov/edgar/search/', S.edgar]] as const).map(([href, label]) => (
              <a key={href} href={href} target="_blank" rel="noopener noreferrer" className={cn(plainBtn, 'sp-title justify-between')}>
                {l(label)}
                <ArrowUpRight className="size-5" aria-hidden="true" />
              </a>
            ))}
          </div>
        </Sheet>
      )}
      {open === 'school' && <School onClose={() => setOpen(null)} />}
      {open === 'stars' && (
        <Sheet title={l(S.starsTitle)} onClose={() => setOpen(null)} testId="st-stars">
          {stars.length ? (
            <div className="grid gap-2">
              {stars.map((c) => (
                <button key={c.id} type="button" onClick={() => onOpenCrew(c.id)} className={cn(plainBtn, 'justify-between')}>
                  {l(c.name)} <span className="text-[14px] text-ink-soft">{c.ticker}</span>
                </button>
              ))}
            </div>
          ) : (
            <>
              <p className="text-[16px] leading-relaxed text-ink-soft">{l(S.starsEmpty)}</p>
              <button type="button" onClick={onMap} className={cn(primaryBtn, 'mt-4 w-full')}>{l(S.toMap)}</button>
            </>
          )}
        </Sheet>
      )}
    </section>
  );
}

function CheckLights({ onClose }: { onClose: () => void }) {
  const { l } = useI18n();
  const qs = [S.q1, S.q2, S.q3, S.q4, S.q5];
  const [a, setA] = useState<boolean[]>([]);
  const no = a.filter((x) => !x).length;
  const done = a.length === qs.length;
  return (
    <Sheet title={l(S.signalTitle)} onClose={onClose} testId="st-signal">
      <div className="flex gap-2" aria-hidden="true">
        {qs.map((_, i) => (
          <span key={i} className={cn('h-3 flex-1 rounded-pill', a[i] === undefined ? 'bg-line' : a[i] ? 'bg-[#7fb566]' : 'bg-accent')} />
        ))}
      </div>
      {done ? (
        <>
          <p className="sp-title mt-5 text-[21px] leading-snug" data-testid="signal-result">{no ? fill(l(S.lightWait), { n: no }) : l(S.lightGo)}</p>
          <button type="button" onClick={() => setA([])} className={cn(plainBtn, 'mt-5 w-full')}>{l(S.again)}</button>
        </>
      ) : (
        <>
          <p className="sp-title mt-5 min-h-[4.2rem] text-[22px] leading-snug">{l(qs[a.length])}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {[true, false].map((v) => (
              <button key={String(v)} type="button" data-testid={v ? 'yes' : 'no'} onClick={() => (play('pop'), setA((p) => [...p, v]))} className={cn(plainBtn, 'min-h-16 text-[20px]')}>
                {l(v ? S.yes : S.no)}
              </button>
            ))}
          </div>
        </>
      )}
      <p className="mt-4 text-[14px] leading-relaxed text-ink-soft">{l(S.signalNote)}</p>
    </Sheet>
  );
}

function School({ onClose }: { onClose: () => void }) {
  const { l, t } = useI18n();
  const pages = [
    [t('school.avg.title'), t('school.avg.body')],
    [t('school.report.title'), t('school.report.body')],
    [t('school.risk.title'), t('school.risk.body')],
  ];
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState<boolean | null>(null);
  return (
    <Sheet title={l(S.schoolTitle)} onClose={onClose} testId="st-school">
      {i < 3 ? (
        <>
          <p className="sp-title text-[21px]">{pages[i][0]}</p>
          <p className="mt-2 min-h-[8rem] text-[17px] leading-relaxed text-ink-soft">{pages[i][1]}</p>
        </>
      ) : (
        <>
          <p className="sp-title text-[20px] leading-snug">{l(S.quizQ)}</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {[true, false].map((v) => (
              <button key={String(v)} type="button" data-testid={v ? 'quiz-yes' : 'quiz-no'} onClick={() => (play(v ? 'heave' : 'perfect'), setAnswer(v))} className={cn(bigBtn, answer === v ? 'bg-primary text-surface' : 'bg-surface-2 text-ink')}>
                {l(v ? S.yes : S.no)}
              </button>
            ))}
          </div>
          <p className="mt-3 min-h-[3.4rem] text-[16px] leading-relaxed" role="status" data-testid="quiz-note">{answer === null ? '' : l(answer ? S.quizWrong : S.quizRight)}</p>
        </>
      )}
      <div className="mt-4 flex items-center justify-between">
        <button type="button" disabled={!i} onClick={() => setI(i - 1)} className={cn(plainBtn, 'disabled:opacity-40')}>{l(S.prev)}</button>
        <span className="text-[15px] text-ink-soft">{i + 1}/4</span>
        <button type="button" onClick={() => (i === 3 ? onClose() : setI(i + 1))} data-testid="school-next" className={primaryBtn}>{l(i === 3 ? S.close : i === 2 ? S.quizGo : S.next)}</button>
      </div>
    </Sheet>
  );
}

function AddEvent({ onAdd }: { onAdd: (e: MyEvent) => void }) {
  const { l } = useI18n();
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [err, setErr] = useState(false);
  return (
    <form
      className="mt-4 space-y-2 border-t border-line pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || !date || daysTo(date) < 0) return setErr(true);
        onAdd({ id: `e${Date.now()}`, name: name.trim(), date });
        play('pop');
        setName('');
        setDate('');
      }}
    >
      <p className="sp-title text-[17px]">{l(S.myEvent)}</p>
      <div className="flex gap-1">
        <input value={name} maxLength={24} onChange={(e) => (setName(e.target.value), setErr(false))} aria-label={l(S.myEvent)} placeholder={l(S.eventPh)} data-testid="event-name" className={field} />
        <MicButton onText={setName} />
      </div>
      <div className="flex gap-2">
        <input type="date" value={date} min={today()} onChange={(e) => (setDate(e.target.value), setErr(false))} aria-label={l(S.eventDate)} data-testid="event-date" className={field} />
        <button type="submit" data-testid="event-add" className={cn(plainBtn, 'shrink-0')}>{l(S.add)}</button>
      </div>
      {err && <p className="text-[14px] text-danger">{l(S.needEvent)}</p>}
    </form>
  );
}

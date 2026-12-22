import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { Mic, X } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useI18n } from '../../i18n';
import { S } from '../../i18n/space';
import { useSpeech } from '../../lib/useSpeech';

export const bigBtn =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-pill px-5 text-[16px] font-bold transition-transform active:scale-[0.97]';
export const primaryBtn = cn(bigBtn, 'bg-accent text-accent-on');
export const plainBtn = cn(bigBtn, 'bg-surface-2 text-ink');
export const field =
  'min-h-12 w-full rounded-md border border-line-strong bg-surface px-3.5 text-[16px] text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none';

export function Sheet({ title, onClose, children, testId }: { title: string; onClose: () => void; children: ReactNode; testId?: string }) {
  const { l } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    ref.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      data-testid={testId}
      className="sp-sheet yc-scroll absolute inset-x-0 bottom-0 z-20 max-h-[72%] overflow-y-auto rounded-t-[26px] bg-surface px-5 pt-4 pb-5 text-ink shadow-lift outline-none md:inset-x-auto md:right-5 md:bottom-5 md:max-h-[calc(100%-2.5rem)] md:w-[400px] md:rounded-[26px]"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[20px] font-extrabold tracking-tight">{title}</h2>
        <button type="button" onClick={onClose} aria-label={l(S.close)} className="-mr-2 grid size-11 place-items-center rounded-pill text-ink-soft hover:bg-surface-2">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      {children}
    </div>
  );
}

export function MicButton({ onText, className }: { onText: (text: string) => void; className?: string }) {
  const { l } = useI18n();
  const cb = useCallback((text: string) => onText(text), [onText]);
  const mic = useSpeech(cb);
  if (!mic.supported) return null;
  return (
    <button
      type="button"
      onClick={mic.toggle}
      aria-pressed={mic.on}
      aria-label={l(mic.on ? S.listening : S.mic)}
      className={cn('grid size-11 shrink-0 place-items-center rounded-pill', mic.on ? 'bg-accent text-accent-on' : 'text-ink-soft hover:bg-surface-2', className)}
    >
      <Mic className="size-5" aria-hidden="true" />
    </button>
  );
}

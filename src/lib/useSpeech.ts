import { useCallback, useRef, useState } from 'react';

interface Rec { lang: string; interimResults: boolean; onresult: (e: { results: { 0: { transcript: string } }[] }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void }
type Ctor = new () => Rec;

/** 브라우저 기본 음성 입력. 지원하지 않는 브라우저에서는 supported=false 라 버튼을 숨깁니다. */
export function useSpeech(onText: (text: string) => void) {
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  const rec = useRef<Rec | null>(null);
  const [on, setOn] = useState(false);
  const toggle = useCallback(() => {
    if (!Speech) return;
    if (rec.current) return rec.current.stop();
    const r = new Speech();
    r.lang = document.documentElement.lang === 'en' ? 'en-US' : 'ko-KR';
    r.interimResults = false;
    r.onresult = (e) => onText(e.results[0][0].transcript);
    r.onend = r.onerror = () => {
      rec.current = null;
      setOn(false);
    };
    rec.current = r;
    setOn(true);
    r.start();
  }, [Speech, onText]);
  return { supported: Boolean(Speech), on, toggle };
}

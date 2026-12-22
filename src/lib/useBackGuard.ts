import { useEffect, useRef } from 'react';

/**
 * 폰의 뒤로 가기로 한 단계씩 돌아오게 합니다.
 * deep 인 동안 방문 기록에 한 칸을 만들어 두고, 뒤로 가기가 눌리면 onBack 을 부릅니다.
 * onBack 이 true 를 돌려주면 아직 더 돌아갈 곳이 남았다는 뜻입니다.
 */
export function useBackGuard(deep: boolean, onBack: () => boolean) {
  const cb = useRef(onBack);
  cb.current = onBack;
  const skip = useRef(false);
  useEffect(() => {
    const has = Boolean((history.state as { yc?: boolean } | null)?.yc);
    if (deep && !has) history.pushState({ yc: true }, '');
    else if (!deep && has) {
      skip.current = true;
      history.back();
    }
  }, [deep]);
  useEffect(() => {
    const pop = () => {
      if (skip.current) {
        skip.current = false;
        return;
      }
      if (cb.current()) history.pushState({ yc: true }, '');
    };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
}

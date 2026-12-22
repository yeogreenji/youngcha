import type { CharacterId } from '../../types';
import { cn } from '../../lib/cn';
import { useI18n } from '../../i18n';
import type { DictKey } from '../../i18n/ko';

/** 네 가지 대원 변형: 우주복 색, 피부, 머리 */
const looks: Record<CharacterId, [string, string, string]> = {
  rabbit: ['#5b8fd6', '#ffdcbc', '#3a2a22'],
  bear: ['#f07f5a', '#f3c199', '#6b4429'],
  hamster: ['#f2bf4e', '#d99b6c', '#1f1c20'],
  cat: ['#7fb566', '#ffdcbc', '#b9793a'],
};
const nameKey: Record<CharacterId, DictKey> = { rabbit: 'char.rabbit', bear: 'char.bear', hamster: 'char.hamster', cat: 'char.cat' };

/** 꼬마 우주대원 얼굴. 3D 대원(src/space/hero.ts)과 같은 자체 디자인입니다. */
export function CharacterAvatar({ character, size = 36, className, decorative = true }: { character: CharacterId; size?: number; className?: string; decorative?: boolean }) {
  const { t } = useI18n();
  const [suit, skin, hair] = looks[character];
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : t(nameKey[character])}
      aria-hidden={decorative ? true : undefined}
      className={cn('shrink-0 rounded-pill', className)}
      style={{ background: '#cfdcf2' }}
    >
      <ellipse cx="24" cy="49" rx="13" ry="10" fill={suit} />
      <circle cx="6.5" cy="25" r="5" fill={suit} />
      <circle cx="41.5" cy="25" r="5" fill={suit} />
      <circle cx="24" cy="23" r="18.5" fill="#fbfaf7" />
      <circle cx="24" cy="25" r="13.5" fill={skin} />
      <path d="M11 22a13.5 13.5 0 0 1 26 0c-4-1-6-4-8-6-4 5-12 7-18 6Z" fill={hair} />
      <ellipse cx="18.6" cy="26" rx="1.9" ry="2.7" fill="#2f3344" />
      <ellipse cx="29.4" cy="26" rx="1.9" ry="2.7" fill="#2f3344" />
      <circle cx="15" cy="30.5" r="2" fill="#f2938a" />
      <circle cx="33" cy="30.5" r="2" fill="#f2938a" />
      <path d="M22 30.5q2 2 4 0" stroke="#a3443c" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

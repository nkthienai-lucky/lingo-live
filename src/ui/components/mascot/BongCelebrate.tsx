import { BongBase, bubblePath, INK, type BongProps } from './BongBase';

/**
 * Celebrating pose (pink) with confetti. Callers pass `animate` only when
 * `celebrationsEnabled !== false`; reduced motion is handled in CSS.
 */
export function BongCelebrate(props: BongProps) {
  return (
    <BongBase
      {...props}
      fill="var(--family-sound-bg)"
      body={bubblePath(16, 80)}
      behind={
        <>
          <rect
            x="8"
            y="8"
            width="6"
            height="6"
            fill="var(--accent-solid-bg)"
            transform="rotate(20 11 11)"
          />
          <rect
            x="104"
            y="14"
            width="6"
            height="6"
            fill="var(--accent-solid-bg)"
            transform="rotate(-15 107 17)"
          />
          <circle cx="98" cy="96" r="3.5" fill="#6D9BFF" />
          <circle cx="16" cy="90" r="3.5" fill="var(--highlight)" stroke={INK} strokeWidth={1.5} />
        </>
      }
    >
      <path d="M40 42q6-8 12 0M68 42q6-8 12 0" stroke={INK} strokeWidth={3.5} />
      <path d="M44 54q16 18 32 0z" fill={INK} />
      <path d="M52 60q8 5 16 0" fill="var(--accent-solid-bg)" />
    </BongBase>
  );
}

export default BongCelebrate;

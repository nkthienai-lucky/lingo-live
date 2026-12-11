import { BongBase, bubblePath, INK, type BongProps } from './BongBase';

/** Sleeping pose (grey cream) for empty states. The "z z" are strokes, not text nodes. */
export function BongSleep(props: BongProps) {
  return (
    <BongBase {...props} fill="var(--bg-canvas)" body={bubblePath(22, 82, 16)}>
      <path d="M40 50q6 4 12 0M68 50q6 4 12 0M54 64h12" stroke={INK} strokeWidth={3} />
      <path
        d="M90 7h9l-9 11h9M103 2h6l-6 7h6"
        stroke={INK}
        strokeWidth={2.5}
        strokeLinejoin="round"
      />
    </BongBase>
  );
}

export default BongSleep;

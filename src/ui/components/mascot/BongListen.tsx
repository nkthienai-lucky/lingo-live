import { BongBase, bubblePath, FIXED_INK, INK, type BongProps } from './BongBase';

/** Listening pose (mint): wide eyes and sound bars on both sides. */
export function BongListen(props: BongProps) {
  return (
    <BongBase {...props} fill="var(--family-talk-bg)" body={bubblePath(12, 78)}>
      <circle cx="46" cy="42" r="6" fill="#FFFFFF" stroke={INK} strokeWidth={3} />
      <circle cx="74" cy="42" r="6" fill="#FFFFFF" stroke={INK} strokeWidth={3} />
      <circle cx="47" cy="43" r="2.5" fill={FIXED_INK} />
      <circle cx="75" cy="43" r="2.5" fill={FIXED_INK} />
      <ellipse cx="60" cy="60" rx="5" ry="4" fill={INK} />
      <path d="M30 30v8M36 26v16M84 26v16M90 30v8" stroke={INK} strokeWidth={3} />
    </BongBase>
  );
}

export default BongListen;

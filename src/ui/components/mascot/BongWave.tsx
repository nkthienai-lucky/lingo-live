import { BongBase, bubblePath, FIXED_INK, INK, type BongProps } from './BongBase';

/** Greeting pose (yellow). The face uses fixed ink because the yellow stays light in dark theme. */
export function BongWave(props: BongProps) {
  return (
    <BongBase {...props} fill="var(--highlight)" body={bubblePath(12, 78)}>
      <circle cx="46" cy="40" r="5" fill={FIXED_INK} />
      <circle cx="74" cy="40" r="5" fill={FIXED_INK} />
      <path d="M46 54q14 12 28 0" stroke={FIXED_INK} strokeWidth={3.5} />
      <circle cx="36" cy="52" r="5" fill="#FF9B7A" opacity={0.7} />
      <circle cx="84" cy="52" r="5" fill="#FF9B7A" opacity={0.7} />
      <path d="M108 30l8-8M110 44h8" stroke={INK} strokeWidth={3} />
    </BongBase>
  );
}

export default BongWave;

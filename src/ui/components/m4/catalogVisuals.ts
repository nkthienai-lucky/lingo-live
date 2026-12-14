import {
  BriefcaseBusiness,
  Clapperboard,
  Coffee,
  Cpu,
  Handshake,
  HeartPulse,
  Plane,
  Presentation,
  Scale,
  School,
  ShoppingBasket,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { ModeFamily } from '../../../core/scoring/modeFamily';
import type { ExamPack, SpeakingDomainId } from '../../../core/storage/types';

/**
 * Visual identity of a speaking domain (`UX-1.7`, `SPEC-UX-01` §4.19): an icon plus a mode-family
 * colour pair. Colour is for recognition only and never carries state; text sits only on the
 * checked `--family-*-fg` / `--family-*-bg` pairs.
 */
export const DOMAIN_VISUALS: Record<SpeakingDomainId, { icon: LucideIcon; family: ModeFamily }> = {
  daily_life: { icon: Coffee, family: 'talk' },
  food_shopping: { icon: ShoppingBasket, family: 'talk' },
  travel_transport: { icon: Plane, family: 'talk' },
  health_emergency: { icon: HeartPulse, family: 'sound' },
  social_friends: { icon: Users, family: 'sound' },
  study_campus: { icon: School, family: 'sound' },
  workplace_meetings: { icon: Presentation, family: 'exam' },
  job_interview: { icon: BriefcaseBusiness, family: 'exam' },
  business_negotiation: { icon: Handshake, family: 'exam' },
  tech_projects: { icon: Cpu, family: 'reflex' },
  culture_media: { icon: Clapperboard, family: 'reflex' },
  society_debate: { icon: Scale, family: 'reflex' },
};

/** Falls back to the everyday look for a domain an older or AI pack may still carry. */
export function domainVisual(domain: SpeakingDomainId): { icon: LucideIcon; family: ModeFamily } {
  return DOMAIN_VISUALS[domain] ?? DOMAIN_VISUALS.daily_life;
}

/** Each exam family keeps one colour across the Explore exam list. */
export const EXAM_FAMILY_BY_TYPE: Record<ExamPack['examType'], ModeFamily> = {
  toeic_speaking: 'exam',
  ielts_speaking: 'sound',
  hskk_basic: 'reflex',
  hskk_inter: 'reflex',
  hskk_adv: 'reflex',
  topik_speaking: 'talk',
  bjt: 'exam',
};

/** Tailwind classes for one family pair (all literal so the Tailwind scanner keeps them). */
export const FAMILY_CLASSES: Record<
  ModeFamily,
  { pair: string; fg: string; bg: string; fill: string }
> = {
  talk: {
    pair: 'bg-[var(--family-talk-bg)] text-[var(--family-talk-fg)]',
    fg: 'text-[var(--family-talk-fg)]',
    bg: 'bg-[var(--family-talk-bg)]',
    fill: 'bg-[var(--family-talk-fg)]',
  },
  sound: {
    pair: 'bg-[var(--family-sound-bg)] text-[var(--family-sound-fg)]',
    fg: 'text-[var(--family-sound-fg)]',
    bg: 'bg-[var(--family-sound-bg)]',
    fill: 'bg-[var(--family-sound-fg)]',
  },
  exam: {
    pair: 'bg-[var(--family-exam-bg)] text-[var(--family-exam-fg)]',
    fg: 'text-[var(--family-exam-fg)]',
    bg: 'bg-[var(--family-exam-bg)]',
    fill: 'bg-[var(--family-exam-fg)]',
  },
  reflex: {
    pair: 'bg-[var(--family-reflex-bg)] text-[var(--family-reflex-fg)]',
    fg: 'text-[var(--family-reflex-fg)]',
    bg: 'bg-[var(--family-reflex-bg)]',
    fill: 'bg-[var(--family-reflex-fg)]',
  },
};

/** Sticker outline + offset shadow used by the Explore cards and tiles. */
export const STICKER_FRAME =
  'border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] [box-shadow:var(--shadow-sticker)]';

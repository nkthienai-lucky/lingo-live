import { OnboardingChecklist } from '../onboarding/OnboardingChecklist';

/**
 * Welcome card for learners with 0 sessions (`UX-NAV-51`). Since `WP-3.1` it is the onboarding
 * checklist (key -> level -> first 60s, `UX-NAV-09`); the old `hasKey` prop is no longer needed.
 */
export function FirstSessionCard() {
  return <OnboardingChecklist />;
}

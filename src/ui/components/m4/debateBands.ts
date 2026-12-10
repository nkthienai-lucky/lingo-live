/**
 * Whether a target band is advanced enough for Debate (B2+, IELTS 7.0+, HSK 5+, N2+, J2+, TOPIK 4+).
 * Shared by the setup advisory (`DebateSetupBar`) and the band-calibrated connectors
 * (`DebateStagePanel`) so both agree (`UX-MODE-34`).
 */
export function isAdvancedDebateBand(targetBand: string): boolean {
  const upper = targetBand.trim().toUpperCase();
  if (
    upper.includes('B2') ||
    upper.includes('C1') ||
    upper.includes('C2') ||
    upper.includes('HSK 5') ||
    upper.includes('HSK 6') ||
    upper.includes('HSK 7') ||
    upper.includes('N2') ||
    upper.includes('N1') ||
    upper.includes('J2') ||
    upper.includes('J1') ||
    upper.includes('TOPIK 4') ||
    upper.includes('TOPIK 5') ||
    upper.includes('TOPIK 6')
  ) {
    return true;
  }
  const num = Number.parseFloat(upper.replace(/[^0-9.]/g, ''));
  return Number.isFinite(num) && num >= 7.0 && num <= 9.0;
}

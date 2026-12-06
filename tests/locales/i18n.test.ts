import { describe, it, expect } from 'vitest';
import { t, viDictionary } from '../../src/locales';

describe('i18n (vi.json & translator)', () => {
  it('resolves nested Vietnamese strings across navigation, screens, components, shortcuts, and milestones', () => {
    expect(t('app.name')).toBe('LingoLive');
    expect(t('nav.home')).toBeTruthy();
    expect(t('nav.library')).toBeTruthy();

    expect(t('screens.home.title')).toBeTruthy();
    expect(t('screens.warmup.title')).toBeTruthy();
    expect(t('screens.stage.title')).toBeTruthy();
    expect(t('screens.debrief.title')).toBeTruthy();
    expect(t('screens.library.title')).toBeTruthy();

    expect(t('components.quickSetupBar.startSession')).toBeTruthy();
    expect(t('components.warmupCard.title')).toBeTruthy();
    expect(t('components.waveformStage.connecting')).toBeTruthy();
    expect(t('components.micPttControl.holdToTalk')).toBeTruthy();
    expect(t('components.transcriptPane.empty')).toBeTruthy();
    expect(t('components.examControlHeader.finishAnswerBtn')).toBeTruthy();
    expect(t('components.guidedTemplatesBar.activeFocus')).toBeTruthy();
    expect(t('components.scratchpad.placeholder')).toBeTruthy();
    expect(t('components.tpmGuardMeter.warning')).toBeTruthy();
    expect(t('components.silenceNudgeBanner.nudgeAi')).toBeTruthy();
    expect(t('components.hintRescueSheet.title')).toBeTruthy();
    expect(t('components.wordLookupModal.pinPhrasebook')).toBeTruthy();
    expect(t('components.confirmEndExamModal.confirm')).toBeTruthy();
    expect(t('components.debriefScoreCard.analyzing')).toBeTruthy();
    expect(t('components.mistakeBankPanel.title')).toBeTruthy();
    expect(t('components.phrasebookPanel.title')).toBeTruthy();
    expect(t('components.pwaUpdateBanner.reloadAction')).toBeTruthy();
    expect(t('components.keyVaultModal.title')).toBeTruthy();
    expect(t('components.cloudSyncSettingsPanel.title')).toBeTruthy();

    expect(t('shortcuts.space')).toContain('Space');
    expect(t('shortcuts.hint')).toContain('H');
    expect(t('shortcuts.replay')).toContain('R');
    expect(t('shortcuts.transcript')).toContain('T');
    expect(t('shortcuts.escape')).toContain('Esc');

    expect(t('exam.milestones.thirtySeconds')).toContain('30');
    expect(t('exam.milestones.tenSeconds')).toContain('10');
    expect(t('exam.milestones.timeUp')).toBeTruthy();

    expect(viDictionary.errors.generic).toBeTruthy();
  });

  it('interpolates {{var}} placeholders cleanly', () => {
    const rendered = t('components.tpmGuardMeter.usageLabel', { used: '12.5K', limit: '65K' });
    expect(rendered).toContain('12.5K');
    expect(rendered).toContain('65K');
    expect(rendered).not.toContain('{{');
  });

  it('falls back deterministically to the key string when a translation key is missing', () => {
    // @ts-expect-error testing runtime fallback for unknown keys
    expect(t('nonexistent.section.key')).toBe('nonexistent.section.key');
  });
});

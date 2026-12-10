import { useMemo } from 'react';
import '../../../locales/lazy/progress';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { SegmentedControl } from '../ui/SegmentedControl';

/** Languages that have a profile or at least one live session (shared by the chart and the radar). */
export function useProgressLanguages(): string[] {
  const sessions = useAppStore((s) => s.sessions);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  return useMemo(() => {
    const langs = new Set<string>();
    for (const p of languageRegistry.listProfiles()) {
      langs.add(p.code);
    }
    for (const s of sessions) {
      if (s.deletedAt == null) {
        langs.add(s.language);
      }
    }
    return Array.from(langs);
  }, [languageRegistry, sessions]);
}

export interface ProgressLanguageFilterProps {
  value: string;
  onChange: (value: string) => void;
}

/** One language filter for the whole Progress tab (`UX-DBF-33`): chart and radar read the same value. */
export function ProgressLanguageFilter({ value, onChange }: ProgressLanguageFilterProps) {
  const languages = useProgressLanguages();
  const options = useMemo(
    () => [
      { value: 'all', label: t('uxProgress.filter.all') },
      ...languages.map((code) => ({ value: code, label: code.toUpperCase() })),
    ],
    [languages],
  );
  return (
    <SegmentedControl
      testId="speaking-progress-lang-filter"
      ariaLabel={t('uxProgress.filter.label')}
      scrollable
      size="sm"
      value={value}
      onChange={onChange}
      options={options}
    />
  );
}

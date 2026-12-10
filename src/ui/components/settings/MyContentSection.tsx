import { Globe, Library, Play, Plus, Trash2 } from 'lucide-react';
import { InlineAlert } from '../ui/InlineAlert';
import { lazy, Suspense, useState } from 'react';
import { t } from '../../../locales';
import { selectAiCatalogScenarios, selectByoScenarios, useAppStore } from '../../../state/appStore';
import { formatUiError } from '../../utils/formatUiError';
import { SettingsGroup } from './SettingsGroup';

const ByoContentModal = lazy(() => import('../ByoContentModal'));
const CustomLanguageModal = lazy(() => import('../CustomLanguageModal'));

const SECONDARY_BTN =
  'lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)]';

/** "Nội dung của tôi" (`UX-NAV-45`): BYO lessons, AI situations summary and custom languages. */
export function MyContentSection() {
  const customScenarios = useAppStore((s) => s.customScenarios);
  const customLanguageProfiles = useAppStore((s) => s.customLanguageProfiles);
  const selectSetupAxis = useAppStore((s) => s.selectSetupAxis);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const deleteCustomScenario = useAppStore((s) => s.deleteCustomScenario);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [byoOpen, setByoOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);

  const byo = selectByoScenarios(customScenarios);
  const aiCount = selectAiCatalogScenarios(customScenarios).length;

  const practise = async (pack: (typeof byo)[number]['pack']) => {
    setError(null);
    try {
      await selectSetupAxis({ language: pack.language, track: 'byo', scenarioId: pack.id });
      setActiveScreen('home');
    } catch (err) {
      setError(formatUiError(err));
    }
  };

  const remove = async (id: string) => {
    setConfirmId(null);
    setError(null);
    try {
      await deleteCustomScenario(id);
    } catch {
      setError(t('uxSettings.content.deleteError'));
    }
  };

  return (
    <SettingsGroup
      id="content"
      icon={Library}
      summary={
        byo.length + aiCount === 0
          ? t('uxSettings.summary.contentEmpty')
          : t('uxSettings.summary.content', { byo: byo.length, ai: aiCount })
      }
      title={t('uxSettings.groups.content.title')}
      description={t('uxSettings.groups.content.desc')}
    >
      <div className="flex flex-col gap-5">
        {error && (
          <InlineAlert tone="danger" className="text-xs">
            {error}
          </InlineAlert>
        )}

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {t('uxSettings.content.byoTitle')}
            </h3>
            <button type="button" onClick={() => setByoOpen(true)} className={SECONDARY_BTN}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('uxSettings.content.byoCreate')}</span>
            </button>
          </div>
          {byo.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              {t('uxSettings.content.byoEmpty')}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {byo.map(({ id, pack }) => (
                <li
                  key={id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2"
                >
                  <span className="min-w-0 truncate text-sm font-medium text-[var(--text-primary)]">
                    {pack.titleVi}
                  </span>
                  {confirmId === id ? (
                    <span className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void remove(id)}
                        className="lingo-press lingo-focusable min-h-11 rounded-xl bg-[var(--state-recording-btn)] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        {t('uxSettings.content.deleteConfirm')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmId(null)}
                        className={SECONDARY_BTN}
                      >
                        {t('uxSettings.content.deleteKeep')}
                      </button>
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={t('uxSettings.content.practiceAria', { title: pack.titleVi })}
                        onClick={() => void practise(pack)}
                        className={SECONDARY_BTN}
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('uxSettings.content.practice')}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={t('uxSettings.content.deleteAria', { title: pack.titleVi })}
                        onClick={() => setConfirmId(id)}
                        className={`${SECONDARY_BTN} text-[var(--state-recording)]`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('uxSettings.content.delete')}</span>
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-1 border-t border-[var(--border-subtle)] pt-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('uxSettings.content.aiTitle')}
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            {aiCount > 0
              ? t('uxSettings.content.aiCount', { count: aiCount })
              : t('uxSettings.content.aiNone')}{' '}
            {t('uxSettings.content.aiHint')}
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('uxSettings.content.langTitle')}
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            {customLanguageProfiles.length > 0
              ? t('uxSettings.content.langCount', { count: customLanguageProfiles.length })
              : t('uxSettings.content.langNone')}
          </p>
          <button
            type="button"
            onClick={() => setLangOpen(true)}
            className={`${SECONDARY_BTN} self-start`}
          >
            <Globe className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{t('uxSettings.content.langManage')}</span>
          </button>
        </div>
      </div>

      <Suspense fallback={null}>
        {byoOpen && <ByoContentModal isOpen onClose={() => setByoOpen(false)} />}
        {langOpen && <CustomLanguageModal isOpen onClose={() => setLangOpen(false)} />}
      </Suspense>
    </SettingsGroup>
  );
}

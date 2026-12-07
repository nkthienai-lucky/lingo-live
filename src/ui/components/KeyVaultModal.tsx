import { AlertCircle, CheckCircle2, KeyRound, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { formatUiError } from '../utils/formatUiError';

export interface KeyVaultModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function formatTimestamp(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) {
    return '—';
  }
  return new Date(ts).toLocaleString('vi-VN');
}

function formatErrorBanner(err: unknown): string {
  return formatUiError(err, t('components.keyVaultModal.keyInvalidError'));
}

/**
 * Accessible Local BYOK Key Vault & Model Discovery Modal (`SPEC-UX-01` §4, `TC-01..04`).
 * Never renders plaintext API keys in DOM and clears controlled secret inputs immediately after save.
 */
export function KeyVaultModal({ isOpen, onClose }: KeyVaultModalProps) {
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const settings = useAppStore((s) => s.settings);
  const addAndTestApiKey = useAppStore((s) => s.addAndTestApiKey);
  const switchActiveKey = useAppStore((s) => s.switchActiveKey);
  const deleteApiKey = useAppStore((s) => s.deleteApiKey);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const [labelInput, setLabelInput] = useState('');
  const [rawKeyInput, setRawKeyInput] = useState('');
  const [customModelInput, setCustomModelInput] = useState('');
  const [overrideLiveInput, setOverrideLiveInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const confirmCancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocus({
    isOpen,
    dialogRef,
    initialFocusRef: closeButtonRef,
    onClose,
  });

  useEffect(() => {
    if (!isOpen) {
      setRawKeyInput('');
      setLabelInput('');
      setCustomModelInput('');
      setOverrideLiveInput('');
      setErrorMessage(null);
      setConfirmDeleteId(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (confirmDeleteId) {
      confirmCancelBtnRef.current?.focus();
    }
  }, [confirmDeleteId]);

  const activeKey = useMemo(
    () => apiKeys.find((k) => k.id === activeKeyId || k.isActive) ?? null,
    [apiKeys, activeKeyId],
  );

  const liveModelOptions = useMemo(() => {
    const list = new Set<string>(activeKey?.discoveredLiveModels ?? []);
    if (settings.liveModelId) {
      list.add(settings.liveModelId);
    }
    return Array.from(list);
  }, [activeKey, settings.liveModelId]);

  const evalModelOptions = useMemo(() => {
    const list = new Set<string>(activeKey?.discoveredEvalModels ?? []);
    if (settings.evaluatorModelId) {
      list.add(settings.evaluatorModelId);
    }
    return Array.from(list);
  }, [activeKey, settings.evaluatorModelId]);

  const translateModelOptions = useMemo(() => {
    const list = new Set<string>(activeKey?.discoveredTranslateModels ?? []);
    if (settings.translateModelId) {
      list.add(settings.translateModelId);
    }
    return Array.from(list);
  }, [activeKey, settings.translateModelId]);

  const decisionModelOptions = useMemo(() => {
    const list = new Set<string>(activeKey?.discoveredDecisionModels ?? []);
    if (settings.decisionModelId) {
      list.add(settings.decisionModelId);
    }
    return Array.from(list);
  }, [activeKey, settings.decisionModelId]);

  if (!isOpen) {
    return null;
  }

  const handleSubmitNewKey = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setBusy(true);
    try {
      await addAndTestApiKey(
        labelInput,
        rawKeyInput,
        customModelInput.trim() ? customModelInput.trim() : undefined,
      );
      setLabelInput('');
      setRawKeyInput('');
      setCustomModelInput('');
    } catch (err) {
      setErrorMessage(formatErrorBanner(err));
    } finally {
      setBusy(false);
    }
  };

  const handleApplyLiveOverride = async () => {
    const trimmed = overrideLiveInput.trim();
    if (!trimmed) {
      return;
    }
    setErrorMessage(null);
    try {
      await updateSettings({ liveModelId: trimmed });
      setOverrideLiveInput('');
    } catch (err) {
      setErrorMessage(formatErrorBanner(err));
    }
  };

  const handleSwitchActiveKey = async (id: string) => {
    setErrorMessage(null);
    try {
      await switchActiveKey(id);
    } catch (err) {
      setErrorMessage(formatErrorBanner(err));
    }
  };

  const handleDeleteKey = async (id: string) => {
    setConfirmDeleteId(null);
    setErrorMessage(null);
    try {
      await deleteApiKey(id);
    } catch (err) {
      setErrorMessage(formatErrorBanner(err));
    }
  };

  const handleUpdateModelSetting = async (patch: {
    liveModelId?: string;
    evaluatorModelId?: string;
    translateModelId?: string;
    decisionModelId?: string;
    decisionEnabled?: boolean;
  }) => {
    setErrorMessage(null);
    try {
      await updateSettings(patch);
    } catch (err) {
      setErrorMessage(formatErrorBanner(err));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="key-vault-modal-title"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-5 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-[var(--state-ai-speaking)]" aria-hidden="true" />
            <h2
              id="key-vault-modal-title"
              className="text-lg font-semibold text-[var(--text-primary)]"
            >
              {t('components.keyVaultModal.title')}
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label={t('components.keyVaultModal.close')}
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[var(--state-recording)] bg-[var(--bg-elevated)] p-3 text-sm text-[var(--state-recording)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmitNewKey} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-[var(--text-secondary)]">
                {t('components.keyVaultModal.labelField')}
              </span>
              <input
                type="text"
                aria-label={t('components.keyVaultModal.labelField')}
                value={labelInput}
                placeholder={t('components.keyVaultModal.labelPlaceholder')}
                onChange={(e) => setLabelInput(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
              />
            </label>

            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-[var(--text-secondary)]">
                {t('components.keyVaultModal.keyField')}
              </span>
              <input
                type="password"
                autoComplete="off"
                aria-label={t('components.keyVaultModal.keyField')}
                value={rawKeyInput}
                placeholder={t('components.keyVaultModal.addPlaceholder')}
                onChange={(e) => setRawKeyInput(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">
              {t('components.keyVaultModal.customModelLabel')}
            </span>
            <input
              type="text"
              aria-label={t('components.keyVaultModal.customModelLabel')}
              value={customModelInput}
              placeholder={t('components.keyVaultModal.customModelPlaceholder')}
              onChange={(e) => setCustomModelInput(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            />
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-60"
            >
              {busy
                ? t('components.keyVaultModal.checking')
                : t('components.keyVaultModal.saveAndVerify')}
            </button>
          </div>
        </form>

        <div className="flex flex-col gap-2">
          {apiKeys.length === 0 ? (
            <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-sm text-[var(--text-secondary)]">
              {t('components.keyVaultModal.emptyList')}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {apiKeys.map((key) => {
                const isActive = key.isActive || key.id === activeKeyId;
                const isConfirming = confirmDeleteId === key.id;
                return (
                  <li
                    key={key.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
                  >
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[var(--text-primary)]">{key.label}</span>
                        {isActive && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-medium text-[var(--state-success)]">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            <span>{t('components.keyVaultModal.activeBadge')}</span>
                          </span>
                        )}
                      </div>
                      <span className="tabular-nums text-xs text-[var(--text-secondary)]">
                        {t('components.keyVaultModal.updatedAtLabel', {
                          time: formatTimestamp(key.updatedAt),
                        })}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => {
                            void handleSwitchActiveKey(key.id);
                          }}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                        >
                          {t('components.keyVaultModal.setActive')}
                        </button>
                      )}

                      {isConfirming ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              void handleDeleteKey(key.id);
                            }}
                            className="rounded-lg bg-[var(--state-recording-btn)] px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                          >
                            {t('components.keyVaultModal.confirmDeletePrompt')}
                          </button>
                          <button
                            ref={confirmCancelBtnRef}
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                          >
                            {t('components.keyVaultModal.cancelDelete')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`${t('components.keyVaultModal.deleteKey')} ${key.label}`}
                          onClick={() => setConfirmDeleteId(key.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('components.keyVaultModal.deleteKey')}</span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-[var(--text-secondary)]">
                {t('components.keyVaultModal.liveModelLabel')}
              </span>
              <select
                aria-label={t('components.keyVaultModal.liveModelLabel')}
                value={settings.liveModelId}
                onChange={(e) => {
                  void handleUpdateModelSetting({ liveModelId: e.target.value });
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
              >
                {liveModelOptions.map((modelId) => (
                  <option key={modelId} value={modelId}>
                    {modelId.includes('extended-thinking') ? `${modelId} (Suy luận sâu)` : modelId}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-[var(--text-secondary)]">
                {t('components.keyVaultModal.evalModelLabel')}
              </span>
              <select
                aria-label={t('components.keyVaultModal.evalModelLabel')}
                value={settings.evaluatorModelId}
                onChange={(e) => {
                  void handleUpdateModelSetting({ evaluatorModelId: e.target.value });
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
              >
                {evalModelOptions.map((modelId) => (
                  <option key={modelId} value={modelId}>
                    {modelId}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-[var(--text-secondary)]">
                {t('components.keyVaultModal.translateModelLabel')}
              </span>
              <select
                aria-label={t('components.keyVaultModal.translateModelLabel')}
                value={settings.translateModelId}
                onChange={(e) => {
                  void handleUpdateModelSetting({ translateModelId: e.target.value });
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
              >
                {translateModelOptions.map((modelId) => (
                  <option key={modelId} value={modelId}>
                    {modelId}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {decisionModelOptions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-ai-speaking)]/35 bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  data-testid="toggle-decision-enabled"
                  checked={settings.decisionEnabled !== false}
                  onChange={(e) => {
                    void handleUpdateModelSetting({ decisionEnabled: e.target.checked });
                  }}
                  className="h-4 w-4 rounded border-[var(--border-subtle)]"
                />
                <span>Bật Gemini Decision 1 (chấm tức thì &amp; hiệu chuẩn)</span>
              </label>

              <label className="flex items-center gap-2 text-xs">
                <span className="text-[var(--text-secondary)]">Decision Model</span>
                <select
                  aria-label="Decision Model"
                  data-testid="select-decision-model"
                  disabled={settings.decisionEnabled === false}
                  value={settings.decisionModelId || decisionModelOptions[0] || ''}
                  onChange={(e) => {
                    void handleUpdateModelSetting({ decisionModelId: e.target.value });
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-50"
                >
                  {decisionModelOptions.map((modelId) => (
                    <option key={modelId} value={modelId}>
                      {modelId}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-1 flex-col gap-1 text-sm">
              <span className="font-medium text-[var(--text-secondary)]">
                {t('components.keyVaultModal.customLiveOverrideLabel')}
              </span>
              <input
                type="text"
                aria-label={t('components.keyVaultModal.customLiveOverrideLabel')}
                value={overrideLiveInput}
                placeholder={t('components.keyVaultModal.customModelPlaceholder')}
                onChange={(e) => setOverrideLiveInput(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                void handleApplyLiveOverride();
              }}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              {t('components.keyVaultModal.applyOverride')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default KeyVaultModal;

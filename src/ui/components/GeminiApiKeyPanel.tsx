import '../../locales/lazy/components';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatDateTime } from '../utils/format';
import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { formatUiError } from '../utils/formatUiError';
import { KeySyncNotice } from './settings/KeySyncNotice';
import '../../locales/lazy/onboarding';

/** Shape of a Google AI Studio key (`AIza` + 35 URL-safe characters); a hint only, the server decides. */
const GEMINI_KEY_PATTERN = /^AIza[0-9A-Za-z_-]{35}$/;

export interface GeminiApiKeyPanelProps {
  /** Incrementing this counter resets transient form inputs, errors, and delete confirmations. */
  resetKey?: number;
  /** Whether to show the local-first security callout when no keys are saved. */
  showLocalSecurityBanner?: boolean;
  /** Optional callback fired right after a new key passes verification and is saved. */
  onKeyAdded?: () => void;
  /** Lets a host dialog focus the key field first (`UX-NAV-12`: opened to add the first key). */
  keyInputRef?: RefObject<HTMLInputElement | null>;
}

function formatTimestamp(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) {
    return '—';
  }
  return formatDateTime(ts);
}

/** Normalizes a user-typed model ID (`models/` prefix optional). Never supplies a default. */
function normalizeModelInput(raw: string): string {
  return raw.trim().replace(/^models\//, '');
}

function formatErrorBanner(err: unknown): string {
  return formatUiError(err, t('components.keyVaultModal.keyInvalidError'));
}

/**
 * Clean Gemini API Key manager shared between Settings (inline) and `KeyVaultModal` (when
 * opened from Home/Warmup/Stage missing-key prompts). Form errors are shown here only: the store no
 * longer mirrors them into the global banner (`UX-NAV-13`). Automatically picks the optimal Gemini
 * model via discovery, and exposes a manual Live Model ID override (BR-01) that the
 * `SELECT_MODEL` recovery path (KeyVaultModal / Settings) lands on.
 */
export function GeminiApiKeyPanel({
  resetKey = 0,
  showLocalSecurityBanner = true,
  onKeyAdded,
  keyInputRef: externalKeyInputRef,
}: GeminiApiKeyPanelProps) {
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const settings = useAppStore((s) => s.settings);
  const addAndTestApiKey = useAppStore((s) => s.addAndTestApiKey);
  const switchActiveKey = useAppStore((s) => s.switchActiveKey);
  const deleteApiKey = useAppStore((s) => s.deleteApiKey);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const [labelInput, setLabelInput] = useState('');
  const [rawKeyInput, setRawKeyInput] = useState('');
  const [showRawKey, setShowRawKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const confirmCancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const ownKeyInputRef = useRef<HTMLInputElement | null>(null);
  const keyInputRef = externalKeyInputRef ?? ownKeyInputRef;
  const [pasteFailed, setPasteFailed] = useState(false);
  const [modelInput, setModelInput] = useState('');
  const [modelBusy, setModelBusy] = useState(false);
  const [modelFeedback, setModelFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setRawKeyInput('');
    setLabelInput('');
    setShowRawKey(false);
    setErrorMessage(null);
    setConfirmDeleteId(null);
    setModelInput('');
    setModelFeedback(null);
  }, [resetKey]);

  useEffect(() => {
    if (confirmDeleteId) {
      confirmCancelBtnRef.current?.focus();
    }
  }, [confirmDeleteId]);

  const activeKey = apiKeys.find((k) => k.id === activeKeyId || k.isActive) ?? null;
  // With no discovered models there is nothing to revert to (BR-01: no hardcoded fallback ID),
  // so an override can neither be shown nor cleared.
  const isModelOverridden = Boolean(
    activeKey &&
    settings.liveModelId &&
    activeKey.discoveredLiveModels.length > 0 &&
    !activeKey.discoveredLiveModels.some(
      (id) => normalizeModelInput(id) === normalizeModelInput(settings.liveModelId),
    ),
  );

  const handleSaveModelOverride = async (event: FormEvent) => {
    event.preventDefault();
    setModelFeedback(null);
    const modelId = normalizeModelInput(modelInput);
    if (!modelId) {
      setModelFeedback({ kind: 'error', message: t('settingsRecovery.modelOverrideEmptyError') });
      return;
    }
    if (/\s/.test(modelId)) {
      setModelFeedback({
        kind: 'error',
        message: t('settingsRecovery.modelOverrideInvalidError'),
      });
      return;
    }
    setModelBusy(true);
    try {
      await updateSettings({ liveModelId: modelId });
      setModelInput('');
      setModelFeedback({
        kind: 'success',
        message: t('settingsRecovery.modelOverrideSaved', { model: modelId }),
      });
    } catch (err) {
      setModelFeedback({ kind: 'error', message: formatUiError(err) });
    } finally {
      setModelBusy(false);
    }
  };

  const handleClearModelOverride = async () => {
    if (!activeKey) {
      return;
    }
    setModelFeedback(null);
    setModelBusy(true);
    try {
      // Re-reconciles liveModelId against the active key's discovered models (no discovery change).
      await switchActiveKey(activeKey.id);
      setModelFeedback({ kind: 'success', message: t('settingsRecovery.modelOverrideCleared') });
    } catch (err) {
      setModelFeedback({ kind: 'error', message: formatUiError(err) });
    } finally {
      setModelBusy(false);
    }
  };

  /** BR-03: the pasted value goes straight into the input; it is never logged or echoed anywhere else. */
  const handlePasteKey = async () => {
    setPasteFailed(false);
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        setPasteFailed(true);
        return;
      }
      setRawKeyInput(text);
      keyInputRef.current?.focus();
    } catch {
      setPasteFailed(true);
    }
  };

  const trimmedKey = rawKeyInput.trim();
  const keyFormat: 'empty' | 'ok' | 'bad' =
    trimmedKey === '' ? 'empty' : GEMINI_KEY_PATTERN.test(trimmedKey) ? 'ok' : 'bad';

  const handleSubmitNewKey = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setBusy(true);
    try {
      await addAndTestApiKey(labelInput, rawKeyInput);
      setLabelInput('');
      setRawKeyInput('');
      setShowRawKey(false);
      onKeyAdded?.();
    } catch (err) {
      setErrorMessage(formatErrorBanner(err));
    } finally {
      setBusy(false);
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

  return (
    <div className="flex flex-col gap-4">
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] p-3 text-sm text-[var(--state-recording)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {showLocalSecurityBanner && apiKeys.length === 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--tint-brand-bg)] p-3.5 text-xs text-[var(--text-primary)]">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-0.5">
            <span className="font-semibold">{t('uxSettings.key.bannerTitle')}</span>
            <span className="text-[var(--text-secondary)]">{t('uxSettings.key.bannerBody')}</span>
          </div>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmitNewKey(e)} className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">
              {t('components.keyVaultModal.keyField')}
            </span>
            <div className="relative flex items-center">
              <input
                ref={keyInputRef}
                type={showRawKey ? 'text' : 'password'}
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
                aria-label={t('components.keyVaultModal.keyField')}
                aria-invalid={keyFormat === 'bad' || undefined}
                aria-describedby="gemini-key-format-hint"
                value={rawKeyInput}
                placeholder={t('components.keyVaultModal.addPlaceholder')}
                onChange={(e) => setRawKeyInput(e.target.value)}
                className="lingo-field min-h-11 w-full rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] py-2 pl-3 pr-11 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)]"
              />
              <button
                type="button"
                aria-label={showRawKey ? t('uxSettings.key.hide') : t('uxSettings.key.show')}
                aria-pressed={showRawKey}
                onClick={() => setShowRawKey((prev) => !prev)}
                className="lingo-press lingo-focusable absolute right-1.5 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              >
                {showRawKey ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">
              {t('components.keyVaultModal.labelField')}{' '}
              <span className="font-normal text-[var(--text-secondary)]/80">
                {t('uxSettings.key.optional')}
              </span>
            </span>
            <input
              type="text"
              aria-label={t('components.keyVaultModal.labelField')}
              value={labelInput}
              placeholder={t('components.keyVaultModal.labelPlaceholder')}
              onChange={(e) => setLabelInput(e.target.value)}
              className="lingo-field min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="key-paste-btn"
            onClick={() => {
              void handlePasteKey();
            }}
            className="lingo-press lingo-focusable min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 text-sm font-medium text-[var(--text-primary)]"
          >
            <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
            <span>{t('uxOnboarding.wizard.key.paste')}</span>
          </button>
          <p
            id="gemini-key-format-hint"
            data-testid="key-format-hint"
            aria-live="polite"
            className={`text-xs ${
              keyFormat === 'bad'
                ? 'text-[var(--state-waiting)]'
                : keyFormat === 'ok'
                  ? 'text-[var(--state-success)]'
                  : 'text-[var(--text-secondary)]'
            }`}
          >
            {pasteFailed
              ? t('uxOnboarding.wizard.key.pasteFailed')
              : keyFormat === 'ok'
                ? t('uxOnboarding.wizard.key.formatOk')
                : keyFormat === 'bad'
                  ? t('uxOnboarding.wizard.key.formatBad')
                  : ''}
          </p>
        </div>

        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('uxSettings.key.noKeyYet')}{' '}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="lingo-focusable rounded font-medium text-[var(--accent-text)] underline underline-offset-2 hover:opacity-85"
            >
              {t('uxSettings.key.getKey')}
            </a>
            .
          </p>

          <button
            type="submit"
            disabled={busy}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)] disabled:opacity-60 sm:w-auto"
          >
            {busy && (
              <Loader2
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            )}
            <span>
              {busy
                ? t('components.keyVaultModal.checking')
                : t('components.keyVaultModal.saveAndVerify')}
            </span>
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
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${
                    isActive
                      ? 'border-[var(--state-success)]/45 bg-gradient-to-r from-[var(--tint-success-bg)]/45 via-[var(--bg-elevated)] to-[var(--bg-elevated)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[var(--text-primary)]">{key.label}</span>
                      {isActive && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--tint-success-bg)] px-2 py-0.5 text-xs font-medium text-[var(--state-success)]">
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

                  <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => {
                          void handleSwitchActiveKey(key.id);
                        }}
                        className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)]"
                      >
                        {t('components.keyVaultModal.setActive')}
                      </button>
                    )}

                    {isConfirming ? (
                      <div className="lingo-panel-in col-span-2 grid grid-cols-2 gap-1.5 sm:col-span-1 sm:flex sm:items-center">
                        <button
                          type="button"
                          onClick={() => {
                            void handleDeleteKey(key.id);
                          }}
                          className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center rounded-xl bg-[var(--state-recording-btn)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95"
                        >
                          {t('components.keyVaultModal.confirmDeletePrompt')}
                        </button>
                        <button
                          ref={confirmCancelBtnRef}
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          {t('components.keyVaultModal.cancelDelete')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={`${t('components.keyVaultModal.deleteKey')} ${key.label}`}
                        onClick={() => setConfirmDeleteId(key.id)}
                        className={`lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 py-1.5 text-xs text-[var(--state-recording)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)] ${
                          isActive ? 'col-span-2 sm:col-span-1' : ''
                        }`}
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

      <KeySyncNotice testId="key-vault-sync-note" />

      {activeKey && settings.liveModelId && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
          <span>{t('uxSettings.key.autoModel')}</span>
          <span className="inline-flex items-center rounded-full border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-2xs font-medium text-[var(--text-primary)]">
            {settings.liveModelId}
          </span>
          {isModelOverridden && (
            <span className="inline-flex items-center rounded-full bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
              {t('settingsRecovery.modelOverrideActiveBadge')}
            </span>
          )}
        </div>
      )}

      {activeKey && (
        <form
          onSubmit={(e) => void handleSaveModelOverride(e)}
          className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
        >
          <label
            htmlFor="settings-model-override"
            className="text-sm font-medium text-[var(--text-secondary)]"
          >
            {t('settingsRecovery.modelOverrideLabel')}
          </label>
          <p id="settings-model-override-desc" className="text-xs text-[var(--text-secondary)]">
            {t('settingsRecovery.modelOverrideDesc')} {t('settingsRecovery.modelOverrideHint')}
          </p>
          <input
            id="settings-model-override"
            type="text"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-describedby="settings-model-override-desc"
            aria-invalid={modelFeedback?.kind === 'error' ? true : undefined}
            value={modelInput}
            onChange={(e) => setModelInput(e.target.value)}
            className="lingo-field min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)]"
          />
          <div className="grid grid-cols-1 gap-2 sm:flex">
            <button
              type="submit"
              disabled={modelBusy}
              className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)] disabled:opacity-60"
            >
              {modelBusy && (
                <Loader2
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              )}
              <span>{t('settingsRecovery.modelOverrideSaveBtn')}</span>
            </button>
            {isModelOverridden && (
              <button
                type="button"
                disabled={modelBusy}
                onClick={() => {
                  void handleClearModelOverride();
                }}
                className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-4 py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-60"
              >
                {t('settingsRecovery.modelOverrideClearBtn')}
              </button>
            )}
          </div>
          {modelFeedback && (
            <p
              role={modelFeedback.kind === 'error' ? 'alert' : 'status'}
              className={`text-xs font-medium ${
                modelFeedback.kind === 'error'
                  ? 'text-[var(--state-recording)]'
                  : 'text-[var(--state-success)]'
              }`}
            >
              {modelFeedback.message}
            </p>
          )}
        </form>
      )}
    </div>
  );
}

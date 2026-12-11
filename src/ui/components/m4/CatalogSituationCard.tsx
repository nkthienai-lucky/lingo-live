import '../../../locales/lazy/components';
import { CheckCircle2, Mic, Shuffle, Sparkles, Star, Trash2, X } from 'lucide-react';
import '../../../locales/lazy/nav';
import { resolveSituationNativeLevel } from '../../../core/languages/LanguageRegistry';
import type { CatalogSituation, TrainingMode } from '../../../core/storage/types';
import { t } from '../../../locales';
import { formatTrainingModeLabel } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { pickCardMode } from './catalogDisplay';
import { formatCatalogLevelBadge, formatDomainLabel } from './catalogLabels';

export interface CatalogSituationCardProps {
  sit: CatalogSituation;
  activeLang: string;
  selectedMode: TrainingMode;
  twistIdx: number | null;
  spinSeq: number;
  favPopSeq: number;
  isFav: boolean;
  isDone: boolean;
  isSelected: boolean;
  isRubyAst: boolean;
  isSessionLocked: boolean;
  canStartLive: boolean;
  hasActiveKey: boolean;
  onToggleFavorite: (sit: CatalogSituation) => void;
  onDelete: (sit: CatalogSituation, numLabel: string) => void;
  onClearTwist: (sitId: string) => void;
  onToggleTwist: (sit: CatalogSituation) => void;
  onWarmup: (sit: CatalogSituation) => void | Promise<void>;
  onStart: (sit: CatalogSituation) => void;
}

/** One lesson card of the Explore catalog: badges, favorite, twist preview and the three actions. */
export function CatalogSituationCard({
  sit,
  activeLang,
  selectedMode,
  twistIdx,
  spinSeq,
  favPopSeq,
  isFav,
  isDone,
  isSelected,
  isRubyAst,
  isSessionLocked,
  canStartLive,
  hasActiveKey,
  onToggleFavorite,
  onDelete,
  onClearTwist,
  onToggleTwist,
  onWarmup,
  onStart,
}: CatalogSituationCardProps) {
  const isAiSituation = Boolean(sit.isCustomAi || sit.num >= 101);
  const numLabel = `#${String(sit.num).padStart(3, '0')}`;
  return (
    <li
      data-testid={`catalog-card-${sit.id}`}
      className={`lingo-card-hover flex h-full flex-col justify-between gap-2.5 rounded-2xl border p-3.5 sm:p-4 ${
        isSelected
          ? 'border-[var(--accent-text)]/65 bg-gradient-to-b from-[var(--tint-brand-bg)]/35 to-[var(--bg-elevated)]/90 [box-shadow:var(--shadow-control)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 [box-shadow:var(--shadow-control)]'
      }`}
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-2xs">
            <span className="rounded-md bg-[var(--tint-brand-bg)]/70 px-1.5 py-0.5 font-mono font-semibold text-[var(--accent-text)]">
              {numLabel}
            </span>
            <span className="font-semibold text-[var(--state-ai-speaking)]">
              {formatCatalogLevelBadge(sit.language, resolveSituationNativeLevel(sit))}
            </span>
            <span className="text-[var(--text-secondary)]" aria-hidden="true">
              ·
            </span>
            <span className="text-[var(--text-secondary)]">{formatDomainLabel(sit.domain)}</span>
            {isAiSituation && (
              <span className="rounded-md bg-[var(--tint-ai-bg)] px-1.5 py-0.5 font-semibold text-[var(--state-ai-speaking)]">
                AI
              </span>
            )}
            {isDone && (
              <span
                data-testid={`catalog-done-badge-${sit.id}`}
                className="inline-flex items-center gap-1 rounded-md bg-[var(--tint-success-bg)] px-2 py-0.5 font-medium text-[var(--state-success)]"
              >
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                <span>{t('components.catalogBrowser.spokenBadge')}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            {isAiSituation && (
              <button
                type="button"
                aria-label={t('uxNav.catalog.card.deleteAi', { num: numLabel })}
                onClick={() => onDelete(sit, numLabel)}
                className="lingo-press lingo-focusable min-h-10 min-w-10 max-sm:min-h-11 max-sm:min-w-11 inline-flex items-center justify-center rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] text-[var(--state-recording)] hover:bg-[var(--tint-rec-bg)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              data-testid={`catalog-fav-btn-${sit.id}`}
              aria-pressed={isFav}
              aria-label={t(
                isFav ? 'uxNav.catalog.card.unfavorite' : 'uxNav.catalog.card.favorite',
                { num: numLabel },
              )}
              onClick={() => onToggleFavorite(sit)}
              className={`lingo-press lingo-focusable min-h-10 min-w-10 max-sm:min-h-11 max-sm:min-w-11 inline-flex items-center justify-center rounded-lg border bg-[var(--bg-surface)] ${
                isFav
                  ? 'border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
                  : 'border-[var(--border-chip)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Star
                key={favPopSeq}
                className={isFav && favPopSeq > 0 ? 'h-4 w-4 lingo-pop' : 'h-4 w-4'}
                fill={isFav ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        <h3
          lang={sit.language}
          className="text-[15px] font-semibold leading-snug text-[var(--text-primary)]"
        >
          {isRubyAst ? <RubyText text={sit.titleVi} lang={activeLang} /> : sit.titleVi}
        </h3>

        <p className="text-xs font-medium text-[var(--text-secondary)]">
          {t('uxNav.catalog.card.role')}{' '}
          <span className="text-[var(--text-primary)]">{sit.userRole}</span>
        </p>
        <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          {sit.goalVi}
        </p>

        {sit.recommendedModes && sit.recommendedModes.length > 0 && (
          <div
            data-testid={`catalog-modes-${sit.id}`}
            className="flex flex-wrap items-center gap-1 pt-0.5"
          >
            {sit.recommendedModes.slice(0, 3).map((modeId) => (
              <span
                key={modeId}
                className="rounded-md border border-[var(--border-chip)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-2xs font-medium text-[var(--text-secondary)]"
              >
                {formatTrainingModeLabel(modeId)}
              </span>
            ))}
          </div>
        )}

        {twistIdx !== null && (
          <div
            key={`${sit.id}-twist-${twistIdx}`}
            data-testid={`catalog-twist-preview-${sit.id}`}
            className="lingo-twist-enter mt-1 flex items-center justify-between gap-2 rounded-xl border border-[var(--state-waiting)]/35 bg-gradient-to-r from-[var(--tint-wait-bg)] to-[var(--tint-wait-bg)]/60 px-3 py-2 text-xs leading-snug text-[var(--state-waiting)]"
          >
            <span>
              {t('components.catalogBrowser.twist', {
                twist: sit.twists[twistIdx] ?? '',
              })}
            </span>
            <button
              type="button"
              aria-label={t('uxNav.catalog.card.clearTwist', { num: numLabel })}
              onClick={() => onClearTwist(sit.id)}
              className="lingo-press lingo-focusable relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-[var(--bg-surface)]/75 after:absolute after:-inset-2 after:content-['']"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-1.5 border-t border-[var(--border-subtle)]/60 pt-2.5">
        <button
          type="button"
          data-testid={`catalog-twist-btn-${sit.id}`}
          onClick={() => onToggleTwist(sit)}
          className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2 py-1 text-2xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] lg:px-2.5 lg:text-xs"
        >
          <Shuffle
            key={spinSeq}
            className={
              spinSeq > 0
                ? 'h-3.5 w-3.5 text-[var(--state-waiting)] lingo-spin-once'
                : 'h-3.5 w-3.5 text-[var(--state-waiting)]'
            }
            aria-hidden="true"
          />
          <span>{t('components.catalogBrowser.changeTwist')}</span>
        </button>

        <button
          type="button"
          data-testid={`catalog-warmup-btn-${sit.id}`}
          disabled={isSessionLocked}
          onClick={() => {
            void onWarmup(sit);
          }}
          className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2 py-1.5 text-2xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:opacity-50 lg:px-2.5 lg:text-xs"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('components.catalogBrowser.warmup')}</span>
        </button>

        <button
          type="button"
          data-testid={`catalog-start-btn-${sit.id}`}
          disabled={!canStartLive}
          title={!hasActiveKey ? t('components.catalogBrowser.needKey') : undefined}
          onClick={() => onStart(sit)}
          className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[var(--accent-text)]/40 bg-[var(--tint-brand-bg)] px-2 py-1.5 text-2xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-solid-bg)] hover:text-on-accent disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-surface)] disabled:text-[var(--text-secondary)] lg:px-2.5 lg:text-xs"
        >
          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('components.catalogBrowser.speakNow')}</span>
          <span
            data-testid={`catalog-start-mode-${sit.id}`}
            className="rounded bg-[var(--bg-recessed)] px-1 py-px text-2xs font-medium text-[var(--text-secondary)]"
          >
            {formatTrainingModeLabel(pickCardMode(sit, selectedMode))}
          </span>
        </button>
      </div>
    </li>
  );
}

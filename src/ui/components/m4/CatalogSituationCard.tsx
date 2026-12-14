import '../../../locales/lazy/components';
import { CheckCircle2, Mic, Shuffle, Sparkles, Star, Trash2, UserRound, X } from 'lucide-react';
import type { CSSProperties } from 'react';
import '../../../locales/lazy/nav';
import { resolveSituationNativeLevel } from '../../../core/languages/LanguageRegistry';
import { modeFamilyOf } from '../../../core/scoring/modeFamily';
import type { CatalogSituation, TrainingMode } from '../../../core/storage/types';
import { t } from '../../../locales';
import { formatTrainingModeLabel } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { pickCardMode } from './catalogDisplay';
import { formatCatalogLevelBadge, formatDomainLabel } from './catalogLabels';
import { domainVisual, FAMILY_CLASSES } from './catalogVisuals';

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
  /** Position in the page, for the staggered entrance (`--i`). */
  index?: number;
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
  index = 0,
}: CatalogSituationCardProps) {
  const isAiSituation = Boolean(sit.isCustomAi || sit.num >= 101);
  const numLabel = `#${String(sit.num).padStart(3, '0')}`;
  const visual = domainVisual(sit.domain);
  const family = FAMILY_CLASSES[visual.family];
  const DomainIcon = visual.icon;
  return (
    <li
      data-testid={`catalog-card-${sit.id}`}
      data-family={visual.family}
      style={{ '--i': index } as CSSProperties}
      className={`lingo-rise lingo-card-hover flex h-full flex-col overflow-hidden rounded-2xl border-[length:var(--border-sticker)] bg-[var(--bg-surface)] ${
        isSelected
          ? 'border-[var(--accent-strong)] [box-shadow:var(--shadow-sticker-lg)]'
          : 'border-[var(--sticker-border-color)] [box-shadow:var(--shadow-sticker)]'
      }`}
    >
      {/* Domain band: family colour pair (identification only), number, level, favorite. */}
      <div
        className={`flex items-center justify-between gap-2 border-b-[length:var(--border-sticker)] border-[var(--sticker-border-color)] py-1.5 pl-2 pr-1.5 ${family.pair}`}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-2xs font-bold">
          <span
            aria-hidden="true"
            className="flex h-7 w-7 shrink-0 rotate-[-6deg] items-center justify-center rounded-lg border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
          >
            <DomainIcon className="h-4 w-4" />
          </span>
          <span className="truncate">{formatDomainLabel(sit.domain)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatCatalogLevelBadge(sit.language, resolveSituationNativeLevel(sit))}</span>
          {isAiSituation && (
            <span className="rounded-md bg-[var(--tint-ai-bg)] px-1.5 py-0.5 font-semibold text-[var(--state-ai-speaking)]">
              AI
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <span className="rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-2xs font-bold text-[var(--text-primary)]">
            {numLabel}
          </span>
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
            aria-label={t(isFav ? 'uxNav.catalog.card.unfavorite' : 'uxNav.catalog.card.favorite', {
              num: numLabel,
            })}
            onClick={() => onToggleFavorite(sit)}
            className={`lingo-press lingo-focusable min-h-10 min-w-10 max-sm:min-h-11 max-sm:min-w-11 inline-flex items-center justify-center rounded-lg border ${
              isFav
                ? 'border-[var(--sticker-border-color)] bg-[var(--highlight)] text-[var(--ink)]'
                : 'border-[var(--border-chip)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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

      <div className="flex flex-1 flex-col gap-1.5 px-3.5 pt-3 sm:px-4">
        {isDone && (
          <span
            data-testid={`catalog-done-badge-${sit.id}`}
            className="inline-flex w-fit rotate-[-2deg] items-center gap-1 rounded-full border border-[var(--state-success)]/50 bg-[var(--tint-success-bg)] px-2 py-0.5 text-2xs font-bold text-[var(--state-success)]"
          >
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            <span>{t('components.catalogBrowser.spokenBadge')}</span>
          </span>
        )}
        <h3
          lang={sit.language}
          className="ll-display text-base leading-snug text-[var(--text-primary)]"
        >
          {isRubyAst ? <RubyText text={sit.titleVi} lang={activeLang} /> : sit.titleVi}
        </h3>

        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
          <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {t('uxNav.catalog.card.role')}{' '}
            <span className="font-semibold text-[var(--text-primary)]">{sit.userRole}</span>
          </span>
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
                className={`ll-badge ll-badge--family-${modeFamilyOf(modeId)} border-transparent text-2xs`}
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

      <div className="grid grid-cols-2 gap-2 px-3.5 pb-3.5 pt-3 sm:px-4 sm:pb-4">
        <button
          type="button"
          data-testid={`catalog-twist-btn-${sit.id}`}
          onClick={() => onToggleTwist(sit)}
          className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--sticker-border-color)] hover:bg-[var(--tint-wait-bg)]"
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
          className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--sticker-border-color)] hover:bg-[var(--tint-ai-bg)] disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5 text-[var(--state-ai-speaking)]" aria-hidden="true" />
          <span>{t('components.catalogBrowser.warmup')}</span>
        </button>

        <button
          type="button"
          data-testid={`catalog-start-btn-${sit.id}`}
          disabled={!canStartLive}
          title={!hasActiveKey ? t('components.catalogBrowser.needKey') : undefined}
          onClick={() => onStart(sit)}
          className="ll-btn--sticker lingo-press lingo-focusable col-span-2 inline-flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-accent-solid px-3 py-1.5 text-sm font-bold text-on-accent hover:bg-[var(--accent-solid-hover)] disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-secondary)] disabled:shadow-none"
        >
          <Mic className="h-4 w-4" aria-hidden="true" />
          <span>{t('components.catalogBrowser.speakNow')}</span>
          <span
            data-testid={`catalog-start-mode-${sit.id}`}
            className="rounded-md bg-[var(--bg-surface)] px-1.5 py-px text-2xs font-semibold text-[var(--text-primary)]"
          >
            {formatTrainingModeLabel(pickCardMode(sit, selectedMode))}
          </span>
        </button>
      </div>
    </li>
  );
}

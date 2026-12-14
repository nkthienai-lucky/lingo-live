import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ApiKeyProfile,
  CatalogSituation,
  PackManifest,
  SpeakingDomainId,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';
import {
  resetUiEphemeralStoreForTesting,
  useUiEphemeralStore,
} from '../../src/state/uiEphemeralStore';
import { CatalogBrowser } from '../../src/ui/components/m4/CatalogBrowser';
import { CatalogDomainChips, CatalogLevelTabs } from '../../src/ui/components/m4/CatalogFilters';
import { DOMAIN_VISUALS } from '../../src/ui/components/m4/catalogVisuals';
import { SPEAKING_DOMAINS } from '../../src/ui/components/m4/catalogDisplay';
import { ExploreScreen } from '../../src/ui/screens/ExploreScreen';

/** `SPEC-UX-01` §4.19 (`UX-1.7`): Explore as three doors, a level hero, sticker cards, exam room. */

function sit(
  num: number,
  level: CatalogSituation['level'],
  domain: SpeakingDomainId = 'daily_life',
): CatalogSituation {
  const padded = String(num).padStart(3, '0');
  return {
    id: `en-${level.toLowerCase()}-${padded}`,
    num,
    language: 'en',
    level,
    domain,
    titleVi: `Tình huống ${level} ${padded}`,
    setting: 's',
    userRole: 'Khách',
    aiRole: 'Staff',
    goalVi: `Mục tiêu ${padded}`,
    twists: ['a', 'b', 'c'],
    starterSentences: ['Hi', 'Hello', 'Hey'],
  };
}

const KEY: ApiKeyProfile = {
  id: 'k',
  label: 'k',
  apiKey: '',
  isActive: true,
  discoveredLiveModels: ['m'],
  discoveredEvalModels: ['e'],
  updatedAt: 1,
};

const CATALOG = [
  sit(1, 'A1'),
  sit(2, 'A1', 'job_interview'),
  sit(3, 'A1'),
  sit(4, 'A1'),
  sit(1, 'B1'),
  sit(2, 'B1'),
];

const manifest = {
  version: 1,
  scenarios: [],
  exams: [
    {
      id: 'toeic-speaking-01',
      examType: 'toeic_speaking',
      language: 'en',
      titleVi: 'TOEIC Speaking 01',
      path: '/packs/exams/toeic-speaking-01.json',
    },
    {
      id: 'ielts-speaking-01',
      examType: 'ielts_speaking',
      language: 'en',
      titleVi: 'IELTS Speaking 01',
      path: '/packs/exams/ielts-speaking-01.json',
    },
  ],
  studyPaths: [],
} as unknown as PackManifest;

function seed(extra: { completed?: string[]; favorites?: string[]; examId?: string } = {}) {
  useAppStore.setState({
    isSecureContext: true,
    apiKeys: [KEY],
    activeKeyId: 'k',
    manifest,
    selectedExamId: extra.examId,
    catalogsByLanguage: { en: CATALOG },
    settings: {
      ...useAppStore.getState().settings,
      preferredLanguage: 'en',
      preferredBand: 'A1',
      completedSituationIds: extra.completed ?? [],
      favoriteSituationIds: extra.favorites ?? [],
    },
  });
}

describe('Explore v1.7 (UX-1.7)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetUiEphemeralStoreForTesting();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('draws the three sections as sticker tiles whose tab names stay the plain labels', () => {
    seed({ completed: ['en-a1-001'], favorites: ['en-a1-002', 'en-b1-001'] });
    render(<ExploreScreen onOpenKeyVault={() => undefined} />);
    const tablist = screen.getByRole('tablist', { name: 'Mục Khám phá' });
    expect(tablist).toHaveAttribute('data-variant', 'tiles');
    const catalogTab = screen.getByRole('tab', { name: 'Kho tình huống' });
    expect(catalogTab).toHaveAttribute('aria-selected', 'true');
    // The selected tile takes its family pair; the hint is decorative.
    expect(catalogTab.className).toContain('var(--family-talk-bg)');
    expect(within(catalogTab).getByText('Tình huống theo cấp')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(screen.getByRole('tab', { name: 'Lộ trình' }).className).not.toContain('family-');
    expect(screen.getByTestId('explore-stat-spoken')).toHaveTextContent('1 đã nói');
    expect(screen.getByTestId('explore-stat-favorites')).toHaveTextContent('2 yêu thích');
  });

  it('shows the level hero with the spoken count, a labelled bar and per-level mini bars', () => {
    seed({ completed: ['en-a1-001', 'en-b1-001', 'en-b1-002'] });
    render(<CatalogBrowser />);
    const hero = screen.getByTestId('catalog-hero');
    expect(within(hero).getByTestId('catalog-level-completion')).toHaveTextContent('1/4');
    expect(within(hero).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
    expect(within(hero).getByRole('progressbar')).toHaveAccessibleName(
      'Đã nói 1/4 tình huống cấp A1',
    );
    expect(screen.getByTestId('catalog-level-bar-A1')).toHaveAttribute('aria-hidden', 'true');
    // B1 is fully spoken: its tab keeps the plain name and gains a check.
    const b1 = screen.getByRole('button', { name: 'B1' });
    expect(b1.querySelector('svg')).not.toBeNull();
  });

  it('"Bốc thăm" narrows the grid to one unspoken situation of the level via the #NNN search', () => {
    seed({ completed: ['en-a1-001', 'en-a1-002', 'en-a1-003'] });
    vi.spyOn(Math, 'random').mockReturnValue(0);
    render(<CatalogBrowser />);
    fireEvent.click(screen.getByTestId('catalog-surprise-btn'));
    expect(useUiEphemeralStore.getState().catalog).toMatchObject({
      query: '#004',
      scope: 'level',
      domain: 'all',
      status: 'all',
      page: 1,
    });
    expect(screen.getByTestId('catalog-card-en-a1-004')).toBeInTheDocument();
    expect(screen.queryByTestId('catalog-card-en-a1-001')).toBeNull();
  });

  it('colours each situation card band by its domain family', () => {
    seed();
    render(<CatalogBrowser />);
    expect(screen.getByTestId('catalog-card-en-a1-001')).toHaveAttribute('data-family', 'talk');
    expect(screen.getByTestId('catalog-card-en-a1-002')).toHaveAttribute('data-family', 'exam');
    // The start button is the card's one big sticker action.
    expect(screen.getByTestId('catalog-start-btn-en-a1-001').className).toContain(
      'll-btn--sticker',
    );
  });

  it('gives every speaking domain an icon and a family, and paints the active chip with it', () => {
    expect(Object.keys(DOMAIN_VISUALS).sort()).toEqual([...SPEAKING_DOMAINS].sort());
    render(<CatalogDomainChips selectedDomain="job_interview" onSelect={() => undefined} />);
    const chip = screen.getByTestId('catalog-domain-job_interview');
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(chip.className).toContain('var(--family-exam-bg)');
    expect(screen.getByTestId('catalog-domain-all').className).not.toContain('var(--ink)');
  });

  it('keeps level tabs named by their label when no progress is passed', () => {
    render(
      <CatalogLevelTabs
        levelSpecs={[{ key: 'A1', label: 'A1' }]}
        selectedLevelKey="A1"
        onSelect={() => undefined}
      />,
    );
    expect(screen.getByRole('button', { name: 'A1' })).toBeInTheDocument();
    expect(screen.queryByTestId('catalog-level-bar-A1')).toBeNull();
  });

  it('turns the exam tab into an exam room: count, selected chip and highlighted pick', () => {
    seed({ examId: 'ielts-speaking-01' });
    useUiEphemeralStore.getState().setExploreTab('exams');
    render(<ExploreScreen onOpenKeyVault={() => undefined} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Đề thi mô phỏng' })).toBeInTheDocument();
    expect(screen.getByTestId('explore-exams-count')).toHaveTextContent('2 đề sẵn sàng');
    expect(screen.getByText('Đang chọn: IELTS Speaking 01')).toBeInTheDocument();
    const picked = screen.getByTestId('explore-exam-select-ielts-speaking-01');
    expect(picked).toHaveAttribute('aria-pressed', 'true');
    expect(picked.className).toContain('var(--highlight)');
    expect(screen.getByTestId('explore-exam-ielts-speaking-01')).toHaveTextContent('IELTS');
    expect(screen.getByTestId('explore-exam-toeic-speaking-01')).toHaveTextContent(
      'Mục tiêu TOEIC 140+',
    );
  });
});

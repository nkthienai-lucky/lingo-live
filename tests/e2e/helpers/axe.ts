import AxeBuilder from '@axe-core/playwright';
import type { Page, TestInfo } from '@playwright/test';

/** WCAG 2.2 AA rule tags scanned by every UX v2 accessibility check (`UX-XC-50`). */
export const AXE_WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] as const;

export type AxeImpact = 'minor' | 'moderate' | 'serious' | 'critical';

export interface AxeViolationSummary {
  id: string;
  impact: AxeImpact | null;
  help: string;
  nodes: number;
  /** First few CSS selectors only; never node HTML (may contain transcripts or keys). */
  targets: string[];
}

export interface AxeScanSummary {
  label: string;
  url: string;
  passes: number;
  /** Rules axe could not decide automatically (e.g. contrast over gradients); manual review. */
  incomplete: number;
  violations: AxeViolationSummary[];
  /** Violation rule count per impact. */
  byImpact: Record<AxeImpact, number>;
  /** `serious` + `critical` rules, the number the UX v2 ratchet must never increase. */
  seriousOrCritical: number;
}

export interface AxeScanOptions {
  /** CSS selector(s) to restrict the scan to (e.g. an open dialog). */
  include?: string[];
  exclude?: string[];
  disableRules?: string[];
}

/** Runs axe-core (WCAG 2.2 AA) against `page`; returns a compact, content-free summary. */
export async function scanAxe(
  page: Page,
  label: string,
  options: AxeScanOptions = {},
): Promise<AxeScanSummary> {
  // Contrast is computed from live colours: a CSS transition still in flight (WebKit starts them
  // late) blends foreground/background and yields a different node count on every run.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => null))),
  );
  let builder = new AxeBuilder({ page }).withTags([...AXE_WCAG_TAGS]);
  for (const selector of options.include ?? []) {
    builder = builder.include(selector);
  }
  for (const selector of options.exclude ?? []) {
    builder = builder.exclude(selector);
  }
  if (options.disableRules?.length) {
    builder = builder.disableRules(options.disableRules);
  }
  const results = await builder.analyze();

  const byImpact: Record<AxeImpact, number> = { minor: 0, moderate: 0, serious: 0, critical: 0 };
  const violations = results.violations.map<AxeViolationSummary>((violation) => {
    const impact = (violation.impact ?? null) as AxeImpact | null;
    if (impact) {
      byImpact[impact] += 1;
    }
    return {
      id: violation.id,
      impact,
      help: violation.help,
      nodes: violation.nodes.length,
      targets: violation.nodes.slice(0, 3).map((node) => node.target.join(' ')),
    };
  });

  return {
    label,
    url: page.url(),
    passes: results.passes.length,
    incomplete: results.incomplete.length,
    violations,
    byImpact,
    seriousOrCritical: byImpact.serious + byImpact.critical,
  };
}

/** Attaches the scan as JSON to the Playwright report so baselines can be copied from CI. */
export async function attachAxeSummary(testInfo: TestInfo, summary: AxeScanSummary): Promise<void> {
  await testInfo.attach(`axe-${summary.label}.json`, {
    body: JSON.stringify(summary, null, 2),
    contentType: 'application/json',
  });
}

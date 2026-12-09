import axe from 'axe-core';

/**
 * Runs axe-core in jsdom and returns `serious`/`critical` violation rule ids (`UX-XC-50`).
 * `color-contrast` is disabled because jsdom has no layout/cascade; contrast is covered by
 * `ContrastTokens` and the Playwright axe smoke.
 */
export async function seriousAxeViolations(container: Element): Promise<string[]> {
  const result = await axe.run(container, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => v.id);
}

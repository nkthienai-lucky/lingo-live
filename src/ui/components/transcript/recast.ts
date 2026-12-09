const RECAST_REGEX = /\[RECAST:\s*([^\]]+)\]/gi;

function stripIncompleteRecastPrefix(text: string): string {
  return text
    .replace(/\[RECAST(?::[^\]]*)?$/i, '')
    .replace(/\[(?:R(?:E(?:C(?:A(?:S(?:T)?)?)?)?)?)?$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Splits `[RECAST: ...]` coaching markers out of an AI turn; `stripIncomplete` hides a half-streamed marker. */
export function extractRecastSegments(
  text: string,
  stripIncomplete = false,
): { mainText: string; recasts: string[] } {
  const recasts: string[] = [];
  let mainText = text
    .replace(RECAST_REGEX, (_match, sentence: string) => {
      const cleaned = sentence.trim();
      if (cleaned.length > 0) {
        recasts.push(cleaned);
      }
      return '';
    })
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (stripIncomplete) {
    mainText = stripIncompleteRecastPrefix(mainText);
  }
  return { mainText, recasts };
}

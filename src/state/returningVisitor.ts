const KEY = 'lingo.returning';

/** True once a previous visit finished booting (device-local hint only; never holds user data). */
export function isReturningVisitor(): boolean {
  try {
    return globalThis.localStorage?.getItem(KEY) === '1';
  } catch {
    return true; // storage unavailable: take the conservative skeleton path
  }
}

export function markReturningVisitor(): void {
  try {
    globalThis.localStorage?.setItem(KEY, '1');
  } catch {
    // Optional hint; ignore storage failures.
  }
}

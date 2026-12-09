/** True where the app can deep-link to its own OS settings page (native Capacitor builds only). */
export function canOpenAppSettings(): boolean {
  return import.meta.env?.VITE_TARGET === 'capacitor';
}

/**
 * Opens the OS settings page of this app so a denied microphone permission can be re-enabled
 * (`UX-XC-28`; Android "App info", iOS "Settings > LingoLive"). Resolves `false` where unsupported.
 */
export async function openAppSettings(): Promise<boolean> {
  if (import.meta.env?.VITE_TARGET !== 'capacitor') {
    return false;
  }
  try {
    const { getDefaultLingoAudioPlugin } = await import('../capacitor/LingoAudioPlugin');
    const plugin = getDefaultLingoAudioPlugin();
    if (typeof plugin.openAppSettings !== 'function') {
      return false;
    }
    await plugin.openAppSettings();
    return true;
  } catch {
    return false;
  }
}

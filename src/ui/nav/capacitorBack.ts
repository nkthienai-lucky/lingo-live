import { App } from '@capacitor/app';

export interface NativeBack {
  /** Registers the hardware Back listener; resolves to its remover. */
  listen: (onBack: (canGoBack: boolean) => void) => Promise<() => void>;
  exitApp: () => void;
}

/**
 * Android hardware Back (`UX-XC-40`). Loaded only by the native (`capacitor`) build through
 * `useBackButton`; the web entry never references `@capacitor/*`.
 */
export const nativeBack: NativeBack = {
  async listen(onBack) {
    const handle = await App.addListener('backButton', ({ canGoBack }) => onBack(canGoBack));
    return () => void handle.remove();
  },
  exitApp() {
    void App.exitApp();
  },
};

export default nativeBack;

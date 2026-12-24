// Android / iOS app (Capacitor). The same web build runs inside the app; these
// helpers switch the few things that must behave differently there.
import { Capacitor, registerPlugin } from '@capacitor/core';

/** True inside the More Shop app from Google Play / App Store (not in a browser). */
export const isNativeApp: boolean = Capacitor.isNativePlatform();

/** Native print dialog (Android PrintManager) for the page; see MainActivity / PrintPlugin. */
interface PrinterPlugin { print(opts: { name?: string }): Promise<void> }
export const NativePrinter = registerPlugin<PrinterPlugin>('Printer');

const isExternal = (href: string) => {
  try {
    const u = new URL(href, window.location.href);
    return /^https?:$/.test(u.protocol) && u.host !== window.location.host;
  } catch { return false; }
};

/** Open a web page outside the app (system browser / Chrome Custom Tab). */
export async function openExternal(url: string) {
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url });
}

/**
 * App-only setup, called once at start:
 * - links to other websites (LINE, Google Drive, Maps, receipts …) open in the browser, not inside the app
 * - the Android back button goes back a page, and closes the app on the first screen
 */
export function installNative() {
  if (!isNativeApp) return;
  document.documentElement.classList.add('native-app');
  // In the app the page sits between the status bar and the navigation bar (no drawing under them).
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp) vp.setAttribute('content', (vp.getAttribute('content') || '').replace(/,?\s*viewport-fit=cover/, ''));
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || a.hasAttribute('download') || !isExternal(a.href)) return;
    e.preventDefault();
    void openExternal(a.href);
  }, true);
  const open = window.open.bind(window);
  window.open = ((url?: string | URL, target?: string, features?: string) => {
    const href = url ? String(url) : '';
    if (href && isExternal(href)) { void openExternal(href); return null; }
    return open(url, target, features);
  }) as typeof window.open;
  void import('@capacitor/app').then(({ App }) => {
    void App.addListener('backButton', ({ canGoBack }) => {
      // An open dialog closes first (dialogs listen for Escape).
      if (document.querySelector('[role="dialog"]')) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        return;
      }
      const home = !window.location.hash || window.location.hash === '#/' || window.location.hash === '#';
      if (canGoBack && !home) window.history.back();
      else void App.minimizeApp();
    });
  });
}

const toBase64 = (blob: Blob) => new Promise<string>((ok, bad) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] ?? '');
  r.onerror = () => bad(r.error);
  r.readAsDataURL(blob);
});

/**
 * In the app a page cannot "download" a file, so the file is saved in the app and the
 * Android share sheet opens (save to Files / Drive, or send in LINE). Returns false in a browser.
 */
export async function shareFile(blob: Blob, fileName: string, text?: string): Promise<boolean> {
  if (!isNativeApp) return false;
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const path = fileName.replace(/[\\/:*?"<>|]+/g, '-');
  const { uri } = await Filesystem.writeFile({ path, data: await toBase64(blob), directory: Directory.Cache });
  try { await Share.share({ files: [uri], title: fileName, text }); } catch { /* closed the share sheet */ }
  return true;
}

/** Share a link with the Android share sheet. Returns false in a browser. */
export async function shareLink(url: string, title: string, text?: string): Promise<boolean> {
  if (!isNativeApp) return false;
  const { Share } = await import('@capacitor/share');
  try { await Share.share({ url, title, text }); } catch { /* closed */ }
  return true;
}

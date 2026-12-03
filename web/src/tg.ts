// Thin wrapper over the Telegram WebApp SDK with a browser/dev fallback.
type TG = {
  initData: string; initDataUnsafe?: { user?: { language_code?: string }; start_param?: string };
  ready(): void; expand(): void; setHeaderColor?(c: string): void; setBackgroundColor?(c: string): void;
  HapticFeedback?: { impactOccurred(s: string): void; notificationOccurred(s: string): void; selectionChanged(): void };
  openTelegramLink?(u: string): void; shareMessage?(id: string, cb?: (sent: boolean) => void): void; isVersionAtLeast?(v: string): boolean; openLink?(u: string): void; colorScheme?: string;
};
export const tg: TG | undefined = (window as unknown as { Telegram?: { WebApp?: TG } }).Telegram?.WebApp;
const qs = new URLSearchParams(location.search);
export const inTelegram = !!tg?.initData;
export const devUser = qs.get('dev'); // e.g. ?dev=42:Alice  (only works when the server runs with DEV_AUTH=1)
export const devRef = qs.get('ref') ?? undefined;
export const lang = qs.get('lang') ?? tg?.initDataUnsafe?.user?.language_code ?? navigator.language ?? 'en';

// Theme: follow Telegram's colour scheme (dark/light), fall back to the OS setting. ?theme=light|dark forces it (screenshots).
const BG = { dark: '#0f0f10', light: '#ffffff' } as const;
export function applyTheme() {
  const forced = qs.get('theme');
  const scheme = forced === 'light' || forced === 'dark' ? forced : inTelegram && tg?.colorScheme === 'light' ? 'light' : inTelegram && tg?.colorScheme === 'dark' ? 'dark' : matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = scheme;
  tg?.setHeaderColor?.(BG[scheme]); tg?.setBackgroundColor?.(BG[scheme]);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', BG[scheme]);
}
export function init() {
  tg?.ready(); tg?.expand();
  applyTheme();
  (tg as unknown as { onEvent?(e: string, f: () => void): void } | undefined)?.onEvent?.('themeChanged', applyTheme);
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', applyTheme);
}
export const haptic = (kind: 'light' | 'success' | 'error' | 'select' = 'light') => {
  const h = tg?.HapticFeedback; if (!h) return;
  if (kind === 'success' || kind === 'error') h.notificationOccurred(kind); else if (kind === 'select') h.selectionChanged(); else h.impactOccurred('light');
};
export function shareLink(url: string, text: string) {
  const u = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  if (tg?.openTelegramLink) tg.openTelegramLink(u); else window.open(u, '_blank');
}
export function openExternal(url: string) { if (tg?.openLink) tg.openLink(url); else window.open(url, '_blank'); }
export function startParamRef(): string | undefined {
  const sp = tg?.initDataUnsafe?.start_param; return sp?.startsWith('ref_') ? sp : undefined;
}

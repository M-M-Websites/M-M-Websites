// Globals the site's browser scripts use that the standard DOM types don't describe.
interface Window {
  /** Contact settings from assets/js/config.js */
  MM_CONFIG?: Record<string, unknown>;
  /** Tests shorten the form's send timeout with this */
  MM_SEND_TIMEOUT_MS?: number;
}
interface Navigator {
  /** Network Information API (Chromium only): Save-Data and connection type */
  connection?: { saveData?: boolean; effectiveType?: string };
}
interface EventTarget {
  /** main.js calls closest() on event targets, guarding where the target may not be an element */
  closest?(selectors: string): Element | null;
}

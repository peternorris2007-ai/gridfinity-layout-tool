const FRAME_ID = 'quote-print-frame';

/** Prints once the document's own fonts are in, or the PDF gets the fallback ones. */
function printWhenReady(win: Window): void {
  // Missing in test DOMs and old browsers, whatever the types say.
  const fonts = win.document.fonts as FontFaceSet | undefined;
  if (!fonts || fonts.status === 'loaded') win.print();
  else void fonts.ready.then(() => win.print());
}

/**
 * Chrome on Android prints the whole page even when an iframe asks, so there the
 * document gets its own tab. Returns false when the browser blocks the tab.
 */
function printInNewTab(html: string, title: string): boolean {
  const tab = window.open('', '_blank');
  if (!tab) return false;
  tab.document.open();
  tab.document.write(html);
  tab.document.title = title;
  // After open(), which drops every listener on the window.
  tab.addEventListener('load', () => printWhenReady(tab), { once: true });
  tab.document.close();
  return true;
}

/**
 * Print a standalone HTML document without the app around it. A hidden iframe
 * keeps the app's own print stylesheet (which prints the layout) out of it.
 * Browsers name a saved PDF after the page title, so the app's title is
 * swapped while the dialog is open.
 */
export function printDocument(html: string, title: string): void {
  if (/Android/i.test(navigator.userAgent) && printInNewTab(html, title)) return;
  document.getElementById(FRAME_ID)?.remove();
  const iframe = document.createElement('iframe');
  iframe.id = FRAME_ID;
  iframe.setAttribute('aria-hidden', 'true');
  iframe.tabIndex = -1;
  iframe.style.cssText =
    'position:fixed;right:0;bottom:0;width:210mm;height:297mm;border:0;opacity:0;pointer-events:none;';
  const previousTitle = document.title;

  iframe.addEventListener(
    'load',
    () => {
      const win = iframe.contentWindow;
      if (!win) return;
      document.title = title;
      // Safari may never fire afterprint; the frame is then replaced on the next print.
      win.addEventListener(
        'afterprint',
        () => {
          document.title = previousTitle;
          setTimeout(() => iframe.remove(), 0);
        },
        { once: true }
      );
      win.focus();
      printWhenReady(win);
    },
    { once: true }
  );
  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}

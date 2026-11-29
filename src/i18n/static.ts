import { localeDef, t } from './index';

/**
 * Fills the fixed text under `root` from the current language: `data-i18n` sets an element's text,
 * `data-i18n-html` its markup (for strings with key caps), and `data-i18n-aria` / `data-i18n-title`
 * set those attributes. It also sets the document's `<html lang>` (the whole page, whatever `root`
 * is) so the CSS picks the right CJK font; filling a part of the page in another language than the
 * current one is not supported.
 */
export function applyStaticText(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t(el.dataset.i18n!);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-html]')) el.innerHTML = t(el.dataset.i18nHtml!);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria!));
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle!);
  document.documentElement.lang = localeDef().tag;
}

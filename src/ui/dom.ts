/** The element with this id; throws if the page markup is missing it. */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id} in index.html`);
  return el as T;
}

const lastText = new WeakMap<Element, string>();

/** Sets textContent only when it changed (the HUD updates every frame). */
export function setText(el: Element, value: string | number): void {
  const text = String(value);
  if (lastText.get(el) === text) return;
  lastText.set(el, text);
  el.textContent = text;
}

/** Restarts a CSS animation class on an element. */
export function replayAnimation(el: HTMLElement, className: string): void {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

const lastHtml = new WeakMap<Element, string>();

/** Sets innerHTML only when it changed. Callers pass markup they built from numbers and fixed text. */
export function setHtml(el: Element, html: string): void {
  if (lastHtml.get(el) === html) return;
  lastHtml.set(el, html);
  el.innerHTML = html;
}

/** A counter readout with its leading zeros dimmed, e.g. 7 in 3 digits: <span class="lz">00</span>7. */
export function readoutHtml(value: number, digits: number): string {
  const s = String(Math.max(0, Math.round(value)));
  const pad = Math.max(0, digits - s.length);
  return pad ? `<span class="lz">${'0'.repeat(pad)}</span>${s}` : s;
}

/** Text made safe to put in markup. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Key caps for a list of key labels. */
export function kbdHtml(labels: readonly string[]): string {
  return labels.map((l) => `<kbd>${escapeHtml(l)}</kbd>`).join('');
}

/**
 * The data attributes (dataset names) that identify a control across re-renders, in order: the
 * first set the focused element carries names it.
 */
const FOCUS_IDS: readonly (readonly string[])[] = [['stat', 'step'], ['preset'], ['aim'], ['remove'], ['arm'], ['scale'], ['action', 'cell'], ['locale']];

const dataAttr = (name: string, value: string) => `[data-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${value.replace(/["\\]/g, '\\$&')}"]`;

/**
 * Where focus goes after a re-render replaced the focused control (from its data attributes): the
 * same control, then a neighbor for when that one is gone or disabled (a stat's other step button,
 * the arsenal card of a weapon taken off a hardpoint). Empty when the control has no known identity.
 */
export function focusSelectors(data: Readonly<Record<string, string | undefined>>): string[] {
  const id = FOCUS_IDS.find((names) => names.every((n) => data[n] !== undefined));
  if (!id) return [];
  const out = [id.map((n) => dataAttr(n, data[n]!)).join('')];
  if (id[0] === 'stat') out.push(dataAttr('stat', data.stat!) + dataAttr('step', data.step === '1' ? '-1' : '1'));
  if (id[0] === 'remove') out.push(dataAttr('arm', data.remove!));
  return out;
}

/**
 * Runs `render` (which may replace `root`'s markup) and, if that removed the focused control inside
 * `root`, focuses its replacement (`focusSelectors`), so keyboard focus does not fall to the page.
 */
export function keepFocus(root: HTMLElement, render: () => void): void {
  const active = document.activeElement;
  const selectors = active instanceof HTMLElement && root.contains(active) ? focusSelectors(active.dataset) : [];
  render();
  if (selectors.length === 0 || active!.isConnected) return;
  for (const s of selectors) {
    const el = root.querySelector<HTMLElement>(s);
    if (el && !el.matches(':disabled')) return el.focus({ preventScroll: true });
  }
}

/** The full-screen error box (boot failure, or a game that keeps failing): `title`, then the error's message. */
export function showFatalError(title: string, err: unknown): void {
  const box = document.createElement('div');
  box.className = 'fatal-error';
  box.textContent = `${title}\n\n${err instanceof Error ? err.message : String(err)}`;
  document.body.appendChild(box);
}

/** The parts of a `KeyboardEvent` the key rules read. */
export interface KeyPress {
  /** `KeyboardEvent.key`, lowercased (' ' is Space). */
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly altKey?: boolean;
  readonly metaKey?: boolean;
}

/** Physical keys (`KeyboardEvent.code`) whose key, on a US layout, is not their code's last letter or digit. */
const CODE_KEYS: Readonly<Record<string, string>> = {
  Space: ' ',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Comma: ',',
  Period: '.',
  Slash: '/',
  NumpadAdd: '+',
  NumpadSubtract: '-',
  Enter: 'enter',
  NumpadEnter: 'enter',
  Escape: 'escape',
  Tab: 'tab',
  Backspace: 'backspace',
  ShiftLeft: 'shift',
  ShiftRight: 'shift',
  ArrowUp: 'arrowup',
  ArrowDown: 'arrowdown',
  ArrowLeft: 'arrowleft',
  ArrowRight: 'arrowright',
};

/**
 * The key a press means, as bindings name it (`KeyboardEvent.key` lowercased). With a Japanese,
 * Chinese or Korean input method on, letters arrive as "Process" (or "Unidentified"); then the
 * physical key (`code`) gives it: KeyA → 'a', Digit1 → '1', Space → ' '.
 */
export function keyOf(key: string, code = ''): string {
  const k = key.toLowerCase();
  if (k !== 'process' && k !== 'unidentified') return k;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (/^(Digit|Numpad)\d$/.test(code)) return code.slice(-1);
  return CODE_KEYS[code] ?? k;
}

/** Named keys (besides printable characters) that count as a deliberate "go on". */
const SKIP_NAMED = new Set(['enter', 'escape', 'backspace', 'delete', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);

/** Whether Ctrl, Alt or Meta is held: the press belongs to the browser or the system (Ctrl+R, Alt+Tab). */
export function withSystemModifier(p: KeyPress): boolean {
  return !!(p.ctrlKey || p.altKey || p.metaKey);
}

/** Modifier keys pressed on their own (they set their own flag: Ctrl sets ctrlKey). */
const SYSTEM_MODIFIERS = new Set(['control', 'alt', 'meta', 'os', 'altgraph']);

/**
 * Whether a press during play is a browser or system shortcut (Ctrl+R, Ctrl+D, Alt+1): Ctrl, Alt
 * or Meta is held and the key is not that modifier itself. The game leaves these to the browser.
 */
export function isSystemShortcut(p: KeyPress): boolean {
  return withSystemModifier(p) && !SYSTEM_MODIFIERS.has(p.key);
}

/**
 * Whether a key press skips ahead (the launch sequence, the wait before the result card): a printable
 * key, Enter, Esc, Backspace, Delete or an arrow, with no Ctrl, Alt or Meta held. Modifier keys on
 * their own, Tab, function keys and media or browser keys do not.
 */
export function isSkipKey(p: KeyPress): boolean {
  return !withSystemModifier(p) && (p.key.length === 1 || SKIP_NAMED.has(p.key));
}

/** What a key press does on the result card: Space or Enter sorties again, Esc goes back, anything else nothing. */
export function resultKeyAction(p: KeyPress): 'confirm' | 'back' | null {
  if (withSystemModifier(p)) return null;
  if (p.key === 'escape') return 'back';
  return p.key === 'enter' || p.key === ' ' ? 'confirm' : null;
}

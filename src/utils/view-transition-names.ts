import { createLogger } from './logger.ts';

const log = createLogger('ViewTransition');

/**
 * Returns every `view-transition-name` computed in `doc` that more than one
 * element claims.
 *
 * A duplicate name makes the browser abort the transition with an opaque
 * console error, so the page silently loses its animation. The check is cheap
 * and runs only in development.
 */
export function findDuplicateViewTransitionNames(doc: Document): Map<string, Element[]> {
  const byName = new Map<string, Element[]>();

  for (const el of Array.from(doc.querySelectorAll('*'))) {
    const name = doc.defaultView?.getComputedStyle(el).getPropertyValue('view-transition-name');
    if (!name || name === 'none' || name === 'auto') continue;
    const holders = byName.get(name) ?? [];
    holders.push(el);
    byName.set(name, holders);
  }

  return new Map([...byName].filter(([, holders]) => holders.length > 1));
}

/**
 * Warns once per duplicate `view-transition-name` in development.
 * Deferred to an idle callback so it never competes with the first paint.
 */
export function warnOnDuplicateViewTransitionNames(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const scan = () => {
    for (const [name, holders] of findDuplicateViewTransitionNames(document)) {
      log.warn(`view-transition-name "${name}" is claimed by ${holders.length} elements`, holders);
    }
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(scan, { timeout: 2000 });
  } else {
    window.setTimeout(scan, 0);
  }
}

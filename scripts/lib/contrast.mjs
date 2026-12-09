/**
 * Text contrast measurement shared by scripts/audit-contrast.mjs (static shells)
 * and e2e/specs/contrast.spec.js (populated pages).
 *
 * `measurePage` is serialized into the browser by page.evaluate(), so it must
 * not close over anything from module scope.
 */

/** Runs in the page: every visible text node's colour against its painted background. */
export function measurePage() {
  const rgb = (value) => {
    const parts = value.match(/[\d.]+/g);
    return parts ? parts.map(Number) : null;
  };
  const channel = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const composite = (fg, bg) => {
    const a = fg[3] ?? 1;
    return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a)];
  };
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  // The painted backdrop of an element is the composite of every ancestor
  // background, bottom-up. Gradients cannot be sampled without rendering, so
  // they are reported separately instead of guessed at.
  const backdrop = (el) => {
    const layers = [];
    let gradient = false;
    for (let node = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== 'none') gradient = true;
      const bg = rgb(style.backgroundColor);
      if (bg && (bg[3] ?? 1) > 0) layers.push(bg);
      if ((bg?.[3] ?? 0) === 1) break;
    }
    let result = [255, 255, 255];
    for (let i = layers.length - 1; i >= 0; i--) result = composite(layers[i], result);
    return { color: result, gradient };
  };

  const path = (el) => {
    const parts = [];
    for (
      let node = el;
      node && node !== document.body && parts.length < 4;
      node = node.parentElement
    ) {
      parts.unshift(
        node.tagName.toLowerCase() +
          (node.className && typeof node.className === 'string'
            ? '.' + node.className.trim().split(/\s+/).slice(0, 2).join('.')
            : '')
      );
    }
    return parts.join(' > ');
  };

  const failures = [];
  let checked = 0;
  let skipped = 0;

  for (const el of document.body.querySelectorAll('*')) {
    const text = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .join(' ')
      .trim();
    if (!text) continue;

    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0)
      continue;
    if (box.width === 0 || box.height === 0) continue;
    if (el.closest('[aria-hidden="true"]')) continue;

    const fg = rgb(style.color);
    if (!fg) continue;
    const back = backdrop(el);
    if (back.gradient) {
      skipped++;
      continue;
    }

    const size = parseFloat(style.fontSize);
    const weight = Number(style.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const required = large ? 3 : 4.5;
    const ratio = contrast(composite(fg, back.color), back.color);
    checked++;
    if (ratio + 0.005 < required) {
      failures.push({
        ratio: Number(ratio.toFixed(2)),
        required,
        size,
        weight,
        text: text.slice(0, 60),
        color: style.color,
        background: `rgb(${back.color.map(Math.round).join(' ')})`,
        selector: path(el),
      });
    }
  }
  return { checked, skipped, failures };
}

/** Measure the current state of a Playwright page; returns only the failures. */
export async function measureContrast(tab) {
  const { failures } = await tab.evaluate(measurePage);
  return failures;
}

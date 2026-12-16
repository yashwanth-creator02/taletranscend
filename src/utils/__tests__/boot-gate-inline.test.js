// Contract for the parser-blocking boot gate (src/utils/boot-gate-inline.js).
// The file ships as a classic inline <script> injected into every page's <head>
// by scripts/vite-plugin-shell-template.mjs. It hides content until body.booted
// and reveals early only on a same-origin internal navigation that can run a
// cross-document View Transition.
//
// The gate's observable behaviour at import time is "register an early reveal
// listener or not", so these tests capture registration rather than dispatching
// on a shared document (stale listeners would leak between cases).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const FILE = '../boot-gate-inline.js';
const realAdd = document.addEventListener.bind(document);

let earlyReveals = [];

function setReferrer(value) {
  Object.defineProperty(document, 'referrer', { value, configurable: true });
}

function setPageSwap(supported) {
  if (supported) {
    Object.defineProperty(window, 'PageSwapEvent', {
      value: function PageSwapEvent() {},
      configurable: true,
    });
  } else {
    delete window.PageSwapEvent;
  }
}

async function importGate() {
  vi.resetModules();
  await import(FILE);
  return earlyReveals;
}

function reveal(listener) {
  document.body.className = '';
  listener();
  return document.body.classList.contains('booted');
}

describe('boot gate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.className = '';
    earlyReveals = [];
    document.addEventListener = (type, fn, options) => {
      if (type === 'DOMContentLoaded') earlyReveals.push(fn);
      return realAdd(type, fn, options);
    };
  });

  afterEach(() => {
    document.addEventListener = realAdd;
    vi.useRealTimers();
    delete window.PageSwapEvent;
    setReferrer('');
  });

  const origin = () => window.location.origin;

  it('reveals early for a same-origin navigation with support', async () => {
    setPageSwap(true);
    setReferrer(`${origin()}/library.html`);
    const listeners = await importGate();
    expect(listeners).toHaveLength(1);
    expect(reveal(listeners[0])).toBe(true);
  });

  it('keeps the curtain for a cross-origin referrer', async () => {
    setPageSwap(true);
    setReferrer('https://elsewhere.example/library.html');
    expect(await importGate()).toHaveLength(0);
  });

  it('keeps the curtain for a lookalike origin prefix', async () => {
    setPageSwap(true);
    setReferrer(`${origin()}.evil.example/library.html`);
    expect(await importGate()).toHaveLength(0);
  });

  it('keeps the curtain without cross-document support', async () => {
    setPageSwap(false);
    setReferrer(`${origin()}/library.html`);
    expect(await importGate()).toHaveLength(0);
  });

  it('keeps the curtain with no referrer (cold load)', async () => {
    setPageSwap(true);
    setReferrer('');
    expect(await importGate()).toHaveLength(0);
  });

  it('keeps the curtain for a malformed referrer', async () => {
    setPageSwap(true);
    setReferrer('::::not a url::::');
    expect(await importGate()).toHaveLength(0);
  });

  it('falls back to revealing after 1500ms', async () => {
    setPageSwap(true);
    setReferrer('https://elsewhere.example/');
    await importGate();
    expect(document.body.classList.contains('booted')).toBe(false);
    vi.advanceTimersByTime(1500);
    expect(document.body.classList.contains('booted')).toBe(true);
  });

  it('never hides an already-booted page', async () => {
    document.body.className = 'booted';
    setPageSwap(true);
    setReferrer('');
    await importGate();
    vi.advanceTimersByTime(1500);
    expect(document.body.classList.contains('booted')).toBe(true);
  });
});

// src/pages/profile/__tests__/layout-mode.test.js
import { describe, it, expect } from 'vitest';
import { resolveLayoutMode } from '../layout.js';

describe('resolveLayoutMode', () => {
  it('is one column below the md breakpoint', () => {
    expect(resolveLayoutMode(767, 430, 340)).toBe('one');
    expect(resolveLayoutMode(420, 430, 340)).toBe('one');
  });

  it('is two columns from md up to the lg breakpoint', () => {
    expect(resolveLayoutMode(768, 430, 340)).toBe('two');
    expect(resolveLayoutMode(1112, 430, 340)).toBe('two');
    expect(resolveLayoutMode(1199, 430, 340)).toBe('two');
  });

  it('is three columns at lg when the centre keeps 320px', () => {
    expect(resolveLayoutMode(1200, 430, 340)).toBe('three');
    expect(resolveLayoutMode(1600, 430, 340)).toBe('three');
  });

  it('drops to two columns at lg when widened panels starve the centre', () => {
    // 1200 - 520 - 500 - 8 = 172px centre: the metric cards used to overflow here.
    expect(resolveLayoutMode(1200, 520, 500)).toBe('two');
    expect(resolveLayoutMode(1400, 520, 500)).toBe('three');
  });
});

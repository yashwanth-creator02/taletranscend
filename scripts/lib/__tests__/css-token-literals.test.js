import { describe, it, expect } from 'vitest';
import { tokeniseValue } from '../css-token-literals.mjs';
import { migrate } from '../../migrate-css-literals.mjs';

describe('tokeniseValue', () => {
  it('maps a literal that is exactly a rung', () => {
    expect(tokeniseValue('padding', '0.5rem')).toEqual([{ literal: '0.5rem', token: '--space-2' }]);
    expect(tokeniseValue('gap', '8px')).toEqual([{ literal: '8px', token: '--space-2' }]);
  });

  it('maps a shorthand declaration part by part', () => {
    const found = tokeniseValue('margin', '1rem 0');
    expect(found).toEqual([{ literal: '1rem', token: '--space-4' }]);
  });

  it('leaves values with no rung on the ladder alone', () => {
    expect(tokeniseValue('padding', '3px')).toBeNull();
    expect(tokeniseValue('padding', '1.125rem')).toBeNull();
  });

  it('treats px and rem spellings of the same step as one rung', () => {
    expect(tokeniseValue('padding', '1.25rem')).toEqual([
      { literal: '1.25rem', token: '--space-4-5' },
    ]);
    expect(tokeniseValue('padding', '20px')).toEqual([{ literal: '20px', token: '--space-4-5' }]);
  });

  it('refuses values it cannot safely decompose', () => {
    expect(tokeniseValue('padding', 'calc(1rem + 2px)')).toBeNull();
    expect(tokeniseValue('margin', '-1rem')).toBeNull();
    expect(tokeniseValue('border-radius', '50%')).toBeNull();
  });

  it('only claims spacing and radius properties', () => {
    expect(tokeniseValue('width', '0.5rem')).toBeNull();
  });
});

describe('migrate', () => {
  it('never rewrites a literal inside a longer one', () => {
    const { next, count } = migrate('.a {\n  padding: 16px 1.1rem;\n}');
    expect(next).toContain('padding: var(--space-4) 1.1rem;');
    expect(count).toBe(1);
  });

  it('leaves a declaration it cannot decompose byte for byte', () => {
    const source = '.a {\n  padding: calc(1rem + 2px);\n  margin: -1rem;\n}';
    expect(migrate(source).next).toBe(source);
  });

  it('rewrites every eligible declaration in a rule', () => {
    const { next } = migrate('.a {\n  padding: 0.5rem 0.75rem;\n  border-radius: 0.5rem;\n}');
    expect(next).toContain('padding: var(--space-2) var(--space-3);');
    expect(next).toContain('border-radius: var(--radius-sm);');
  });
});

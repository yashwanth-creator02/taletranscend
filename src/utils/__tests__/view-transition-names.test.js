// A duplicate view-transition-name aborts the browser's transition, so the
// development scan must find every duplicated name and ignore the defaults.
import { describe, it, expect, beforeEach } from 'vitest';
import { findDuplicateViewTransitionNames } from '../view-transition-names.ts';

const style = (name) => {
  const el = document.createElement('div');
  el.style.viewTransitionName = name;
  return el;
};

describe('findDuplicateViewTransitionNames', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('reports a name claimed by two elements', () => {
    document.body.append(style('app-nav'), style('app-nav'));

    const duplicates = findDuplicateViewTransitionNames(document);

    expect([...duplicates.keys()]).toEqual(['app-nav']);
    expect(duplicates.get('app-nav')).toHaveLength(2);
  });

  it('ignores names claimed once and the none/auto defaults', () => {
    document.body.append(style('app-nav'), style('app-dock'), style('none'), style('auto'));

    expect(findDuplicateViewTransitionNames(document).size).toBe(0);
  });

  it('reports each duplicated name separately', () => {
    document.body.append(style('a'), style('a'), style('b'), style('b'), style('c'));

    expect([...findDuplicateViewTransitionNames(document).keys()].sort()).toEqual(['a', 'b']);
  });
});

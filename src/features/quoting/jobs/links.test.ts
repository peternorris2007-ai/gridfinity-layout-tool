// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { layoutId } from '@/core/types';
import { fingerprint, nextStep, readLinks, writeLink, type DrawerLink } from './links';

const link: DrawerLink = { jobId: 'j', drawerId: 'd', designIds: {}, inJob: 'a', here: 'b' };

beforeEach(() => localStorage.clear());

describe('links', () => {
  it('remembers and forgets', () => {
    writeLink(layoutId('l1'), link);
    writeLink(layoutId('l2'), link);
    writeLink(layoutId('l1'), null);
    expect(readLinks()).toEqual({ l2: link });
  });

  it('survives unreadable storage', () => {
    localStorage.setItem('quoting-job-links', '{');
    expect(readLinks()).toEqual({});
  });
});

describe('nextStep', () => {
  it.each([
    ['a', 'b', 'none'],
    ['a', 'x', 'send'],
    ['x', 'b', 'fetch'],
    ['x', 'y', 'split'],
    ['x', 'x', 'agree'],
  ])('job %s, here %s: %s', (inJob, here, step) => {
    expect(nextStep(link, inJob, here)).toBe(step);
  });
});

describe('fingerprint', () => {
  const drawer = { name: 'A', layout: { x: 1, y: [1, { b: 2, a: 1 }] }, figures: {} };

  it('ignores the order of fields and fields without a value', () => {
    const same = { figures: {}, layout: { y: [1, { a: 1, b: 2 }], z: undefined, x: 1 }, name: 'A' };
    expect(fingerprint(same)).toBe(fingerprint(drawer));
  });

  it('sees a change of name, layout or figures', () => {
    const others = [
      { ...drawer, name: 'B' },
      { ...drawer, layout: { x: 2, y: drawer.layout.y } },
      { ...drawer, figures: { row: { grams: 1, hours: 1 } } },
    ];
    expect(new Set([drawer, ...others].map(fingerprint)).size).toBe(4);
  });
});

import { describe, expect, it } from 'vitest';
import { mergeDocs, same } from './merge';

const keepBoth = (item: { id: string }) => ({ ...item, id: `${item.id}-other` });
const merge = (base: unknown, local: unknown, server: unknown) =>
  mergeDocs(base, local, server, keepBoth);

describe('mergeDocs', () => {
  it('keeps what each side changed', () => {
    const base = { client: 'A', phone: '1', rates: { a: 1, b: 1 } };
    expect(
      merge(
        base,
        { client: 'A2', phone: '1', rates: { a: 2, b: 1 } },
        { client: 'A', phone: '2', rates: { a: 1, b: 3 } }
      )
    ).toEqual({ client: 'A2', phone: '2', rates: { a: 2, b: 3 } });
  });

  it('adds drawers from both sides and takes the one edit of a shared drawer', () => {
    const base = { drawers: [{ id: 'a', v: 1 }] };
    expect(
      merge(
        base,
        { drawers: [{ id: 'a', v: 2 }, { id: 'b' }] },
        { drawers: [{ id: 'a', v: 1 }, { id: 'c' }] }
      )
    ).toEqual({ drawers: [{ id: 'a', v: 2 }, { id: 'c' }, { id: 'b' }] });
  });

  it('keeps both versions of a drawer changed on two devices', () => {
    expect(merge([{ id: 'a', v: 1 }], [{ id: 'a', v: 2 }], [{ id: 'a', v: 3 }])).toEqual([
      { id: 'a', v: 3 },
      { id: 'a-other', v: 2 },
    ]);
  });

  it('honours a removal unless the other side worked on the item since', () => {
    const base = [{ id: 'a', v: 1 }, { id: 'b' }];
    expect(merge(base, [{ id: 'b' }], [...base, { id: 'c' }])).toEqual([{ id: 'b' }, { id: 'c' }]);
    expect(merge(base, [{ id: 'b' }], [{ id: 'a', v: 9 }, { id: 'b' }])).toContainEqual({
      id: 'a',
      v: 9,
    });
  });
});

describe('same', () => {
  it('ignores key order and missing against undefined', () => {
    expect(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1, d: undefined })).toBe(true);
    expect(same([1], [1, 2])).toBe(false);
  });
});

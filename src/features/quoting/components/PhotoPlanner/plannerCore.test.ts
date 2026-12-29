import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PRINT_SETTINGS } from '@/shared/printSettings';
import { DEFAULT_PRICING_RATES } from '../../engine/rates';
import { newJob } from '../../jobs/job';
import { buildJobQuote } from '../../jobs/jobQuote';

type Point = [number, number];
interface PlannerCore {
  turnTo<T>(list: readonly T[], edge: number): T[];
  match(corners: Point[], w: number, d: number, img: object): { off: number; turned: boolean };
  likelySide(corners: Point[]): number;
  quarterTurns(corners: Point[]): number;
  uncross(corners: Point[]): Point[];
  PRESETS: Record<string, unknown>;
  toLayout(drawer: Record<string, unknown>): Record<string, unknown>;
  presetFor(name: string, nx: number, ny: number, top: number, levels: number): unknown[];
  arrangeLevels(
    items: unknown[],
    nx: number,
    ny: number,
    top: number,
    levels: number
  ): { left: string[] };
}

// The planner is served as it is, so it is read here the way the page reads it.
const Core = runInNewContext(
  `${readFileSync('public/planner/core.js', 'utf8')}\n;Core`,
  {}
) as PlannerCore;

const img = { w: 1500, h: 2000, f35: 26 };
/** Seen from straight above, the drawer's 310 mm across and its 644 mm up the photo. */
const upright: Point[] = [
  [440, 1644],
  [1060, 1644],
  [1060, 356],
  [440, 356],
];

describe('the front edge in a photo taken from the side', () => {
  it('sees that the sizes only fit with the front on a side', () => {
    expect(Core.match(upright, 644, 310, img).turned).toBe(true);
    expect(Core.match(upright, 310, 644, img).turned).toBe(false);
  });

  it('fits the same sizes once a side is the front', () => {
    for (const edge of [1, 3]) {
      const fit = Core.match(Core.turnTo(upright, edge), 644, 310, img);
      expect(fit.turned).toBe(false);
      expect(fit.off).toBeCloseTo(1, 1);
    }
  });

  it('expects the front at the side nearer to the camera', () => {
    const [fl, fr, br, bl] = upright as [Point, Point, Point, Point];
    expect(Core.likelySide([fl, [1060, 1750], [1060, 250], bl])).toBe(1);
    expect(Core.likelySide([[440, 1750], fr, br, [440, 250]])).toBe(3);
  });

  it('turns the photo until the front is at the bottom', () => {
    // Front at the bottom, right, top and left.
    const turns = [0, 1, 2, 3].map((edge) => Core.quarterTurns(Core.turnTo(upright, edge)));
    expect(turns).toEqual([0, 1, 2, 3]);
  });

  it('puts corners that were tapped in a mixed-up order back in order', () => {
    const [frontLeft, frontRight, backRight, backLeft] = upright;
    if (!frontLeft || !frontRight || !backRight || !backLeft) throw new Error('no corners');
    expect(Core.uncross([backRight, frontLeft, frontRight, backLeft])).toEqual(upright);
    expect(Core.uncross(upright)).toBe(upright);
  });

  it('leaves out of a ready-made drawer what does not fit', () => {
    for (const name of Object.keys(Core.PRESETS)) {
      const small = Core.presetFor(name, 9, 9, 10, 1);
      expect(Core.arrangeLevels(small, 9, 9, 10, 1).left).toEqual([]);
      expect(Core.presetFor(name, 19, 12, 10, 1).length).toBeGreaterThanOrEqual(small.length);
    }
  });

  it('carries lids into the layout and its price', () => {
    const totalWith = (lid: boolean) => {
      const bins = [{ id: 1, x: 0, y: 0, w: 3, d: 3, h: 5, label: 'Plasters', o: { lid } }];
      const size = { nx: 9, ny: 9, W: 380, D: 380, H: 83, slackX: 2, slackY: 2 };
      const layout = Core.toLayout({ ...size, name: 'Bathroom', bins, levels: 1, opts: {} });
      const drawers = [{ id: 'd1', name: 'Bathroom', layout, figures: {} }];
      const job = { ...newJob('Example family', new Date()), drawers };
      const { quote, unreadable } = buildJobQuote(
        job,
        DEFAULT_PRICING_RATES,
        DEFAULT_PRINT_SETTINGS
      );
      expect(unreadable).toEqual([]);
      return quote.total;
    };
    expect(totalWith(true)).toBeGreaterThan(totalWith(false));
  });
});

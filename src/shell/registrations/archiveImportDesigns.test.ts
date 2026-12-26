import { describe, expect, it } from 'vitest';
import '@/shell/registrations/DesignStoreRegistration';
import { createDefaultLayout } from '@/core/constants';
import { importArchive, type LayoutArchive } from '@/core/storage/BulkArchiveService';
import { loadLayoutAsync } from '@/core/storage/LayoutService';
import { createDefaultLibrary } from '@/core/store/library';
import { binId, designId, layoutId, gridUnits, heightUnits, type Bin } from '@/core/types';
import { isOk } from '@/core/result';
import { DEFAULT_BIN_PARAMS } from '@/features/bin-designer/constants/defaults';
import { loadDesign } from '@/features/bin-designer/storage/DesignerStorage';

describe('importArchive with linked designs', () => {
  it('stores the layout with its bins pointing at the imported designs', async () => {
    const layout = createDefaultLayout();
    const layer = layout.layers[0];
    const category = layout.categories[0];
    if (!layer || !category) throw new Error('default layout has no layer or category');
    const bin: Bin = {
      id: binId('b1'),
      layerId: layer.id,
      x: gridUnits(0),
      y: gridUnits(0),
      width: gridUnits(2),
      depth: gridUnits(2),
      height: heightUnits(6),
      category: category.id,
      label: 'Cleaning',
      notes: '',
      linkedDesignId: designId('design_from_other_browser'),
    };
    const archive: LayoutArchive = {
      _archive: { version: '1.0', exportedFrom: 'test', exportedAt: '', layoutCount: 1 },
      layouts: [
        {
          name: 'Jura drawer',
          layout: { ...layout, bins: [bin] },
          linkedDesigns: [
            { id: 'design_from_other_browser', name: 'Cleaning', params: DEFAULT_BIN_PARAMS },
          ],
        },
      ],
    };
    const library = { ...createDefaultLibrary(layoutId('unused'), 'unused'), entries: [] };

    const { result, library: next } = await importArchive(archive, library);
    expect(result.imported).toBe(1);

    const entry = next.entries[0];
    const stored = entry ? await loadLayoutAsync(entry.id) : null;
    const linked = stored?.bins[0]?.linkedDesignId;
    expect(linked).toBeDefined();
    expect(linked).not.toBe('design_from_other_browser');
    expect(linked && isOk(await loadDesign(linked))).toBe(true);
  });
});

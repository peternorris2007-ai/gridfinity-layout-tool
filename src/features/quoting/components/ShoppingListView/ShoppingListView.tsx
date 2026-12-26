import { useTranslation } from '@/i18n';
import { formatMoney } from '../../engine/formatQuote';
import { BASEPLATE_GROUP_KEY, type ShoppingList } from '../../utils/shoppingList';

interface ShoppingListViewProps {
  readonly list: ShoppingList;
  readonly symbol: string;
}

const CELL = 'py-[var(--space-xs)] px-[var(--space-sm)] border-b border-stroke-subtle';
const NUM = `${CELL} text-right tabular-nums whitespace-nowrap`;

const grams = (g: number): string => `${Math.round(g).toLocaleString('en-ZA')} g`;

/** Internal purchase list for one quote: filament rolls per colour and other consumables. */
export function ShoppingListView({ list, symbol }: ShoppingListViewProps) {
  const t = useTranslation();
  const m = (n: number) => formatMoney(n, symbol);

  return (
    <div className="text-sm text-content-primary flex flex-col gap-[var(--space-md)]">
      <p className="text-content-secondary">
        {t('quoting.shopping.intro', {
          roll: String(list.rollGrams),
          waste: list.wastePercent.toFixed(0),
        })}
        {list.usesEstimates && ` ${t('quoting.shopping.estimates')}`}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="text-left text-content-secondary">
              <th className={CELL}>{t('quoting.shopping.colour')}</th>
              <th className={NUM}>{t('quoting.shopping.bins')}</th>
              <th className={NUM}>{t('quoting.shopping.printed')}</th>
              <th className={NUM}>{t('quoting.shopping.withWaste')}</th>
              <th className={NUM}>{t('quoting.shopping.rolls')}</th>
              <th className={NUM}>{t('quoting.shopping.spare')}</th>
            </tr>
          </thead>
          <tbody>
            {list.filament.map((g) => (
              <tr key={g.key}>
                <td className={CELL}>
                  <span className="inline-flex items-center gap-[var(--space-xs)]">
                    {g.color && (
                      <span
                        aria-hidden="true"
                        className="inline-block h-3 w-3 rounded-sm border border-stroke-subtle"
                        style={{ backgroundColor: g.color }}
                      />
                    )}
                    {g.key === BASEPLATE_GROUP_KEY
                      ? t('quoting.shopping.baseplate')
                      : g.name || t('quoting.shopping.unnamed')}
                  </span>
                </td>
                <td className={NUM}>{g.bins > 0 ? g.bins : ''}</td>
                <td className={NUM}>{grams(g.grams)}</td>
                <td className={NUM}>{grams(g.gramsWithWaste)}</td>
                <td className={`${NUM} font-semibold`}>{g.rolls}</td>
                <td className={NUM}>{grams(g.spareGrams)}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className={CELL}>{t('quoting.shopping.total')}</td>
              <td className={NUM} />
              <td className={NUM}>{grams(list.totalGrams)}</td>
              <td className={NUM}>{grams(list.totalGramsWithWaste)}</td>
              <td className={NUM}>{list.totalRolls}</td>
              <td className={NUM} />
            </tr>
          </tbody>
        </table>
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-[var(--space-lg)] gap-y-[var(--space-xs)] max-w-md">
        <dt>{t('quoting.shopping.rollCost', { rolls: String(list.totalRolls) })}</dt>
        <dd className="text-right tabular-nums">
          {t('quoting.shopping.rollCostValue', {
            total: m(list.filamentSpend),
            each: m(list.rollPrice),
          })}
        </dd>
        {list.magnets !== null && (
          <>
            <dt>{t('quoting.shopping.magnets')}</dt>
            <dd className="text-right tabular-nums">{list.magnets}</dd>
          </>
        )}
        {list.delivery && (
          <>
            <dt>{t('quoting.shopping.courier')}</dt>
            <dd className="text-right tabular-nums">
              {list.courierCost > 0
                ? t('quoting.shopping.courierWithCost', { cost: m(list.courierCost) })
                : 1}
            </dd>
          </>
        )}
        <dt>{t('quoting.shopping.plates')}</dt>
        <dd className="text-right tabular-nums">{list.plates}</dd>
        <dt>{t('quoting.shopping.printTime')}</dt>
        <dd className="text-right tabular-nums">
          {t('quoting.shopping.hours', { hours: list.printHours.toFixed(1) })}
        </dd>
      </dl>
      <p className="text-content-secondary">{t('quoting.shopping.colourNote')}</p>
    </div>
  );
}

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ShoppingList } from '../../utils/shoppingList';
import { ShoppingListView } from './ShoppingListView';

const LIST: ShoppingList = {
  filament: [
    {
      key: 'red',
      name: 'Red',
      color: '#ff0000',
      bins: 3,
      grams: 1200,
      gramsWithWaste: 1260,
      rolls: 2,
      spareGrams: 740,
    },
    {
      key: '__baseplate__',
      name: '',
      color: null,
      bins: 0,
      grams: 200,
      gramsWithWaste: 210,
      rolls: 1,
      spareGrams: 790,
    },
  ],
  totalGrams: 1400,
  totalGramsWithWaste: 1470,
  totalRolls: 3,
  rollGrams: 1000,
  rollPrice: 350,
  filamentSpend: 1050,
  wastePercent: 5,
  plates: 2,
  printHours: 12.5,
  magnets: 160,
  delivery: true,
  courierCost: 0,
  usesEstimates: false,
};

describe('ShoppingListView', () => {
  it('shows rolls per colour, the total and other things to buy', () => {
    render(<ShoppingListView list={LIST} symbol="R" />);
    expect(screen.getByText('Red')).toBeInTheDocument();
    expect(screen.getByText('Baseplate')).toBeInTheDocument();
    expect(screen.getByText('R1,050.00 (R350.00 each)')).toBeInTheDocument();
    expect(screen.getByText('160')).toBeInTheDocument();
    expect(screen.getByText('Courier box and packaging')).toBeInTheDocument();
  });
});

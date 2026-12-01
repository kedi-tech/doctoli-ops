import { describe, expect, it } from 'vitest';
import { OrderStatus } from '@doctoli/domain/order';

import { canDispatch, canMoveTo, fulfilmentLabel } from './ops';

describe('ops actions follow the order’s fulfilment', () => {
  it('offers dispatch on a prepared delivery order', () => {
    expect(canDispatch({ fulfilment: 'livraison', status: OrderStatus.PREPARE })).toBe(true);
  });

  it('never offers dispatch on a prepared pickup order', () => {
    expect(canDispatch({ fulfilment: 'retrait', status: OrderStatus.PREPARE })).toBe(false);
  });

  it('only a pickup order goes PREPARE → LIVRE (at the counter)', () => {
    expect(canMoveTo({ fulfilment: 'retrait', status: OrderStatus.PREPARE }, OrderStatus.LIVRE)).toBe(true);
    expect(canMoveTo({ fulfilment: 'livraison', status: OrderStatus.PREPARE }, OrderStatus.LIVRE)).toBe(false);
  });

  it('labels the fulfilment in French', () => {
    expect(fulfilmentLabel('retrait')).toBe('Retrait en pharmacie');
    expect(fulfilmentLabel('livraison')).toBe('Livraison');
  });
});

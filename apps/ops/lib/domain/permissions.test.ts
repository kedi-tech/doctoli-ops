import { describe, expect, it } from 'vitest';
import { gnf } from '@doctoli/domain/money';
import { AGENT_REFUND_CAP, OpsRole, canCancel, canRefund, hasCapability } from './permissions';

describe('ops permissions', () => {
  it('caps the agent refund at 500 000 GNF', () => {
    expect(AGENT_REFUND_CAP).toBe(500_000);
  });

  it('lets an agent refund up to and including the cap', () => {
    expect(canRefund(OpsRole.AGENT, gnf(500_000)).allowed).toBe(true);
    expect(canRefund(OpsRole.AGENT, gnf(1)).allowed).toBe(true);
  });

  it('refuses an agent one franc above the cap, with a reason', () => {
    const result = canRefund(OpsRole.AGENT, gnf(500_001));
    expect(result.allowed).toBe(false);
    if (!result.allowed) expect(result.reason.length).toBeGreaterThan(0);
  });

  it('lets a superviseur refund any amount', () => {
    expect(canRefund(OpsRole.SUPERVISEUR, gnf(50_000_000)).allowed).toBe(true);
  });

  it('reserves cancelling a paid order for the superviseur', () => {
    expect(canCancel(OpsRole.AGENT).allowed).toBe(false);
    expect(canCancel(OpsRole.SUPERVISEUR).allowed).toBe(true);
  });

  it('gives the agent no order.cancel capability but the superviseur everything', () => {
    expect(hasCapability(OpsRole.AGENT, 'order.cancel')).toBe(false);
    expect(hasCapability(OpsRole.AGENT, 'order.refund')).toBe(true);
    expect(hasCapability(OpsRole.SUPERVISEUR, 'order.cancel')).toBe(true);
  });
});

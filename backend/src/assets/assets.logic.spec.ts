import { assignRefusal, heldByFormer, returnRefusal, statusChangeRefusal } from './assets.logic';

describe('asset state rules', () => {
  it('refuses any status change while the asset is assigned', () => {
    for (const next of ['AVAILABLE', 'IN_REPAIR', 'RETIRED', 'LOST'] as const) {
      expect(statusChangeRefusal('ASSIGNED', next)).toMatch(/Return the asset/);
    }
  });

  it('refuses setting the status it already has', () => {
    expect(statusChangeRefusal('IN_REPAIR', 'IN_REPAIR')).toBe('Asset is already in repair');
  });

  it.each([
    ['AVAILABLE', 'RETIRED'],
    ['AVAILABLE', 'IN_REPAIR'],
    ['IN_REPAIR', 'AVAILABLE'],
    ['LOST', 'AVAILABLE'],
    ['RETIRED', 'AVAILABLE'],
  ] as const)('allows %s to %s', (from, to) => {
    expect(statusChangeRefusal(from, to)).toBeNull();
  });

  it('assigns only an available asset', () => {
    expect(assignRefusal('AVAILABLE')).toBeNull();
    expect(assignRefusal('ASSIGNED')).toMatch(/already assigned/);
    expect(assignRefusal('RETIRED')).toBe("Asset is retired and can't be assigned");
    expect(assignRefusal('IN_REPAIR')).toBe("Asset is in repair and can't be assigned");
  });

  it('returns only an assigned asset', () => {
    expect(returnRefusal('ASSIGNED')).toBeNull();
    expect(returnRefusal('AVAILABLE')).toMatch(/not assigned/);
  });

  it('flags assets still held by someone who left', () => {
    expect(heldByFormer({ status: 'ASSIGNED', assignedTo: { isActive: false } })).toBe(true);
    expect(heldByFormer({ status: 'ASSIGNED', assignedTo: { isActive: true } })).toBe(false);
    expect(heldByFormer({ status: 'AVAILABLE', assignedTo: null })).toBe(false);
  });
});

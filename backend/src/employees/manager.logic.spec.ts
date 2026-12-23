import { MAX_CHAIN, chainRefusal, managerRefusal } from './manager.logic';

describe('managerRefusal', () => {
  it('accepts an active colleague', () => {
    expect(managerRefusal(['e1'], { id: 'm1', isActive: true })).toBeNull();
  });

  it('reads a manager from another company (looked up as null) as not found', () => {
    expect(managerRefusal(['e1'], null)).toBe('Manager not found in your organization');
  });

  it('refuses the employee as their own manager, also inside a bulk change', () => {
    expect(managerRefusal(['e1'], { id: 'e1', isActive: true })).toMatch(/themselves/);
    expect(managerRefusal(['e1', 'e2', 'e3'], { id: 'e3', isActive: true })).toMatch(/themselves/);
  });

  it('refuses an inactive manager', () => {
    expect(managerRefusal(['e1'], { id: 'm1', isActive: false })).toMatch(/active/);
  });
});

describe('chainRefusal', () => {
  const chart = (managers: Record<string, string | null>) => {
    const managerOf = jest.fn((id: string) => Promise.resolve(managers[id] ?? null));
    return managerOf;
  };

  it('accepts a manager whose chain ends at the top', async () => {
    const managerOf = chart({ m1: 'ceo', ceo: null });
    await expect(chainRefusal('m1', ['e1'], managerOf)).resolves.toBeNull();
  });

  it('refuses when the manager reports, directly or higher up, to the employee', async () => {
    await expect(chainRefusal('m1', ['e1'], chart({ m1: 'e1' }))).resolves.toMatch(/loop/);
    await expect(chainRefusal('m1', ['e1'], chart({ m1: 'm2', m2: 'm3', m3: 'e1' }))).resolves.toMatch(/loop/);
  });

  it('refuses when the chain reaches any of the people in a bulk change', async () => {
    await expect(chainRefusal('m1', ['x', 'y', 'm2'], chart({ m1: 'm2', m2: null }))).resolves.toMatch(/loop/);
  });

  it('accepts moving someone below a manager beside them in the tree', async () => {
    await expect(chainRefusal('peer', ['e1'], chart({ peer: 'boss', e1: 'boss', boss: null }))).resolves.toBeNull();
  });

  it('stops after MAX_CHAIN steps on an old loop that does not involve the employee', async () => {
    const managerOf = chart({ a: 'b', b: 'a' });
    await expect(chainRefusal('a', ['e1'], managerOf)).resolves.toMatch(/too long/);
    expect(managerOf).toHaveBeenCalledTimes(MAX_CHAIN);
  });

  it('accepts a chain exactly MAX_CHAIN people long', async () => {
    const managers: Record<string, string | null> = {};
    for (let i = 0; i < MAX_CHAIN - 1; i++) managers[`p${i}`] = `p${i + 1}`;
    managers[`p${MAX_CHAIN - 1}`] = null;
    await expect(chainRefusal('p0', ['e1'], chart(managers))).resolves.toBeNull();
  });
});

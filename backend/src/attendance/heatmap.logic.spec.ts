import { heatmapDays } from './heatmap.logic';

describe('heatmapDays', () => {
  const people = [
    { id: 'a', from: '2020-01-01', to: null },
    { id: 'b', from: '2020-01-01', to: '2026-12-02' },
    { id: 'c', from: '2026-12-03', to: null },
  ];

  it('counts each day over the people employed that day', () => {
    const worked = [
      { employeeId: 'a', day: '2026-12-01' }, { employeeId: 'b', day: '2026-12-01' },
      { employeeId: 'a', day: '2026-12-03' }, { employeeId: 'c', day: '2026-12-03' },
    ];
    expect(heatmapDays('2026-12-01', '2026-12-03', people, worked)).toEqual([
      { day: 1, pct: 100 }, // a and b, c not yet joined
      { day: 2, pct: 0 },
      { day: 3, pct: 100 }, // a and c, b has left
    ]);
  });

  it('never goes over 100% and ignores rows outside the employment or from unknown people', () => {
    const worked = [{ employeeId: 'b', day: '2026-12-03' }, { employeeId: 'x', day: '2026-12-03' }, { employeeId: 'a', day: '2026-12-03' }];
    expect(heatmapDays('2026-12-03', '2026-12-03', people, worked)).toEqual([{ day: 3, pct: 50 }]);
  });

  it('shows 0 on a day nobody was employed', () => {
    expect(heatmapDays('2019-12-31', '2019-12-31', people, [])).toEqual([{ day: 31, pct: 0 }]);
  });
});

import { closesAtProblem, enoughResponses, enps, fullDistribution, isValidScore, participationRate, roundAverage } from './pulse.logic';

describe('enps', () => {
  it('is % promoters minus % detractors, rounded', () => {
    // 3 promoters, 2 passives, 2 detractors of 7: 42.86 - 28.57 = 14.29
    expect(enps([{ score: 10, count: 2 }, { score: 9, count: 1 }, { score: 8, count: 1 }, { score: 7, count: 1 }, { score: 6, count: 1 }, { score: 0, count: 1 }])).toBe(14);
  });
  it('spans -100 to 100', () => {
    expect(enps([{ score: 10, count: 5 }])).toBe(100);
    expect(enps([{ score: 6, count: 3 }, { score: 0, count: 1 }])).toBe(-100);
  });
  it('counts 7 and 8 as passives only', () => {
    expect(enps([{ score: 7, count: 4 }, { score: 8, count: 4 }])).toBe(0);
  });
  it('is 0, never -0, for no answers or a rounded tie', () => {
    expect(Object.is(enps([]), 0)).toBe(true);
    expect(Object.is(enps([{ score: 9, count: 100 }, { score: 6, count: 101 }, { score: 8, count: 799 }]), 0)).toBe(true);
  });
});

describe('anonymity threshold', () => {
  it.each([[0, false], [2, false], [3, true], [40, true]])('%i responses → enough: %s', (n, enough) => {
    expect(enoughResponses(n)).toBe(enough);
  });
});

describe('isValidScore', () => {
  it.each([
    ['ENPS', 0, true], ['ENPS', 10, true], ['ENPS', 11, false], ['ENPS', -1, false], ['ENPS', 5.5, false],
    ['RATING', 1, true], ['RATING', 5, true], ['RATING', 0, false], ['RATING', 6, false],
  ] as const)('%s %d → %s', (kind, score, ok) => {
    expect(isValidScore(kind, score)).toBe(ok);
  });
});

describe('closesAtProblem', () => {
  const now = new Date('2026-12-23T10:00:00Z');
  it('needs a future date within 60 days', () => {
    expect(closesAtProblem(new Date('2026-12-23T10:00:00Z'), now)).toMatch(/future/);
    expect(closesAtProblem(new Date('2027-02-22T10:00:01Z'), now)).toMatch(/60 days/);
    expect(closesAtProblem(new Date('2027-02-21T10:00:00Z'), now)).toBeNull();
    expect(closesAtProblem(new Date('nonsense'), now)).toMatch(/valid/);
  });
});

describe('helpers', () => {
  it('fills scores nobody gave with 0', () => {
    expect(fullDistribution('RATING', [{ score: 4, count: 2 }])).toEqual([1, 2, 3, 4, 5].map((score) => ({ score, count: score === 4 ? 2 : 0 })));
    expect(fullDistribution('ENPS', [])).toHaveLength(11);
  });
  it('rates participation against active people, never above 100%', () => {
    expect(participationRate(3, 8)).toBe(38);
    expect(participationRate(9, 8)).toBe(100);
    expect(participationRate(0, 0)).toBe(0);
  });
  it('rounds the average to one decimal', () => {
    expect(roundAverage(3.666)).toBe(3.7);
    expect(roundAverage(null)).toBeNull();
  });
});

import { fillLetter, formatInr, formatLetterDate, letterValues, placeholdersIn, STARTER_TEMPLATES, unknownPlaceholders, type LetterContext } from './letters.logic';

const context: LetterContext = {
  employee: {
    firstName: 'Asha',
    lastName: 'Rao',
    employeeCode: 'EMP-007',
    title: 'Engineer',
    startDate: new Date('2022-04-01T00:00:00.000Z'),
    endDate: null,
    salary: 1250000,
    department: { name: 'Engineering' },
    manager: null,
  },
  companyName: 'Acme',
  issuerName: 'Neha Kapoor',
  today: new Date('2026-12-23T00:00:00.000Z'),
};

describe('placeholders', () => {
  it('lists each placeholder once, tolerating spaces inside the braces', () => {
    expect(placeholdersIn('{{employee.name}} {{ today }} {{employee.name}}')).toEqual(['employee.name', 'today']);
  });

  it('reports unknown placeholders', () => {
    expect(unknownPlaceholders('Hi {{employee.name}}, {{employee.salary}} {{ foo }} {{}}')).toEqual(['employee.salary', 'foo', '']);
    expect(unknownPlaceholders('No placeholders, just {single} braces')).toEqual([]);
  });

  it('accepts every starter template', () => {
    for (const t of STARTER_TEMPLATES) expect(unknownPlaceholders(t.body)).toEqual([]);
  });
});

describe('fillLetter', () => {
  it('fills every supported placeholder', () => {
    const body = [
      '{{employee.name}}|{{employee.firstName}}|{{employee.code}}|{{employee.title}}|{{employee.department}}',
      '{{employee.startDate}}|{{employee.endDate}}|{{employee.annualSalary}}|{{manager.name}}',
      '{{company.name}}|{{today}}|{{ issuer.name }}',
    ].join('\n');
    expect(fillLetter(body, letterValues(context))).toBe(
      'Asha Rao|Asha|EMP-007|Engineer|Engineering\n1 Apr 2022||₹12,50,000|\nAcme|23 Dec 2026|Neha Kapoor',
    );
  });

  it('turns missing values into empty text, never undefined or null', () => {
    const filled = fillLetter('[{{manager.name}}][{{employee.department}}][{{employee.endDate}}]', letterValues({
      ...context,
      employee: { ...context.employee, department: null },
    }));
    expect(filled).toBe('[][][]');
    expect(fillLetter('{{today}}{{issuer.name}}', { today: null })).toBe('');
  });

  it('says present when there is no end date, and the date when there is one', () => {
    expect(fillLetter('to {{employee.endDateOrPresent}}.', letterValues(context))).toBe('to present.');
    const leaver = letterValues({ ...context, employee: { ...context.employee, endDate: new Date('2026-03-31T00:00:00.000Z') } });
    expect(fillLetter('to {{employee.endDateOrPresent}}.', leaver)).toBe('to 31 Mar 2026.');
  });

  it('fills the experience starter for a current employee without a dangling "to ."', () => {
    const experience = STARTER_TEMPLATES.find((t) => t.kind === 'EXPERIENCE');
    const filled = fillLetter(experience?.body ?? '', letterValues(context));
    expect(filled).toContain('from 1 Apr 2022 to present.');
    expect(filled).not.toMatch(/to \./);
  });

  it('keeps the date out of starter bodies, since the letter view prints it', () => {
    for (const t of STARTER_TEMPLATES) expect(t.body).not.toContain('{{today}}');
  });

  it('leaves unknown placeholders as written', () => {
    expect(fillLetter('{{foo}} {{company.name}}', { 'company.name': 'Acme' })).toBe('{{foo}} Acme');
  });

  it('names the manager when there is one', () => {
    const values = letterValues({ ...context, employee: { ...context.employee, manager: { firstName: 'Ravi', lastName: 'Menon' } } });
    expect(values['manager.name']).toBe('Ravi Menon');
  });
});

describe('formatting', () => {
  it('formats dates like 23 Dec 2026, in UTC', () => {
    expect(formatLetterDate(new Date('2026-12-23T00:00:00.000Z'))).toMatch(/^23 Dec 2026$/);
    expect(formatLetterDate(new Date('2026-12-23T23:30:00.000Z'))).toBe('23 Dec 2026');
    expect(formatLetterDate(null)).toBe('');
    expect(formatLetterDate(new Date('nope'))).toBe('');
  });

  it('formats salary as rupees in the Indian grouping', () => {
    expect(formatInr(1250000)).toBe('₹12,50,000');
    expect(formatInr(1234.5)).toBe('₹1,234.50');
    expect(formatInr(Number.NaN)).toBe('');
  });
});

import { ForbiddenException } from '@nestjs/common';
import { seatState } from '../plan/seat-limits.logic';
import { setup } from './employees.mock-spec';

const seatLimit = () => new ForbiddenException({ message: 'Your Basic plan includes 10 employees.', code: 'SEAT_LIMIT' });

describe('seats when adding one person', () => {
  it('takes a seat inside the hiring transaction and warns when the plan is nearly full', async () => {
    const s = setup();
    s.seats.assertCanAdd.mockResolvedValue(seatState(9, 'BASIC'));
    const created = await s.create('HR_ADMIN');
    expect(s.seats.assertCanAdd).toHaveBeenCalledWith('o1', 1, s.tx);
    expect(created).toMatchObject({ userId: 'newuser1', seatWarning: { plan: 'BASIC', used: 9, limit: 10, warn: true } });
  });

  it('says nothing about seats while there is plenty of room', async () => {
    const s = setup();
    await expect(s.create('HR_ADMIN')).resolves.toMatchObject({ seatWarning: null });
  });

  it('creates nobody when the plan is full', async () => {
    const s = setup();
    s.seats.assertCanAdd.mockRejectedValue(seatLimit());
    await expect(s.create('HR_ADMIN')).rejects.toBeInstanceOf(ForbiddenException);
    expect(s.tx.user.create).not.toHaveBeenCalled();
  });
});

describe('seats when importing', () => {
  const rows = [{ firstName: 'A', email: 'a@new.com' }, { firstName: 'B', email: 'b@new.com' }];

  it('counts the whole file against the target company inside the import transaction', async () => {
    const s = setup();
    s.seats.assertCanAdd.mockResolvedValue(seatState(10, 'BASIC'));
    const result = await s.imports.commit({ rows }, s.as('HR_ADMIN'));
    expect(s.seats.assertCanAdd).toHaveBeenCalledWith('o1', 2, s.tx);
    expect(result).toMatchObject({ created: 2, userIds: ['newuser1', 'newuser2'], seatWarning: { overLimit: true } });
  });

  it('counts the other company\'s seats when a super admin sets it up', async () => {
    const s = setup();
    await s.imports.commit({ rows, orgId: 'o2' }, s.as('SUPER_ADMIN'));
    expect(s.seats.assertCanAdd).toHaveBeenCalledWith('o2', 2, s.tx);
  });

  it('creates nobody when the file does not fit', async () => {
    const s = setup();
    s.seats.assertCanAdd.mockRejectedValue(seatLimit());
    await expect(s.imports.commit({ rows }, s.as('HR_ADMIN'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(s.tx.user.create).not.toHaveBeenCalled();
    expect(s.tx.department.create).not.toHaveBeenCalled();
  });

  it('warns in the preview, before anything is saved, when the file would not fit', async () => {
    const s = setup();
    s.seats.getState.mockResolvedValue(seatState(10, 'BASIC'));
    const preview = await s.imports.preview({ rows: Array.from({ length: 3 }, (_, i) => ({ firstName: 'P', email: `p${i}@new.com` })) }, s.as('HR_ADMIN'));
    expect(preview.seats).toMatchObject({ plan: 'BASIC', limit: 10, used: 10, adding: 3, blocked: true, warn: true });
    expect(s.prisma.$transaction).not.toHaveBeenCalled();
    s.seats.getState.mockResolvedValue(seatState(2, 'BASIC'));
    expect((await s.imports.preview({ rows }, s.as('HR_ADMIN'))).seats).toMatchObject({ blocked: false, warn: false });
  });
});

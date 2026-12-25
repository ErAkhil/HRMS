import { OWNER_ACCOUNT } from '../auth/owner-account';
import { splitRecipients, upgradeRecipients } from './upgrade-recipients';

describe('upgrade request recipients', () => {
  it("asks only for this company's active admins and the platform owner", () => {
    expect(upgradeRecipients('o1')).toEqual({ isActive: true, OR: [{ orgId: 'o1', role: { in: ['HR_ADMIN', 'SUPER_ADMIN'] } }, OWNER_ACCOUNT] });
  });

  it("keeps the owner out of the company's log and drops another company's super admin", () => {
    const users = [
      { email: 'akhil@monja.com', orgId: 'monja', role: 'SUPER_ADMIN' as const },
      { email: 'hr@infosys.com', orgId: 'infosys', role: 'HR_ADMIN' as const },
      { email: 'sa@ibm.com', orgId: 'ibm', role: 'SUPER_ADMIN' as const },
    ];
    expect(splitRecipients(users, 'infosys')).toEqual({ owners: ['akhil@monja.com'], own: ['hr@infosys.com'] });
  });
});

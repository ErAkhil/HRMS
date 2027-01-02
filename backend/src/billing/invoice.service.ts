import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { BillingInvoice, Plan, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { GST_PERCENT } from './billing.logic';
import {
  GST_STATES, amountInWords, buyerSnapshot, fyOf, gstinValid, invoiceDescription, invoiceNumber, sellerFromEnv, stateName, taxSplit,
  type InvoiceParty, type StoredParty,
} from './invoice.logic';
import type { UpdateBillingDetailsDto } from './dto/update-billing-details.dto';

type Tx = Prisma.TransactionClient;
type PaidPayment = { id: string; plan: Plan; months: number; periodEnd: Date | null; razorpayPaymentId: string | null; paidAt: Date | null };

const BUYER_FIELDS = { name: true, address: true, gstin: true, billingName: true, billingAddress: true, billingStateCode: true } as const;
const PAYMENT_FIELDS = { id: true, plan: true, months: true, periodEnd: true, razorpayPaymentId: true, paidAt: true } as const;

function party(json: Prisma.JsonValue): InvoiceParty {
  const o = (json && typeof json === 'object' && !Array.isArray(json) ? json : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const stateCode = text(o.stateCode);
  return { name: text(o.name) ?? '', gstin: text(o.gstin), address: text(o.address), stateCode, stateName: stateName(stateCode) };
}

export function toInvoice(inv: BillingInvoice, p: PaidPayment) {
  const seller = party(inv.seller);
  return {
    id: inv.id,
    paymentId: inv.paymentId,
    number: inv.number,
    issuedAt: inv.issuedAt.toISOString(),
    isTaxInvoice: !!seller.gstin,
    seller,
    buyer: party(inv.buyer),
    placeOfSupply: { code: inv.placeOfSupply, name: stateName(inv.placeOfSupply) ?? '' },
    sac: inv.sac,
    description: invoiceDescription(p.plan, p.months, p.periodEnd),
    plan: p.plan,
    months: p.months,
    periodEnd: p.periodEnd?.toISOString() ?? null,
    taxable: inv.taxable,
    cgst: inv.cgst,
    sgst: inv.sgst,
    igst: inv.igst,
    total: inv.total,
    gstPercent: GST_PERCENT,
    amountInWords: amountInWords(inv.total),
    reverseCharge: false as const,
    razorpayPaymentId: p.razorpayPaymentId,
    paidAt: p.paidAt?.toISOString() ?? null,
  };
}

export type Invoice = ReturnType<typeof toInvoice>;

/** GST invoices for plan payments: one per PAID payment, numbered in a single series for all companies. */
@Injectable()
export class InvoiceService {
  constructor(private readonly prisma: PrismaService) {}

  /** Call inside the transaction that marks the payment PAID. The lock keeps two servers from taking the same number. */
  async issue(tx: Tx, payment: { id: string; orgId: string; amount: number }, at: Date): Promise<BillingInvoice> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('billing_invoices'))`;
    const fy = fyOf(at);
    const [org, last] = await Promise.all([
      tx.organization.findUnique({ where: { id: payment.orgId }, select: BUYER_FIELDS }),
      tx.billingInvoice.aggregate({ where: { fy }, _max: { seq: true } }),
    ]);
    if (!org) throw new NotFoundException('Organization not found');
    const { sac, prefix, ...sellerParty } = sellerFromEnv();
    const seller: StoredParty = sellerParty;
    const buyer = buyerSnapshot(org);
    const placeOfSupply = buyer.stateCode ?? seller.stateCode ?? '';
    const seq = (last._max.seq ?? 0) + 1;
    return tx.billingInvoice.create({
      data: {
        orgId: payment.orgId, paymentId: payment.id, fy, seq, number: invoiceNumber(prefix, fy, seq), issuedAt: at,
        seller, buyer, placeOfSupply, sac, ...taxSplit(payment.amount, seller.stateCode, placeOfSupply),
      },
    });
  }

  /** A PAID payment from before invoices existed gets its invoice now, dated when it was paid. */
  async forPayment(user: JwtPayload, paymentId: string): Promise<Invoice> {
    const payment = await this.prisma.billingPayment.findFirst({
      where: { id: paymentId, orgId: user.orgId, status: 'PAID' },
      select: { ...PAYMENT_FIELDS, orgId: true, amount: true, createdAt: true, invoice: true },
    });
    if (!payment) throw new NotFoundException('Invoice not found');
    const invoice = payment.invoice ?? await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM billing_payments WHERE id = ${payment.id} FOR UPDATE`;
      const existing = await tx.billingInvoice.findUnique({ where: { paymentId: payment.id } });
      return existing ?? this.issue(tx, payment, payment.paidAt ?? payment.createdAt);
    });
    return toInvoice(invoice, payment);
  }

  async details(user: JwtPayload) {
    const org = await this.prisma.organization.findUnique({ where: { id: user.orgId }, select: BUYER_FIELDS });
    if (!org) throw new NotFoundException('Organization not found');
    return {
      billingName: org.billingName,
      billingAddress: org.billingAddress,
      gstin: org.gstin,
      billingStateCode: org.billingStateCode,
      orgName: org.name,
      orgAddress: org.address,
      states: GST_STATES,
    };
  }

  /** Fields left out keep their value; null clears. A GSTIN decides the state, so a different state sent with one is ignored. */
  async updateDetails(user: JwtPayload, dto: UpdateBillingDetailsDto) {
    const org = await this.prisma.organization.findUnique({ where: { id: user.orgId }, select: { gstin: true } });
    if (!org) throw new NotFoundException('Organization not found');
    if (dto.gstin && !gstinValid(dto.gstin)) throw new BadRequestException('The GSTIN does not start with a known state code');
    const gstin = dto.gstin !== undefined ? dto.gstin : org.gstin;
    const data: Prisma.OrganizationUpdateInput = {};
    if (dto.billingName !== undefined) data.billingName = dto.billingName;
    if (dto.billingAddress !== undefined) data.billingAddress = dto.billingAddress;
    if (dto.gstin !== undefined) data.gstin = dto.gstin;
    if (gstin) data.billingStateCode = gstin.slice(0, 2);
    else if (dto.billingStateCode !== undefined) data.billingStateCode = dto.billingStateCode;
    await this.prisma.organization.update({ where: { id: user.orgId }, data });
    return this.details(user);
  }
}

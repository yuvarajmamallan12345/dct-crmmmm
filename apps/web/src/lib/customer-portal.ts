import { addDays, addMonths, differenceInCalendarMonths, differenceInDays, isValid } from "date-fns";
import { quotationScheduleAmounts } from "@dct-crm/shared";

export type PortalReceipt = {
  id: string;
  amount: number;
  approvalStatus: string;
  purpose?: string | null;
  installmentIndex?: number | null;
  receivedDate?: string | Date | null;
};

type PaymentPlanInstallment = {
  milestone?: unknown;
  percentage?: unknown;
  dueDays?: unknown;
  dueText?: unknown;
  stageDue?: unknown;
};

type PaymentPlan = {
  bookingAdvanceAmount?: unknown;
  remainingAmount?: unknown;
  calculationMode?: unknown;
  installments?: unknown;
};

export type PortalPaymentStep = {
  key: string;
  milestone: string;
  amount: number;
  paidAmount: number;
  pendingAmount: number;
  status: "PAID" | "PARTIAL" | "DUE" | "UPCOMING";
  dueDate: Date | null;
  dueText: string | null;
  receiptIds: string[];
};

export type PortalPaymentSummary = {
  paidAmount: number;
  balanceDue: number;
  paidPercent: number;
  steps: PortalPaymentStep[];
  nextStep: PortalPaymentStep | null;
};

const asObject = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;

const finiteAmount = (value: unknown): number | null => {
  const amount = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
};

const asDate = (value: string | Date): Date | null => {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  return isValid(date) ? date : null;
};

const approvedReceipts = (receipts: readonly PortalReceipt[]) =>
  receipts.filter((receipt) => receipt.approvalStatus === "APPROVED" || receipt.approvalStatus === "ISSUED");

export function buildPortalPaymentSummary(input: {
  totalPrice: number;
  bookingAmount: number;
  bookingDate: string | Date;
  paymentPlan: unknown;
  receipts: readonly PortalReceipt[];
}, now = new Date()): PortalPaymentSummary {
  const totalPrice = Math.max(0, finiteAmount(input.totalPrice) ?? 0);
  const receipts = input.receipts || [];
  const approved = approvedReceipts(receipts);
  const paidAmount = Math.min(totalPrice, approved.reduce((sum, receipt) => sum + (finiteAmount(receipt.amount) ?? 0), 0));
  const plan = asObject(input.paymentPlan) as PaymentPlan | null;
  const rawInstallments = Array.isArray(plan?.installments) ? plan.installments : [];
  const installments = rawInstallments.flatMap((value, index) => {
    const raw = asObject(value) as PaymentPlanInstallment | null;
    const percentage = finiteAmount(raw?.percentage);
    if (!raw || percentage === null || percentage <= 0) return [];
    return [{
      index,
      milestone: typeof raw.milestone === "string" && raw.milestone.trim()
        ? raw.milestone.trim()
        : `Installment ${index + 1}`,
      percentage,
      dueDays: finiteAmount(raw.dueDays),
      dueText: typeof raw.dueText === "string" && raw.dueText.trim() ? raw.dueText.trim() : null,
      stageDue: finiteAmount(raw.stageDue),
    }];
  });

  const advanceAmount = finiteAmount(plan?.bookingAdvanceAmount) ?? Math.max(0, finiteAmount(input.bookingAmount) ?? 0);
  const remainingAmountValue = finiteAmount(plan?.remainingAmount);
  const remainingBase = remainingAmountValue === null
    ? Math.max(0, totalPrice - advanceAmount)
    : Math.min(totalPrice, remainingAmountValue);
  const calculatedAmounts = quotationScheduleAmounts(
    remainingBase,
    installments.map((installment) => installment.percentage),
  );
  const bookingDate = asDate(input.bookingDate);
  const asStep = (
    key: string,
    milestone: string,
    amount: number,
    dueDate: Date | null,
    dueText: string | null,
    isAdvance: boolean,
    installmentIndex: number | null,
  ): PortalPaymentStep => {
    const relevantApproved = approved.filter((receipt) =>
      isAdvance
        ? receipt.purpose === "BOOKING_ADVANCE"
        : receipt.purpose !== "BOOKING_ADVANCE" && receipt.installmentIndex === installmentIndex,
    );
    const relevantPending = receipts.filter((receipt) =>
      receipt.approvalStatus === "PENDING_APPROVAL" && (
        isAdvance
          ? receipt.purpose === "BOOKING_ADVANCE"
          : receipt.purpose !== "BOOKING_ADVANCE" && receipt.installmentIndex === installmentIndex
      ),
    );
    const stepPaid = relevantApproved.reduce((sum, receipt) => sum + (finiteAmount(receipt.amount) ?? 0), 0);
    const stepPending = relevantPending.reduce((sum, receipt) => sum + (finiteAmount(receipt.amount) ?? 0), 0);
    const remaining = Math.max(0, amount - stepPaid);
    const status: PortalPaymentStep["status"] = remaining <= 0.005
      ? "PAID"
      : stepPaid > 0
        ? "PARTIAL"
        : dueDate && dueDate.getTime() <= now.getTime()
          ? "DUE"
          : "UPCOMING";
    return {
      key,
      milestone,
      amount,
      paidAmount: stepPaid,
      pendingAmount: stepPending,
      status,
      dueDate,
      dueText,
      receiptIds: relevantApproved.map((receipt) => receipt.id),
    };
  };

  const steps: PortalPaymentStep[] = [];
  if (advanceAmount > 0) {
    steps.push(asStep(
      "booking-advance",
      "Booking advance",
      advanceAmount,
      bookingDate,
      null,
      true,
      null,
    ));
  }
  installments.forEach((installment, position) => {
    const dueDate = bookingDate && installment.dueDays !== null
      ? addDays(bookingDate, installment.dueDays)
      : null;
    const amount = plan?.calculationMode === "VILLA_COST_V1" && installment.stageDue !== null
      ? installment.stageDue
      : calculatedAmounts[position] ?? 0;
    steps.push(asStep(
      `installment-${installment.index}`,
      installment.milestone,
      amount,
      dueDate,
      installment.dueText,
      false,
      installment.index,
    ));
  });

  const balanceDue = Math.max(0, totalPrice - paidAmount);
  const nextStep = steps.find((step) => step.status !== "PAID") ?? null;
  return {
    paidAmount,
    balanceDue,
    paidPercent: totalPrice > 0 ? Math.min(100, (paidAmount / totalPrice) * 100) : 0,
    steps,
    nextStep,
  };
}

export function handoverCountdown(targetDate: string | Date | null | undefined, now = new Date()) {
  if (!targetDate) return null;
  const target = asDate(targetDate);
  if (!target || target.getTime() <= now.getTime()) return { months: 0, days: 0, totalDays: 0 };
  let months = Math.max(0, differenceInCalendarMonths(target, now));
  if (addMonths(now, months).getTime() > target.getTime()) months = Math.max(0, months - 1);
  const days = Math.max(0, differenceInDays(target, addMonths(now, months)));
  return { months, days, totalDays: Math.max(0, differenceInDays(target, now)) };
}

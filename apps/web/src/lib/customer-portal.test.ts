import { describe, expect, it } from "vitest";
import { buildPortalPaymentSummary, handoverCountdown } from "./customer-portal";

describe("customer portal payment summary", () => {
  it("uses only approved receipts as paid and keeps pending amounts outstanding", () => {
    const summary = buildPortalPaymentSummary({
      totalPrice: 1000,
      bookingAmount: 200,
      bookingDate: "2026-01-01T00:00:00.000Z",
      paymentPlan: {
        bookingAdvanceAmount: 200,
        remainingAmount: 800,
        installments: [{ milestone: "Structure", percentage: 100, dueDays: 30 }],
      },
      receipts: [
        { id: "advance", amount: 200, approvalStatus: "APPROVED", purpose: "BOOKING_ADVANCE" },
        { id: "waiting", amount: 100, approvalStatus: "PENDING_APPROVAL", installmentIndex: 0 },
      ],
    }, new Date("2026-01-15T00:00:00.000Z"));

    expect(summary.paidAmount).toBe(200);
    expect(summary.balanceDue).toBe(800);
    expect(summary.paidPercent).toBe(20);
    expect(summary.steps.map((step) => step.status)).toEqual(["PAID", "UPCOMING"]);
    expect(summary.steps[1].pendingAmount).toBe(100);
    expect(summary.nextStep?.milestone).toBe("Structure");
  });

  it("marks elapsed installments due and recognizes zero-based receipt installment indexes", () => {
    const summary = buildPortalPaymentSummary({
      totalPrice: 1000,
      bookingAmount: 100,
      bookingDate: "2026-01-01T00:00:00.000Z",
      paymentPlan: {
        bookingAdvanceAmount: 100,
        remainingAmount: 900,
        installments: [
          { milestone: "Foundation", percentage: 50, dueDays: 10 },
          { milestone: "Handover", percentage: 50, dueDays: 200 },
        ],
      },
      receipts: [
        { id: "foundation", amount: 450, approvalStatus: "ISSUED", installmentIndex: 0 },
      ],
    }, new Date("2026-02-01T00:00:00.000Z"));

    expect(summary.steps.map((step) => step.status)).toEqual(["DUE", "PAID", "UPCOMING"]);
    expect(summary.steps[1].paidAmount).toBe(450);
    expect(summary.nextStep?.milestone).toBe("Booking advance");
  });

  it("returns no countdown when possession is not configured and clamps elapsed dates", () => {
    expect(handoverCountdown(null, new Date("2026-01-01T00:00:00.000Z"))).toBeNull();
    expect(handoverCountdown("2025-12-31T00:00:00.000Z", new Date("2026-01-01T00:00:00.000Z"))).toEqual({
      months: 0,
      days: 0,
      totalDays: 0,
    });
  });

  it("calculates calendar-month countdowns correctly at month ends", () => {
    expect(handoverCountdown("2026-02-28T00:00:00.000Z", new Date("2026-01-31T00:00:00.000Z"))).toEqual({
      months: 1,
      days: 0,
      totalDays: 28,
    });
  });
});

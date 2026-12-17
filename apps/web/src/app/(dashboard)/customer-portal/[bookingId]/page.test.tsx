import * as React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CustomerPortalBookingPage from "./page";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  router: { replace: vi.fn() },
  toast: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ bookingId: "booking-1" }),
  useRouter: () => mocks.router,
}));
vi.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ isLoading: false, isAuthenticated: true, isAdmin: true, isSuperAdmin: false }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/lib/api", () => ({
  bookingApi: { get: mocks.get, downloadPdf: vi.fn() },
  quotationApi: { downloadPdf: vi.fn() },
  receiptApi: { downloadPdf: vi.fn() },
}));

describe("Customer Portal booking dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.get.mockResolvedValue({
      data: {
        data: {
          id: "booking-1",
          leadId: "lead-1",
          bookingNumber: "BK-0001",
          status: "BOOKED",
          bookingAmount: 100,
          createdAt: "2026-01-01T00:00:00.000Z",
          firstApplicant: { name: "Asha Sharma" },
          quotation: {
            id: "quotation-1",
            quotationNumber: "QT-0001",
            customerName: "Asha Sharma",
            totalPrice: 1000,
            paymentPlan: {
              bookingAdvanceAmount: 100,
              remainingAmount: 900,
              installments: [{ milestone: "Structure", percentage: 100, dueDays: 30 }],
            },
          },
          project: { name: "North Tower" },
          unit: { number: "A-101", status: "BOOKED" },
          lead: { id: "lead-1", leadNumber: "LN-0001", status: "BOOKED" },
        },
      },
    });
  });

  it("loads the selected tenant booking and renders payment and booking status", async () => {
    render(<CustomerPortalBookingPage />);

    await vi.waitFor(() => expect(mocks.get).toHaveBeenCalledWith("booking-1"));
    expect(await screen.findByText("Your payment journey")).toBeInTheDocument();
    expect(screen.getByText("Booking status")).toBeInTheDocument();
    expect(screen.getAllByText("Booked").length).toBeGreaterThan(0);
    expect(mocks.get).toHaveBeenCalledWith("booking-1");
  });
});

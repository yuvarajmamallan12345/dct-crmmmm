import * as React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CustomerPortalPage from "./page";

const mocks = vi.hoisted(() => ({
  listAll: vi.fn(),
  router: { replace: vi.fn() },
  toast: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => mocks.router,
}));
vi.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ isLoading: false, isAuthenticated: true, isAdmin: true, isSuperAdmin: false }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/lib/api", () => ({ bookingApi: { listAll: mocks.listAll } }));

describe("Customer Portal booking view", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listAll.mockResolvedValue({
      data: {
        data: [{
          id: "booking-1",
          bookingNumber: "BK-0001",
          status: "BOOKED",
          bookingStage: "NEW_BOOKING",
          lead: { id: "lead-1", leadNumber: "LN-0001", firstName: "Asha", lastName: "Sharma", status: "BOOKED" },
          firstApplicant: { name: "Asha Sharma" },
          quotation: { customerName: "Asha Sharma" },
          project: { name: "North Tower" },
          unit: { number: "A-101" },
        }],
      },
    });
  });

  it("opens the selected booking's customer portal instead of the lead detail", async () => {
    render(<CustomerPortalPage />);

    const portalLink = await screen.findByRole("link", { name: "Open customer portal for Asha Sharma" });

    expect(portalLink).toHaveAttribute("href", "/customer-portal/booking-1");
  });
});

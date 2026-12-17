"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CustomerPortalDashboard, type CustomerPortalBooking } from "@/components/crm/customer-portal-dashboard";
import { useAuth } from "@/contexts/auth-context";
import { bookingApi } from "@/lib/api";

export default function CustomerPortalBookingPage() {
  const params = useParams<{ bookingId: string }>();
  const bookingId = Array.isArray(params.bookingId) ? params.bookingId[0] : params.bookingId;
  const router = useRouter();
  const { isLoading: authLoading, isAuthenticated, isAdmin, isSuperAdmin } = useAuth();
  const [booking, setBooking] = React.useState<CustomerPortalBooking | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    if (!bookingId) return;
    setLoading(true);
    setError("");
    try {
      const response = await bookingApi.get(bookingId);
      setBooking(response.data.data as CustomerPortalBooking);
    } catch (cause) {
      const message = (cause as { response?: { data?: { error?: string } } }).response?.data?.error;
      setError(message || "Booking details could not be loaded. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  React.useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }
    if (!isAdmin && !isSuperAdmin) {
      router.replace("/home");
      return;
    }
    void load();
  }, [authLoading, isAuthenticated, isAdmin, isSuperAdmin, load, router]);

  if (authLoading || loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-3 text-sm text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading customer portal...
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border bg-background p-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 text-destructive" />
          <div>
            <h1 className="font-semibold">Unable to open customer portal</h1>
            <p className="mt-2 text-sm text-muted-foreground">{error || "This booking could not be found or is not available to your account."}</p>
            <div className="mt-5 flex gap-2">
              <Button type="button" onClick={() => void load()}>Retry</Button>
              <Button type="button" variant="outline" asChild><Link href="/customer-portal"><ArrowLeft className="mr-2 h-4 w-4" />Back to customers</Link></Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return <CustomerPortalDashboard booking={booking} onRefresh={() => void load()} refreshing={loading} />;
}

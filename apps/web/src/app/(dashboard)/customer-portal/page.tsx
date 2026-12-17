"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Loader2, Search, UserRound } from "lucide-react";
import { bookingApi } from "@/lib/api";
import { useAuth } from "@/contexts/auth-context";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BookingRecord } from "@/components/crm/lead-bookings";

type CustomerBooking = BookingRecord & {
  lead: NonNullable<BookingRecord["lead"]> & {
    status?: string;
    email?: string | null;
    phone?: string | null;
    mobile?: string | null;
  };
};

function textValue(value: unknown) {
  return value === null || value === undefined || value === "" ? "-" : String(value);
}

function firstApplicantName(booking: CustomerBooking) {
  const name = booking.firstApplicant?.name;
  return typeof name === "string" && name.trim() ? name : booking.quotation?.customerName || "-";
}

function customerEmail(booking: CustomerBooking) {
  const email = booking.firstApplicant?.email;
  return typeof email === "string" && email.trim()
    ? email
    : textValue(booking.lead?.email);
}

function customerPhone(booking: CustomerBooking) {
  const phone = booking.firstApplicant?.mobileNumber;
  return typeof phone === "string" && phone.trim()
    ? phone
    : textValue(booking.lead?.phone || booking.lead?.mobile);
}

function statusLabel(status: unknown) {
  const value = textValue(status).replace(/_/g, " ");
  return value ? value.toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()) : "-";
}

export default function CustomerPortalPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { isLoading: authLoading, isAuthenticated, isAdmin, isSuperAdmin } = useAuth();
  const [rows, setRows] = React.useState<CustomerBooking[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [project, setProject] = React.useState("");
  const [unit, setUnit] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const response = await bookingApi.listAll();
      setRows((response.data.data || []) as CustomerBooking[]);
    } catch (error) {
      toast({
        title: "Unable to load customers",
        description: error instanceof Error ? error.message : "Bookings could not be loaded.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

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

  const projectNames = React.useMemo(
    () => Array.from(new Set(rows.map((row) => row.project?.name).filter(Boolean))).sort(),
    [rows],
  );

  const filtered = React.useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (project && row.project?.name !== project) return false;
      if (unit && !textValue(row.unit?.number).toLowerCase().includes(unit.trim().toLowerCase())) return false;
      if (!term) return true;
      return [
        row.bookingNumber,
        row.lead?.leadNumber,
        firstApplicantName(row),
        row.project?.name,
        row.unit?.number,
        customerPhone(row),
        customerEmail(row),
        row.status,
        row.bookingStage,
        row.lead?.status,
      ].join(" ").toLowerCase().includes(term);
    });
  }, [rows, search, project, unit]);

  if (authLoading) return null;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 border-b pb-4">
        <UserRound className="h-6 w-6" />
        <h1 className="text-lg font-semibold">CUSTOMER</h1>
      </div>

      <div className="rounded-lg border bg-white p-5 shadow-sm">
        <div className="grid gap-4 md:grid-cols-[240px_1fr_1fr_160px_120px] md:items-end">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search..."
              className="pl-9"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Project:</label>
            <select
              value={project}
              onChange={(event) => setProject(event.target.value)}
              className="h-10 w-full rounded-md border bg-white px-3 text-sm"
            >
              <option value="">All projects</option>
              {projectNames.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Unit:</label>
            <Input value={unit} onChange={(event) => setUnit(event.target.value)} placeholder="Filter Unit..." />
          </div>
          <div className="pb-2 text-sm font-semibold">Total: {filtered.length}</div>
          <Button type="button" variant="outline" onClick={() => {
            const header = ["Customer ID","Customer Name","Lead Status","Booking Status","Project Name","Unit Number","Phone Number","Email ID"];
            const data = filtered.map((row) => [
              row.lead?.leadNumber || row.bookingNumber,
              firstApplicantName(row),
              statusLabel(row.lead?.status),
              statusLabel(row.status),
              row.project?.name || "-",
              row.unit?.number || "-",
              customerPhone(row),
              customerEmail(row),
            ]);
            const csv = [header, ...data].map((line) => line.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\n");
            const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = "customers.csv";
            anchor.click();
            URL.revokeObjectURL(url);
          }}>Export</Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border bg-white shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading customers...
          </div>
        ) : (
          <table className="w-full min-w-[1100px] text-left text-sm">
            <thead>
              <tr className="bg-sky-100 text-xs font-semibold text-slate-800">
                <th className="px-4 py-3">S.No</th>
                <th className="px-4 py-3">Customer ID</th>
                <th className="px-4 py-3">Customer Name</th>
                <th className="px-4 py-3">Lead Status</th>
                <th className="px-4 py-3">Booking Status</th>
                <th className="px-4 py-3">Project Name</th>
                <th className="px-4 py-3">Unit Number</th>
                <th className="px-4 py-3">Phone Number</th>
                <th className="px-4 py-3">Email ID</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, index) => (
                <tr key={row.id} className="border-t">
                  <td className="px-4 py-4 text-blue-700">{index + 1}</td>
                  <td className="px-4 py-4">{row.lead?.leadNumber || row.bookingNumber}</td>
                  <td className="px-4 py-4">{firstApplicantName(row)}</td>
                  <td className="px-4 py-4">
                    <span className="rounded-full bg-sky-50 px-2 py-1 text-xs font-medium text-sky-700">
                      {statusLabel(row.lead?.status)}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
                      {statusLabel(row.status)}
                    </span>
                  </td>
                  <td className="px-4 py-4">{row.project?.name || "-"}</td>
                  <td className="px-4 py-4">{row.unit?.number || "-"}</td>
                  <td className="px-4 py-4">{customerPhone(row)}</td>
                  <td className="px-4 py-4">{customerEmail(row)}</td>
                  <td className="px-4 py-4">
                    <div className="flex gap-2">
                      <Button asChild size="icon" variant="outline" title="Open customer portal">
                        <Link
                          href={`/customer-portal/${encodeURIComponent(row.id)}`}
                          aria-label={`Open customer portal for ${firstApplicantName(row)}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={10} className="py-12 text-center text-slate-500">
                  {rows.length === 0 ? "No booked leads found." : "No customers match the selected filters."}
                </td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

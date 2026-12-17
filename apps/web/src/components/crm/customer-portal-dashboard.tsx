"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowLeft,
  Building2,
  CalendarDays,
  Check,
  FileText,
  Home,
  KeyRound,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ReceiptText,
  UserRound,
} from "lucide-react";
import { bookingApi, quotationApi, receiptApi } from "@/lib/api";
import { buildPortalPaymentSummary, handoverCountdown, type PortalReceipt } from "@/lib/customer-portal";
import { useToast } from "@/hooks/use-toast";

type JsonRecord = Record<string, unknown>;

export type CustomerPortalBooking = {
  id: string;
  leadId: string;
  bookingNumber: string;
  status: string;
  bookingStage?: string;
  bookingAmount: number;
  createdAt: string;
  details?: JsonRecord | null;
  firstApplicant: JsonRecord;
  quotation: {
    id: string;
    quotationNumber: string;
    customerName: string;
    totalPrice: number;
    paymentPlan: unknown;
  };
  project: {
    name: string;
    address?: string | null;
    city?: string | null;
    possessionDate?: string | null;
  };
  unit: {
    number: string;
    type?: string | null;
    area?: number | null;
    buildupArea?: number | null;
    block?: string | null;
    floor?: number | null;
    status: string;
  };
  lead?: {
    id: string;
    leadNumber: string;
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    phone?: string | null;
    mobile?: string | null;
    status?: string;
    owner?: { firstName?: string | null; lastName?: string | null } | null;
  } | null;
  receipts?: (PortalReceipt & {
    receiptNumber?: string;
    createdAt?: string;
  })[];
};

type DownloadAction = "booking" | "quotation" | `receipt:${string}`;

const currency = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);

const stringValue = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : "";

const formatDate = (value: string | Date | null | undefined, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", options).format(date);
};

const titleCase = (value: string | undefined) =>
  (value || "Not available").replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());

const personName = (booking: CustomerPortalBooking) =>
  stringValue(booking.firstApplicant?.name)
    || booking.quotation.customerName
    || [booking.lead?.firstName, booking.lead?.lastName].filter(Boolean).join(" ")
    || "Customer";

const customerEmail = (booking: CustomerPortalBooking) =>
  stringValue(booking.firstApplicant?.email) || stringValue(booking.lead?.email);

const customerPhone = (booking: CustomerPortalBooking) =>
  stringValue(booking.firstApplicant?.mobileNumber)
    || stringValue(booking.lead?.phone)
    || stringValue(booking.lead?.mobile);

const possessionDate = (booking: CustomerPortalBooking) => booking.project.possessionDate || null;

function TowerIllustration({ booking }: { booking: CustomerPortalBooking }) {
  const floor = Number(booking.unit.floor);
  const hasFloor = Number.isFinite(floor) && floor > 0;
  const unitNumber = booking.unit.number || "Unit";
  const floors = Math.max(8, hasFloor ? floor : 8);

  return (
    <svg viewBox="0 0 280 340" role="img" aria-label={`Construction progress illustration for ${unitNumber}`}>
      <defs>
        <filter id="portal-amber-glow" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="5" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <path d="M37 68h154M75 48h116M112 48v20M181 48v20M165 48l18-15 18 15" fill="none" stroke="#8F9AAD" strokeWidth="2" />
      <path d="M174 68v24M165 92h18" fill="none" stroke="#8F9AAD" strokeWidth="2" />
      <rect x="51" y="78" width="145" height="238" rx="8" fill="#111722" stroke="#394456" strokeWidth="2" />
      {Array.from({ length: floors }, (_, index) => {
        const rowFloor = floors - index;
        const y = 87 + index * (218 / floors);
        const height = 218 / floors - 2;
        const selected = hasFloor && rowFloor === floor;
        const built = hasFloor && rowFloor < floor;
        const stroke = selected ? "#F5A524" : built ? "#3DD9B3" : "#596477";
        const fill = selected ? "#5A3D14" : built ? "#19322F" : "transparent";
        return (
          <g key={rowFloor}>
            <rect
              x="59"
              y={y}
              width="129"
              height={height}
              rx="2"
              fill={fill}
              stroke={stroke}
              strokeWidth={selected ? 2 : 1}
              strokeDasharray={!selected && !built ? "5 4" : undefined}
              opacity={selected || built ? 1 : 0.72}
            />
            {Array.from({ length: 4 }, (_, windowIndex) => (
              <rect
                key={`${rowFloor}-${windowIndex}`}
                x={69 + windowIndex * 30}
                y={y + 6}
                width="13"
                height={Math.max(5, height - 12)}
                rx="2"
                fill={selected ? (windowIndex === 2 ? "#F5A524" : "#7D6336") : built ? "#3DD9B3" : "transparent"}
                stroke={!selected && !built ? "#596477" : "none"}
                strokeDasharray={!selected && !built ? "3 3" : undefined}
                filter={selected && windowIndex === 2 ? "url(#portal-amber-glow)" : undefined}
              />
            ))}
            {selected && (
              <text x="125" y={y + height / 2 + 3} textAnchor="middle" fill="#10151D" fontSize="8" fontWeight="700">
                {unitNumber}
              </text>
            )}
          </g>
        );
      })}
      <path d="M42 317h165M58 324h133" stroke="#596477" strokeWidth="2" />
      <text x="123" y="335" textAnchor="middle" fill="#8F9AAD" fontSize="9">
        {hasFloor ? `YOUR FLOOR · ${floor}` : "FLOOR DETAILS NOT PROVIDED"}
      </text>
    </svg>
  );
}

function StatusPill({ status }: { status: string }) {
  const normalized = status.toUpperCase();
  const colors = normalized === "PAID" || normalized === "BOOKED" || normalized === "CONFIRMED" || normalized === "ISSUED" || normalized === "APPROVED"
    ? "border-[#3DD9B3]/30 bg-[#3DD9B3]/10 text-[#3DD9B3]"
    : normalized === "DUE" || normalized === "RESERVED" || normalized === "PENDING_APPROVAL"
      ? "border-[#F5A524]/30 bg-[#F5A524]/10 text-[#F5A524]"
      : normalized === "CANCELLED" || normalized === "REJECTED"
        ? "border-[#FF8A65]/30 bg-[#FF8A65]/10 text-[#FF8A65]"
        : "border-[#394456] bg-[#1B2330] text-[#BAC4D2]";

  return <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${colors}`}>{titleCase(status)}</span>;
}

export function CustomerPortalDashboard({
  booking,
  onRefresh,
  refreshing = false,
}: {
  booking: CustomerPortalBooking;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const { toast } = useToast();
  const [downloadAction, setDownloadAction] = React.useState<DownloadAction | null>(null);
  const applicant = personName(booking);
  const initials = applicant.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const receipts = React.useMemo(
    () => Array.isArray(booking.receipts) ? booking.receipts : [],
    [booking.receipts],
  );
  const payment = React.useMemo(() => buildPortalPaymentSummary({
    totalPrice: booking.quotation.totalPrice,
    bookingAmount: booking.bookingAmount,
    bookingDate: booking.createdAt,
    paymentPlan: booking.quotation.paymentPlan,
    receipts,
  }), [booking, receipts]);
  const nextStep = payment.nextStep;
  const dueDateText = nextStep?.dueDate ? formatDate(nextStep.dueDate, { day: "2-digit", month: "short", year: "numeric" }) : null;
  const daysUntilDue = nextStep?.dueDate
    ? Math.ceil((nextStep.dueDate.getTime() - Date.now()) / 86_400_000)
    : null;
  const possession = possessionDate(booking);
  const countdown = handoverCountdown(possession);
  const approvedReceipts = receipts.filter((receipt) => receipt.approvalStatus === "APPROVED" || receipt.approvalStatus === "ISSUED");
  const latestReceipt = approvedReceipts[0];
  const constructionStage = stringValue(booking.details?.constructionStage)
    || stringValue(booking.details?.currentConstructionStage)
    || "Construction update not recorded";
  const superBuiltupArea = booking.unit.buildupArea;
  const bookedArea = booking.unit.area;
  const supportOwner = [booking.lead?.owner?.firstName, booking.lead?.owner?.lastName].filter(Boolean).join(" ");
  const projectStreetAddress = stringValue(booking.project.address);
  const projectCity = stringValue(booking.project.city);
  const projectAddress = projectStreetAddress && projectCity
    ? projectStreetAddress.toLowerCase().includes(projectCity.toLowerCase())
      ? projectStreetAddress
      : `${projectStreetAddress}, ${projectCity}`
    : projectStreetAddress || projectCity;

  const download = async (action: DownloadAction, receiptId?: string) => {
    if (downloadAction) return;
    setDownloadAction(action);
    try {
      const response = action === "booking"
        ? await bookingApi.downloadPdf(booking.leadId, booking.id)
        : action === "quotation"
          ? await quotationApi.downloadPdf(booking.leadId, booking.quotation.id)
          : await receiptApi.downloadPdf(booking.leadId, receiptId || action.slice("receipt:".length));
      const blob = response.data instanceof Blob
        ? response.data
        : new Blob([response.data], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = action === "booking"
        ? `${booking.bookingNumber}.pdf`
        : action === "quotation"
          ? `${booking.quotation.quotationNumber}.pdf`
          : `${receipts.find((receipt) => receipt.id === receiptId)?.receiptNumber || "payment-receipt"}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast({
        title: "Unable to download document",
        description: error instanceof Error ? error.message : "The document could not be generated. Please try again.",
        variant: "destructive",
      });
    } finally {
      setDownloadAction(null);
    }
  };

  const documentCard = (
    title: string,
    subtitle: string,
    kind: "booking" | "quotation" | "receipt",
    color: string,
    icon: React.ReactNode,
    disabled: boolean,
    receiptId?: string,
  ) => {
    const active = downloadAction === (kind === "receipt" ? `receipt:${receiptId}` : kind);
    const action: DownloadAction = kind === "receipt" ? `receipt:${receiptId || ""}` : kind;
    return (
      <article className={`relative overflow-hidden rounded-2xl border p-5 pt-7 ${color} transition-transform hover:-translate-y-1 motion-reduce:transition-none`}>
        <span className="absolute left-5 top-0 h-2 w-14 rounded-b-md bg-white/70" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-black/10">{icon}</div>
          <span className="rounded-full bg-black/10 px-2.5 py-1 text-[10px] font-bold tracking-[0.16em]">PDF</span>
        </div>
        <h3 className="mt-5 text-lg font-bold">{title}</h3>
        <p className="mt-1 min-h-10 text-sm opacity-75">{subtitle}</p>
        <button
          type="button"
          disabled={disabled || Boolean(downloadAction)}
          onClick={() => void download(action, receiptId)}
          className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-black/15 px-4 text-sm font-semibold transition-colors hover:bg-black/25 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
        >
          {active ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />}
          {disabled ? "Not available" : active ? "Preparing..." : "Download"}
        </button>
      </article>
    );
  };

  return (
    <main className="mx-auto w-full max-w-[1320px] space-y-6 rounded-[28px] bg-[#0B0F16] p-4 text-[#F3F5F8] sm:p-6 lg:p-8">
      <header className="flex flex-col gap-4 border-b border-[#232B39] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/customer-portal"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#394456] text-[#BAC4D2] transition-colors hover:bg-[#1B2330] motion-reduce:transition-none"
            aria-label="Back to Customer Portal"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#F5A524] text-[#0B0F16]">
            <Home className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{booking.project.name}</p>
            <p className="truncate text-xs text-[#8F9AAD]">Customer Portal · {booking.bookingNumber}</p>
          </div>
        </div>
        <nav aria-label="Customer portal sections" className="flex max-w-full gap-1 overflow-x-auto rounded-full border border-[#232B39] bg-[#141A24] p-1">
          {[
            ["My home", "#home", true],
            ["Payments", "#payments", false],
            ["Documents", "#documents", false],
            ["Support", "#support", false],
          ].map(([label, href, active]) => (
            <a
              key={label as string}
              href={href as string}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition-colors motion-reduce:transition-none ${active ? "bg-white text-[#10151D]" : "text-[#AEB8C7] hover:bg-[#202938]"}`}
            >
              {label as string}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-3 self-end lg:self-auto">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#394456] text-[#BAC4D2] hover:bg-[#1B2330] disabled:opacity-50"
              aria-label="Refresh booking details"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            </button>
          )}
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-[#F5A524] to-[#3DD9B3] text-sm font-extrabold text-[#10151D]" aria-label={`Customer ${applicant}`}>
            {initials || <UserRound className="h-5 w-5" />}
          </span>
        </div>
      </header>

      <section id="home" className="grid gap-5 rounded-[24px] border border-[#232B39] bg-[#141A24] p-5 sm:p-7 lg:grid-cols-[1.05fr_.95fr] lg:items-center lg:p-9">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8F9AAD]">Your home, your journey</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-extrabold leading-tight tracking-[-0.04em] sm:text-5xl lg:text-[56px]">
            {applicant.split(/\s+/)[0]}, <span className="text-[#F5A524]">your home is rising.</span>
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-[#B5BECC]">
            {booking.unit.number ? `Flat ${booking.unit.number}` : "Your booked home"}
            {booking.unit.floor ? ` · Floor ${booking.unit.floor}` : ""}
            {booking.unit.block ? ` · Block ${booking.unit.block}` : ""}
            {` · ${booking.project.name}`}
          </p>
          <p className="mt-1 flex items-center gap-2 text-xs text-[#8F9AAD]">
            <Building2 className="h-4 w-4 shrink-0" />
            <span>{constructionStage}</span>
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <span className="rounded-full border border-[#394456] bg-[#1B2330] px-3 py-2 text-xs text-[#D8DEE8]">{booking.unit.type || "Unit type not recorded"}</span>
            <span className="rounded-full border border-[#394456] bg-[#1B2330] px-3 py-2 text-xs text-[#D8DEE8]">
              {superBuiltupArea ? `Super built-up ${superBuiltupArea.toLocaleString("en-IN")} sq ft` : bookedArea ? `Booked area ${bookedArea.toLocaleString("en-IN")} sq ft` : "Area not recorded"}
            </span>
            <span className="rounded-full border border-[#394456] bg-[#1B2330] px-3 py-2 text-xs text-[#D8DEE8]">Carpet area not recorded</span>
            <span className="rounded-full border border-[#394456] bg-[#1B2330] px-3 py-2 text-xs text-[#D8DEE8]">{titleCase(booking.status)}</span>
          </div>
          {projectAddress && <p className="mt-5 flex items-center gap-2 text-xs text-[#8F9AAD]"><MapPin className="h-4 w-4" />{projectAddress}</p>}
        </div>
        <div className="mx-auto w-full max-w-[320px]">
          <TowerIllustration booking={booking} />
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
        <article className="overflow-hidden rounded-[24px] border border-[#F5A524]/25 bg-[#F5A524] text-[#15191F] shadow-[0_18px_50px_rgba(245,165,36,0.12)]">
          <div className="grid min-h-[260px] sm:grid-cols-[130px_1fr]">
            <div className="flex flex-col justify-center border-b border-dashed border-[#15191F]/30 px-5 py-5 sm:border-b-0 sm:border-r">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.15em] opacity-70">Next due</span>
              <span className="mt-2 text-6xl font-extrabold leading-none">{nextStep && dueDateText ? dueDateText.split(" ")[0] : "—"}</span>
              <span className="mt-2 text-sm font-bold uppercase tracking-[0.1em]">
                {nextStep && dueDateText ? dueDateText.split(" ").slice(1).join(" ") : "Date pending"}
              </span>
            </div>
            <div className="flex flex-col justify-center p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.15em] opacity-70">
                  {nextStep ? `Next instalment · ${payment.steps.indexOf(nextStep) + 1} of ${payment.steps.length}` : "Payment plan"}
                </p>
                <span className="rounded-full bg-[#15191F] px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-[#F5A524]">
                  {nextStep && daysUntilDue !== null
                    ? daysUntilDue < 0 ? `${Math.abs(daysUntilDue)} days overdue` : `${daysUntilDue} days left`
                    : "Schedule pending"}
                </span>
              </div>
              <p className="mt-4 text-3xl font-extrabold tracking-tight sm:text-[44px]">{nextStep ? currency(Math.max(0, nextStep.amount - nextStep.paidAmount)) : "No balance due"}</p>
              <p className="mt-1 text-sm font-semibold">{nextStep?.milestone || "All scheduled instalments are paid"}</p>
              {nextStep?.pendingAmount ? <p className="mt-1 text-xs opacity-70">A submitted payment is awaiting approval.</p> : null}
              <div className="mt-5 flex flex-wrap gap-2">
                <a href="#payments" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-[#15191F] px-5 text-sm font-bold text-white hover:bg-[#242A33]">
                  View instalments
                </a>
                {nextStep?.dueText && <span className="inline-flex min-h-10 items-center rounded-full border border-[#15191F]/30 px-4 text-xs font-semibold">{nextStep.dueText}</span>}
              </div>
            </div>
          </div>
        </article>

        <article className="flex flex-col justify-center rounded-[24px] border border-[#232B39] bg-[#141A24] p-5 sm:p-7">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8F9AAD]">Payment overview</p>
          <div className="mt-4 flex flex-wrap items-center gap-5">
            <div className="relative h-32 w-32 shrink-0">
              <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" role="img" aria-label={`${payment.paidPercent.toFixed(1)} percent paid`}>
                <circle cx="60" cy="60" r="48" fill="none" stroke="#26303E" strokeWidth="10" />
                <circle
                  cx="60"
                  cy="60"
                  r="48"
                  fill="none"
                  stroke="#3DD9B3"
                  strokeLinecap="round"
                  strokeWidth="10"
                  strokeDasharray={`${2 * Math.PI * 48}`}
                  strokeDashoffset={`${2 * Math.PI * 48 * (1 - payment.paidPercent / 100)}`}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-extrabold">{payment.paidPercent.toFixed(0)}%</span>
                <span className="text-[9px] uppercase tracking-[0.13em] text-[#8F9AAD]">Paid</span>
              </div>
            </div>
            <div className="min-w-[180px] flex-1 space-y-3">
              <div><p className="text-[10px] uppercase tracking-[0.12em] text-[#8F9AAD]">Unit price</p><p className="mt-1 font-bold">{currency(booking.quotation.totalPrice)}</p></div>
              <div><p className="text-[10px] uppercase tracking-[0.12em] text-[#8F9AAD]">Paid</p><p className="mt-1 font-bold text-[#3DD9B3]">{currency(payment.paidAmount)}</p></div>
              <div><p className="text-[10px] uppercase tracking-[0.12em] text-[#8F9AAD]">Balance due</p><p className="mt-1 font-bold text-[#FF8A65]">{currency(payment.balanceDue)}</p></div>
            </div>
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-[#232B39] pt-4 text-xs text-[#8F9AAD]">
            <span>Booking status</span><StatusPill status={booking.status} />
          </div>
        </article>
      </section>

      <section id="payments" className="scroll-mt-6 rounded-[24px] border border-[#232B39] bg-[#141A24] p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8F9AAD]">Your payment journey</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight">Every milestone, in one place.</h2>
          </div>
          <p className="text-xs text-[#8F9AAD]">Only approved or issued receipts count as paid.</p>
        </div>
        {payment.steps.length ? (
          <div className="mt-7 overflow-x-auto pb-3">
            <div className="relative flex min-w-max gap-4 before:absolute before:left-8 before:right-8 before:top-5 before:h-[2px] before:bg-[#344152] before:content-['']">
              {payment.steps.map((step, index) => {
                const isPaid = step.status === "PAID";
                const isDue = step.status === "DUE" || step.status === "PARTIAL";
                const statusColor = isPaid ? "border-[#3DD9B3] bg-[#3DD9B3] text-[#0B0F16]" : isDue ? "border-[#F5A524] bg-[#F5A524] text-[#0B0F16]" : "border-[#596477] bg-[#141A24] text-[#AEB8C7]";
                const date = formatDate(step.dueDate, { day: "2-digit", month: "short", year: "numeric" }) || step.dueText || "Date not set";
                return (
                  <article key={step.key} className="relative z-[1] w-[220px]">
                    <div className="flex h-10 items-center">
                      <span className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${statusColor} ${isDue ? "shadow-[0_0_0_5px_rgba(245,165,36,0.13)]" : ""}`}>
                        {isPaid ? <Check className="h-4 w-4" /> : <span className="text-xs font-bold">{index + 1}</span>}
                      </span>
                      <span className="ml-3 text-[10px] font-bold uppercase tracking-[0.1em] text-[#8F9AAD]">{step.status === "PARTIAL" ? "Partially paid" : titleCase(step.status)}</span>
                    </div>
                    <p className="mt-4 text-xs text-[#8F9AAD]">{date}</p>
                    <h3 className="mt-1 min-h-10 text-sm font-bold text-[#F3F5F8]">{step.milestone}</h3>
                    <p className={`mt-1 font-bold ${isPaid ? "text-[#3DD9B3]" : isDue ? "text-[#F5A524]" : "text-[#D8DEE8]"}`}>{currency(step.amount)}</p>
                    {step.pendingAmount > 0 && <p className="mt-1 text-[11px] text-[#F5A524]">Receipt pending approval</p>}
                    {step.receiptIds.length > 0 && (
                      <button
                        type="button"
                        disabled={Boolean(downloadAction)}
                        onClick={() => void download(`receipt:${step.receiptIds[0]}`, step.receiptIds[0])}
                        className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#3DD9B3] hover:underline disabled:opacity-50"
                      >
                        <ReceiptText className="h-3.5 w-3.5" /> Receipt
                      </button>
                    )}
                  </article>
                );
              })}
              <article className="relative z-[1] w-[220px]">
                <div className="flex h-10 items-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#596477] bg-[#141A24] text-[#AEB8C7]"><KeyRound className="h-4 w-4" /></span>
                  <span className="ml-3 text-[10px] font-bold uppercase tracking-[0.1em] text-[#8F9AAD]">Handover</span>
                </div>
                <p className="mt-4 text-xs text-[#8F9AAD]">{formatDate(possession) || "Date not set"}</p>
                <h3 className="mt-1 min-h-10 text-sm font-bold">Handover · keys</h3>
                <p className="mt-1 text-sm font-semibold text-[#D8DEE8]">Your new home</p>
              </article>
            </div>
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed border-[#394456] p-6 text-sm text-[#8F9AAD]">
            No instalment schedule has been saved for this quotation yet.
          </div>
        )}
      </section>

      <section id="documents" className="grid scroll-mt-6 gap-5 lg:grid-cols-[1.35fr_.65fr]">
        <div className="rounded-[24px] border border-[#232B39] bg-[#141A24] p-5 sm:p-7">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8F9AAD]">Your documents</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight">The important details, ready when you are.</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {documentCard("Booking form", booking.bookingNumber, "booking", "border-[#F5A524]/30 bg-[#F5A524] text-[#14181E]", <FileText className="h-5 w-5" />, false)}
            {documentCard("Quotation", booking.quotation.quotationNumber, "quotation", "border-[#8FB4FF]/30 bg-[#8FB4FF] text-[#101722]", <FileText className="h-5 w-5" />, false)}
            {documentCard("Payment receipt", latestReceipt?.receiptNumber || "Approved receipts only", "receipt", "border-[#3DD9B3]/30 bg-[#3DD9B3] text-[#10201D]", <ReceiptText className="h-5 w-5" />, !latestReceipt, latestReceipt?.id)}
          </div>
        </div>

        <aside className="flex flex-col justify-between rounded-[24px] border border-[#232B39] bg-[#141A24] p-5 sm:p-7">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8F9AAD]">Keys in your hand in</p>
            {countdown ? (
              <div className="mt-4 flex items-end gap-3">
                <div><span className="text-6xl font-extrabold tracking-tight text-[#F5A524]">{countdown.months}</span><span className="ml-2 text-xs font-bold uppercase tracking-wide text-[#8F9AAD]">Months</span></div>
                <div className="pb-2"><span className="text-4xl font-extrabold">{countdown.days}</span><span className="ml-2 text-xs font-bold uppercase tracking-wide text-[#8F9AAD]">Days</span></div>
              </div>
            ) : (
              <p className="mt-4 text-3xl font-extrabold text-[#F5A524]">Date pending</p>
            )}
          </div>
          <div className="mt-6 space-y-3 border-t border-[#232B39] pt-5 text-sm">
            <div className="flex items-center justify-between gap-3"><span className="text-[#8F9AAD]">Booking date</span><span className="font-semibold">{formatDate(booking.createdAt) || "Not available"}</span></div>
            <div className="flex items-center justify-between gap-3"><span className="text-[#8F9AAD]">Handover date</span><span className="font-semibold">{formatDate(possession) || "Not set"}</span></div>
          </div>
        </aside>
      </section>

      <section id="support" className="flex flex-col gap-4 rounded-[24px] border border-[#232B39] bg-[#141A24] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1B2330] text-[#F5A524]"><UserRound className="h-5 w-5" /></div>
          <div>
            <p className="font-semibold">Need help with your booking?</p>
            <p className="mt-1 text-xs text-[#8F9AAD]">{supportOwner ? `Your CRM contact: ${supportOwner}` : "Your project team can help with payment and handover questions."}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-[#B5BECC]">
          {customerEmail(booking) && <span className="inline-flex items-center gap-2 rounded-full border border-[#394456] px-3 py-2"><Mail className="h-3.5 w-3.5" />{customerEmail(booking)}</span>}
          {customerPhone(booking) && <span className="inline-flex items-center gap-2 rounded-full border border-[#394456] px-3 py-2"><Phone className="h-3.5 w-3.5" />{customerPhone(booking)}</span>}
          {booking.lead?.status && <span className="inline-flex items-center gap-2 rounded-full border border-[#394456] px-3 py-2"><CalendarDays className="h-3.5 w-3.5" />Lead {titleCase(booking.lead.status)}</span>}
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[#697588]">
        <span>Booking {booking.bookingNumber} · Lead {booking.lead?.leadNumber || "—"}</span>
        <span>Payment figures reflect approved and issued receipts only.</span>
      </footer>
    </main>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Eye, Mail, RefreshCw, Search, Send, Upload } from "lucide-react";
import { emailManagementApi } from "@/lib/api";
import { useAuth } from "@/contexts/auth-context";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Category = "LEAD_WELCOME" | "BOOKING_CONFIRMATION" | "GENERAL";
type Status = "PENDING" | "RETRYING" | "SENT" | "FAILED";

type Template = {
  id: string;
  name: string;
  category: Category;
  subject: string;
  htmlContent: string;
  isActive: boolean;
};

type HistoryItem = {
  id: string;
  recipient: string;
  category: Category;
  subject: string;
  referenceId: string | null;
  template?: { name: string } | null;
  status: Status;
  sentAt?: string | null;
  createdAt: string;
};

function errorMessage(error: unknown, fallback: string) {
  if (typeof error !== "object" || error === null) return fallback;
  const value = error as { message?: string; response?: { data?: { message?: string; error?: string } } };
  return value.response?.data?.message || value.response?.data?.error || value.message || fallback;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString();
}

export default function EmailManagementPage() {
  const { toast } = useToast();
  const { isLoading, isAuthenticated, isAdmin, isSuperAdmin } = useAuth();
  const [tab, setTab] = React.useState<"dashboard" | "templates" | "settings" | "history">("dashboard");
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [settings, setSettings] = React.useState({
    smtpHost: "",
    smtpPort: 587,
    smtpUsername: "",
    smtpPassword: "",
    passwordConfigured: false,
    companyName: "",
    companyEmail: "",
    isActive: true,
  });
  const [templates, setTemplates] = React.useState<Template[]>([]);
  const [history, setHistory] = React.useState<HistoryItem[]>([]);
  const [dashboard, setDashboard] = React.useState({
    total: 0, sent: 0, failed: 0, pending: 0, leadWelcome: 0, bookingConfirmation: 0, recent: [] as HistoryItem[],
  });
  const [templateDraft, setTemplateDraft] = React.useState({
    id: "",
    name: "",
    category: "GENERAL" as Category,
    subject: "",
    htmlContent: "",
    isActive: true,
  });
  const [historySearch, setHistorySearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("");
  const [smtpPassword, setSmtpPassword] = React.useState("");

  const refresh = React.useCallback(async () => {
    setLoading(true);
    try {
      const [settingsRes, templatesRes, dashboardRes, historyRes] = await Promise.all([
        emailManagementApi.getSettings(),
        emailManagementApi.templates(),
        emailManagementApi.dashboard(),
        emailManagementApi.history({ page: 1, limit: 100 }),
      ]);
      if (settingsRes.data.data) {
        const data = settingsRes.data.data as typeof settings;
        setSettings({ ...data, smtpPassword: "" });
        setSmtpPassword("");
      }
      setTemplates(Array.isArray(templatesRes.data.data) ? templatesRes.data.data as Template[] : []);
      if (dashboardRes.data.data) setDashboard(dashboardRes.data.data as typeof dashboard);
      setHistory(Array.isArray(historyRes.data.data) ? historyRes.data.data as HistoryItem[] : []);
    } catch (error) {
      toast({ title: "Unable to load email management", description: errorMessage(error, "Failed to load email data."), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  React.useEffect(() => {
    if (!isLoading) {
      if (isAuthenticated && (isAdmin || isSuperAdmin)) void refresh();
    }
  }, [isLoading, isAuthenticated, isAdmin, isSuperAdmin, refresh]);

  const saveSettings = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await emailManagementApi.saveSettings({
        smtpHost: settings.smtpHost,
        smtpPort: settings.smtpPort,
        smtpUsername: settings.smtpUsername,
        smtpPassword: smtpPassword || undefined,
        companyName: settings.companyName,
        companyEmail: settings.companyEmail,
        isActive: settings.isActive,
      });
      setSmtpPassword("");
      toast({ title: "Email settings saved" });
      await refresh();
    } catch (error) {
      toast({ title: "Unable to save configuration", description: errorMessage(error, "Could not save SMTP settings."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const testSmtp = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await emailManagementApi.testSmtp();
      toast({ title: "SMTP connection successful" });
    } catch (error) {
      toast({ title: "SMTP test failed", description: errorMessage(error, "Could not connect to SMTP."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const saveTemplate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (templateDraft.id) await emailManagementApi.updateTemplate(templateDraft.id, templateDraft);
      else await emailManagementApi.createTemplate(templateDraft);
      setTemplateDraft({ id: "", name: "", category: "GENERAL", subject: "", htmlContent: "", isActive: true });
      toast({ title: "Email template saved" });
      await refresh();
    } catch (error) {
      toast({ title: "Unable to save template", description: errorMessage(error, "Could not save template."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const editTemplate = (template: Template) => {
    setTemplateDraft({
      id: template.id,
      name: template.name,
      category: template.category,
      subject: template.subject,
      htmlContent: template.htmlContent,
      isActive: template.isActive,
    });
  };

  const toggleTemplate = async (template: Template) => {
    if (busy) return;
    setBusy(true);
    try {
      await emailManagementApi.updateTemplate(template.id, { ...template, isActive: !template.isActive });
      toast({ title: template.isActive ? "Template deactivated" : "Template activated" });
      await refresh();
    } catch (error) {
      toast({ title: "Unable to update template", description: errorMessage(error, "Template status could not be changed."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const deleteTemplate = async (template: Template) => {
    if (busy || !window.confirm(`Delete template "${template.name}"?`)) return;
    setBusy(true);
    try {
      await emailManagementApi.deleteTemplate(template.id);
      if (templateDraft.id === template.id) setTemplateDraft({ id: "", name: "", category: "GENERAL", subject: "", htmlContent: "", isActive: true });
      toast({ title: "Template deleted" });
      await refresh();
    } catch (error) {
      toast({ title: "Unable to delete template", description: errorMessage(error, "Template could not be deleted."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const uploadHtml = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/\.html?$/i.test(file.name)) {
      toast({ title: "Invalid file", description: "Choose an HTML file.", variant: "destructive" });
      return;
    }
    const html = await file.text();
    setTemplateDraft((draft) => ({ ...draft, htmlContent: html }));
  };

  const previewTemplate = () => {
    if (!templateDraft.htmlContent) {
      toast({ title: "Nothing to preview", description: "Add HTML template content first.", variant: "destructive" });
      return;
    }
    const preview = window.open("", "_blank");
    if (!preview) {
      toast({ title: "Popup blocked", description: "Allow popups to preview the template.", variant: "destructive" });
      return;
    }
    preview.document.write(templateDraft.htmlContent
      .replace(/\{\{customer_name\}\}/g, "Sample Customer")
      .replace(/\{\{customer_email\}\}/g, "customer@example.com")
      .replace(/\{\{company_name\}\}/g, settings.companyName || "Company")
      .replace(/\{\{lead_id\}\}/g, "LEAD-000001"));
    preview.document.close();
  };

  const testTemplate = async () => {
    if (!templateDraft.id) {
      toast({ title: "Save the template first", description: "The template must be saved before sending a test email." , variant: "destructive" });
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await emailManagementApi.testTemplate(templateDraft.id);
      toast({ title: "Test email queued" });
      await refresh();
    } catch (error) {
      toast({ title: "Test email failed", description: errorMessage(error, "Could not queue test email."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const retryEmail = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await emailManagementApi.retry(id);
      toast({ title: "Email retry scheduled" });
      await refresh();
    } catch (error) {
      toast({ title: "Retry failed", description: errorMessage(error, "Could not retry email."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const runHistorySearch = () => {
    setBusy(true);
    emailManagementApi.history({
      page: 1,
      limit: 100,
      ...(historySearch ? { search: historySearch } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(categoryFilter ? { category: categoryFilter } : {}),
    }).then((response) => {
      setHistory(Array.isArray(response.data.data) ? response.data.data as HistoryItem[] : []);
    }).catch((error) => {
      toast({ title: "Unable to search email history", description: errorMessage(error, "Search failed."), variant: "destructive" });
    }).finally(() => setBusy(false));
  };

  if (isLoading || loading) return <div className="p-6 text-sm text-muted-foreground">Loading email management...</div>;
  if (!isAuthenticated || (!isAdmin && !isSuperAdmin)) return <div className="p-6">Administrator access is required.</div>;

  const tabs = [
    ["dashboard", "Dashboard"],
    ["templates", "Templates"],
    ["settings", "SMTP Settings"],
    ["history", "Email History"],
  ] as const;

  return (
    <div className="mx-auto max-w-[1500px] space-y-5 p-6">
      <div>
        <Link href="/setup" className="mb-2 inline-flex items-center gap-1 text-sm text-blue-600"><ArrowLeft className="h-4 w-4" /> Setup</Link>
        <div className="rounded-lg border bg-white px-5 py-4 shadow-sm">
          <div className="text-xs font-semibold uppercase text-blue-600">Administration</div>
          <div className="mt-1 flex items-center justify-between">
            <h1 className="text-xl font-bold text-blue-700">Email Management</h1>
            <Button type="button" variant="ghost" size="icon" onClick={() => void refresh()}><Mail className="h-5 w-5 text-blue-600" /></Button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`inline-flex h-10 items-center gap-2 rounded-md border px-4 text-sm ${tab === id ? "border-blue-200 bg-blue-50 text-blue-700 shadow-sm" : "bg-white text-slate-600"}`}>
            {id === "dashboard" && <RefreshCw className="h-4 w-4" />}
            {id === "templates" && <span className="text-base">▦</span>}
            {id === "settings" && <span className="text-base">⚙</span>}
            {id === "history" && <span className="text-base">◷</span>}
            {label}
          </button>
        ))}
      </div>

      {tab === "dashboard" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[
              ["Total Sent", dashboard.sent],
              ["Successful", dashboard.sent],
              ["Failed", dashboard.failed],
              ["Pending", dashboard.pending],
              ["Lead Welcome", dashboard.leadWelcome],
              ["Booking Confirmation", dashboard.bookingConfirmation],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border bg-white px-5 py-5 shadow-sm">
                <div className="text-sm text-slate-500">{label}</div>
                <div className="mt-4 text-3xl font-bold text-blue-700">{String(value)}</div>
              </div>
            ))}
          </div>
          <div className="rounded-lg border bg-white shadow-sm">
            <div className="border-b px-5 py-4 font-semibold text-blue-700">Recent email activity</div>
            {(dashboard.recent?.length ? dashboard.recent : history).length === 0 ? (
              <div className="p-6 text-sm text-muted-foreground">No email activity.</div>
            ) : (
              <table className="w-full text-sm">
                <tbody>{(dashboard.recent?.length ? dashboard.recent : history).slice(0, 10).map((item) => (
                  <tr key={item.id} className="border-b last:border-0">
                    <td className="px-5 py-4">{item.recipient}</td>
                    <td className="px-5 py-4 text-slate-600">{item.category}</td>
                    <td className="px-5 py-4">{item.template?.name || item.subject}</td>
                    <td className="px-5 py-4 text-blue-700">{item.status}</td>
                    <td className="px-5 py-4 text-slate-600">{formatDate(item.sentAt || item.createdAt)}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {tab === "templates" && (
        <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
          <div className="rounded-lg border bg-white shadow-sm">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h2 className="font-semibold text-blue-700">Email Templates</h2>
              <Button type="button" onClick={() => setTemplateDraft({ id: "", name: "", category: "GENERAL", subject: "", htmlContent: "", isActive: true })}>Create template</Button>
            </div>
            {templates.length === 0 ? <div className="p-6 text-sm text-muted-foreground">No email templates.</div> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b text-left text-xs uppercase text-blue-600"><th className="px-5 py-3">Name</th><th>Category</th><th>Subject</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>{templates.map((template) => (
                    <tr key={template.id} className="border-b last:border-0">
                      <td className="px-5 py-4 text-blue-700">{template.name}</td>
                      <td>{template.category}</td>
                      <td>{template.subject}</td>
                      <td className={template.isActive ? "text-green-700" : "text-slate-500"}>{template.isActive ? "ACTIVE" : "INACTIVE"}</td>
                      <td className="py-3"><button type="button" className="mr-3 text-blue-700" onClick={() => editTemplate(template)}>Edit</button><button type="button" className={template.isActive ? "mr-3 text-slate-600" : "mr-3 text-green-700"} onClick={() => void toggleTemplate(template)}>{template.isActive ? "Deactivate" : "Activate"}</button><button type="button" className="text-red-600" onClick={() => void deleteTemplate(template)}>Delete</button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
          <div className="rounded-lg border bg-white p-5 shadow-sm">
            <h2 className="mb-4 font-semibold text-blue-700">HTML Template Editor</h2>
            <div className="space-y-3">
              <Input placeholder="Template name" value={templateDraft.name} onChange={(e) => setTemplateDraft({ ...templateDraft, name: e.target.value })} />
              <select className="h-10 w-full rounded-md border bg-white px-3 text-sm" value={templateDraft.category} onChange={(e) => setTemplateDraft({ ...templateDraft, category: e.target.value as Category })}><option value="GENERAL">General</option><option value="LEAD_WELCOME">Lead Welcome</option><option value="BOOKING_CONFIRMATION">Booking Confirmation</option></select>
              <Input placeholder="Email subject" value={templateDraft.subject} onChange={(e) => setTemplateDraft({ ...templateDraft, subject: e.target.value })} />
              <label className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border text-sm text-slate-600"><Upload className="h-4 w-4" /> Upload .html file<input type="file" accept=".html,.htm,text/html" className="hidden" onChange={(event) => void uploadHtml(event)} /></label>
              <Textarea rows={14} placeholder="Paste HTML email code" value={templateDraft.htmlContent} onChange={(e) => setTemplateDraft({ ...templateDraft, htmlContent: e.target.value })} />
              <div className="text-xs text-slate-500">{"{{customer_name}}"} {"{{customer_email}}"} {"{{company_name}}"} {"{{lead_id}}"}</div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="button" onClick={() => void saveTemplate()} disabled={busy}>Save</Button>
                <Button type="button" variant="outline" onClick={previewTemplate}><Eye className="mr-2 h-4 w-4" /> Preview</Button>
                <Button type="button" variant="outline" onClick={() => void testTemplate()} disabled={busy}><Send className="mr-2 h-4 w-4" /> Test email</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "settings" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-lg border bg-white p-5 shadow-sm">
            <h2 className="mb-4 font-semibold text-blue-700">SMTP Configuration</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <div><Label>SMTP host</Label><Input value={settings.smtpHost} onChange={(e) => setSettings({ ...settings, smtpHost: e.target.value })} /></div>
              <div><Label>SMTP port</Label><Input type="number" value={settings.smtpPort} onChange={(e) => setSettings({ ...settings, smtpPort: Number(e.target.value) })} /></div>
              <div><Label>SMTP username</Label><Input value={settings.smtpUsername} onChange={(e) => setSettings({ ...settings, smtpUsername: e.target.value })} /></div>
              <div><Label>SMTP password</Label><Input type="password" value={smtpPassword} placeholder={settings.passwordConfigured ? "Leave blank to keep current password" : ""} onChange={(e) => setSmtpPassword(e.target.value)} /></div>
              <div><Label>Security mode</Label><select className="h-10 w-full rounded-md border bg-white px-3 text-sm" value={settings.smtpPort === 465 ? "SSL/TLS" : "STARTTLS"} disabled><option>STARTTLS</option><option>SSL/TLS</option></select></div>
              <div><Label>Company email</Label><Input type="email" value={settings.companyEmail} onChange={(e) => setSettings({ ...settings, companyEmail: e.target.value })} /></div>
              <div className="md:col-span-2"><Label>Company name</Label><Input value={settings.companyName} onChange={(e) => setSettings({ ...settings, companyName: e.target.value })} /></div>
            </div>
            <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.isActive} onChange={(e) => setSettings({ ...settings, isActive: e.target.checked })} /> Active</label>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button type="button" onClick={() => void saveSettings()} disabled={busy}>Save configuration</Button>
              <Button type="button" variant="outline" onClick={() => void testSmtp()} disabled={busy}>Test SMTP connection</Button>
            </div>
          </div>
        </div>
      )}

      {tab === "history" && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr_1fr]">
            <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><Input className="pl-9" placeholder="Search recipient or reference" value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} /></div>
            <select className="h-10 rounded-md border bg-white px-3 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="">All statuses</option><option>PENDING</option><option>RETRYING</option><option>SENT</option><option>FAILED</option></select>
            <select className="h-10 rounded-md border bg-white px-3 text-sm" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}><option value="">All categories</option><option>LEAD_WELCOME</option><option>BOOKING_CONFIRMATION</option><option>GENERAL</option></select>
            <Button type="button" variant="outline" onClick={runHistorySearch} disabled={busy}>Search</Button>
          </div>
          <div className="rounded-lg border bg-white shadow-sm">
            {history.length === 0 ? <div className="p-6 text-sm text-muted-foreground">No email history.</div> : (
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left text-xs uppercase text-blue-600"><th className="px-5 py-3">Recipient</th><th>Category</th><th>Template</th><th>Reference</th><th>Status</th><th>Sent</th><th>Action</th></tr></thead>
                <tbody>{history.map((item) => (
                  <tr key={item.id} className="border-b last:border-0">
                    <td className="px-5 py-4 text-blue-700">{item.recipient}</td>
                    <td>{item.category}</td>
                    <td>{item.template?.name || "-"}</td>
                    <td>{item.referenceId || "-"}</td>
                    <td className={item.status === "FAILED" ? "text-red-600" : item.status === "SENT" ? "text-green-700" : "text-slate-600"}>{item.status}</td>
                    <td>{formatDate(item.sentAt || item.createdAt)}</td>
                    <td>{item.status === "FAILED" ? <Button type="button" variant="outline" size="sm" onClick={() => void retryEmail(item.id)} disabled={busy}>Retry</Button> : "-"}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
            <div className="border-t px-5 py-3 text-xs text-slate-500">{history.length} record{history.length === 1 ? "" : "s"}</div>
          </div>
        </div>
      )}
    </div>
  );
}

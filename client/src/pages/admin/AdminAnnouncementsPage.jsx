import { useCallback, useEffect, useState } from "react";
import { Megaphone, Plus, RefreshCw, Send, Users } from "lucide-react";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Card, { CardHeader } from "../../components/Card";
import EmptyState from "../../components/EmptyState";
import ErrorDisplay from "../../components/ErrorDisplay";
import { PageHeader, Pagination, Select, Textarea, Toggle } from "../../components/FormControls";
import Input from "../../components/Input";
import { CardSkeleton } from "../../components/Skeleton";
import { useToast } from "../../context/ToastContext";
import { normalizeApiError } from "../../services/api";
import {
  createAnnouncement,
  fetchAllServices,
  fetchAnnouncements,
  updateAnnouncement,
} from "../../services/adminService";
import { formatDateTime } from "../../utils/formatDate";

/**
 * Admin announcements (Phase 8). "All users" reaches every customer
 * account; "One service" reaches customers holding an active token
 * in that service today. Delivery is a persistent notification +
 * live socket push; deactivating stops future delivery.
 */
export default function AdminAnnouncementsPage() {
  const { toastSuccess, toastError } = useToast();
  const [announcements, setAnnouncements] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [form, setForm] = useState({
    title: "",
    message: "",
    audience: "all",
    serviceId: "",
    isActive: true,
  });

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [data, serviceList] = await Promise.all([
          fetchAnnouncements({ page, limit: 10 }),
          fetchAllServices(),
        ]);
        setAnnouncements(data.announcements || []);
        setPagination(data.pagination);
        setServices(serviceList || []);
        setError("");
      } catch (err) {
        if (!silent) {
          setError(normalizeApiError(err, "Could not load announcements.").message);
        }
      } finally {
        setLoading(false);
      }
    },
    [page]
  );

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (event) => {
    event.preventDefault();
    if (sending) return;
    if (form.audience === "service" && !form.serviceId) {
      toastError("Please choose a service for this announcement.");
      return;
    }
    setSending(true);
    try {
      const response = await createAnnouncement({
        title: form.title.trim(),
        message: form.message.trim(),
        audience: form.audience,
        serviceId: form.audience === "service" ? form.serviceId : null,
        isActive: form.isActive,
      });
      toastSuccess(response.message || "Announcement created.");
      setForm({ title: "", message: "", audience: "all", serviceId: "", isActive: true });
      setPage(1);
      await load(true);
    } catch (err) {
      toastError(normalizeApiError(err, "Could not create announcement.").message);
    } finally {
      setSending(false);
    }
  };

  const handleToggleActive = async (announcement) => {
    try {
      const response = await updateAnnouncement(announcement.id, {
        isActive: !announcement.isActive,
      });
      toastSuccess(response.message || "Announcement updated.");
      await load(true);
    } catch (err) {
      toastError(normalizeApiError(err, "Could not update announcement.").message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Announcements"
        description="Send system announcements as persistent notifications with live delivery."
        action={
          <Button variant="secondary" onClick={() => load(true)} disabled={loading}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {error && (
        <ErrorDisplay title="Announcements unavailable" message={error} onRetry={() => load()} />
      )}

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader
            title="New announcement"
            description="All users = every customer account. One service = customers with an active token in that service today."
          />
          <form onSubmit={handleCreate} className="space-y-4 p-5 sm:p-6">
            <Input
              label="Title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Counter timings updated"
              maxLength={120}
              required
            />
            <Textarea
              label="Message"
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
              placeholder="Write a clear, short announcement…"
              maxLength={600}
              required
            />
            <Select
              label="Audience"
              value={form.audience}
              onChange={(value) => setForm({ ...form, audience: value })}
              options={[
                { value: "all", label: "All users" },
                { value: "service", label: "One service (active tokens today)" },
              ]}
            />
            {form.audience === "service" && (
              <Select
                label="Service"
                value={form.serviceId}
                onChange={(value) => setForm({ ...form, serviceId: value })}
                options={[
                  { value: "", label: "Choose a service…" },
                  ...services.map((s) => ({ value: s.id, label: s.name })),
                ]}
              />
            )}
            <Toggle
              label="Send immediately"
              description="When off, the announcement is saved inactive and can be activated later."
              checked={form.isActive}
              onChange={(checked) => setForm({ ...form, isActive: checked })}
            />
            <Button type="submit" disabled={sending} className="w-full">
              {form.isActive ? (
                <Send className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              {sending
                ? "Sending…"
                : form.isActive
                  ? "Send announcement"
                  : "Save announcement"}
            </Button>
          </form>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader title="Announcement history" description="Newest first. Deactivate to stop future delivery." />
          {loading ? (
            <div className="p-5 sm:p-6">
              <CardSkeleton className="h-64" />
            </div>
          ) : announcements.length === 0 ? (
            <EmptyState
              icon={Megaphone}
              title="No announcements yet"
              description="Announcements you send will appear here with recipient counts."
            />
          ) : (
            <>
              <ul className="divide-y divide-line dark:divide-slate-800">
                {announcements.map((announcement) => (
                  <li key={announcement.id} className="px-5 py-4 sm:px-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-heading dark:text-white">
                          {announcement.title}
                          <Badge tone={announcement.isActive ? "green" : "slate"}>
                            {announcement.isActive ? "Active" : "Inactive"}
                          </Badge>
                          <Badge tone="indigo">
                            {announcement.audience === "all"
                              ? "All users"
                              : announcement.service
                                ? announcement.service.name
                                : "One service"}
                          </Badge>
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-body dark:text-slate-400">
                          {announcement.message}
                        </p>
                        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 dark:text-slate-500">
                          <span>{formatDateTime(announcement.createdAt)}</span>
                          <span className="flex items-center gap-1">
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            {announcement.recipientCount} recipient
                            {announcement.recipientCount === 1 ? "" : "s"}
                          </span>
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleToggleActive(announcement)}
                      >
                        {announcement.isActive ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
              {pagination && pagination.totalPages > 1 && (
                <Pagination pagination={pagination} onPageChange={setPage} />
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

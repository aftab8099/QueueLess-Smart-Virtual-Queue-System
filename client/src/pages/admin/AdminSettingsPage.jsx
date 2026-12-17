import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, RefreshCw, Save, Settings2 } from "lucide-react";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Card, { CardHeader } from "../../components/Card";
import ErrorDisplay from "../../components/ErrorDisplay";
import { PageHeader, Toggle } from "../../components/FormControls";
import Input from "../../components/Input";
import { CardSkeleton } from "../../components/Skeleton";
import { useToast } from "../../context/ToastContext";
import { useSettings } from "../../context/SettingsContext";
import { normalizeApiError } from "../../services/api";
import { fetchAdminSettings, updateAdminSettings } from "../../services/settingsService";
import useQueueRealtime from "../../hooks/useQueueRealtime";

/**
 * Admin system settings (Phase 7). Every setting is persisted in
 * MongoDB and enforced by the backend — no decorative controls:
 * app name (shell/landing), default average service time (new
 * services), queue joining switch + maintenance mode (join API
 * returns 503), notification toast preferences (admin/staff).
 */
export default function AdminSettingsPage() {
  const { toastSuccess, toastError } = useToast();
  const { setSettings: setPublicSettings } = useSettings();
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError("");
    }
    try {
      const settings = await fetchAdminSettings();
      setForm({
        appName: settings.appName,
        defaultAverageServiceTime: String(settings.defaultAverageServiceTime),
        queueJoiningEnabled: settings.queueJoiningEnabled,
        maintenanceMode: settings.maintenanceMode,
        adminToasts: settings.notificationPreferences.adminToasts,
        staffToasts: settings.notificationPreferences.staffToasts,
      });
      setError("");
    } catch (err) {
      if (!silent) {
        setError(normalizeApiError(err, "Could not load system settings.").message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useQueueRealtime(
    { "settings:updated": () => load(true) },
    { onReconnect: () => load(true) }
  );

  const handleSave = async (event) => {
    event.preventDefault();
    if (!form || saving) return;
    const errors = {};
    if (form.appName.trim().length < 2) {
      errors.appName = "Application name must be at least 2 characters.";
    }
    const avg = Number(form.defaultAverageServiceTime);
    if (Number.isNaN(avg) || avg < 1 || avg > 240) {
      errors.defaultAverageServiceTime = "Must be between 1 and 240 minutes.";
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setSaving(true);
    try {
      const settings = await updateAdminSettings({
        appName: form.appName.trim(),
        defaultAverageServiceTime: avg,
        queueJoiningEnabled: form.queueJoiningEnabled,
        maintenanceMode: form.maintenanceMode,
        notificationPreferences: {
          adminToasts: form.adminToasts,
          staffToasts: form.staffToasts,
        },
      });
      setPublicSettings((prev) => ({
        ...prev,
        appName: settings.appName,
        queueJoiningEnabled: settings.queueJoiningEnabled,
        maintenanceMode: settings.maintenanceMode,
      }));
      toastSuccess(
        settings.maintenanceMode
          ? "Settings saved. Maintenance mode is ON — new queue joining is paused."
          : !settings.queueJoiningEnabled
            ? "Settings saved. Queue joining is paused for customers."
            : "System settings saved and applied live."
      );
      await load(true);
    } catch (err) {
      const normalized = normalizeApiError(err, "Could not save settings.");
      toastError(normalized.message);
      const next = {};
      (normalized.errors || []).forEach((item) => {
        next[item.field] = item.message;
      });
      setFieldErrors(next);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings"
        description="Persisted in MongoDB and enforced by the backend immediately after saving."
        action={
          <Button variant="secondary" onClick={() => load(true)} disabled={loading}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {error && <ErrorDisplay title="Settings unavailable" message={error} onRetry={() => load()} />}

      {form && (form.maintenanceMode || !form.queueJoiningEnabled) && (
        <div className="flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-inset ring-amber-600/25 dark:bg-amber-500/10 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              {form.maintenanceMode ? "Maintenance mode is on" : "Queue joining is paused"}
            </p>
            <p className="mt-0.5">
              Customers cannot join queues right now. Existing waiting and serving
              tokens are unaffected and staff can keep serving them.
            </p>
          </div>
          <Badge tone="amber" className="ml-auto shrink-0">Enforced</Badge>
        </div>
      )}

      {loading || !form ? (
        <CardSkeleton className="h-96" />
      ) : (
        <form onSubmit={handleSave} className="space-y-6" noValidate>
          <Card>
            <CardHeader
              title="General"
              description="Application identity and queue defaults."
            />
            <div className="grid gap-5 p-5 sm:p-6 md:grid-cols-2">
              <Input
                label="Application Name"
                value={form.appName}
                onChange={(e) => setForm({ ...form, appName: e.target.value })}
                error={fieldErrors.appName}
                placeholder="QueueLess"
                required
              />
              <Input
                label="Default Average Service Time (minutes)"
                type="number"
                min="1"
                max="240"
                value={form.defaultAverageServiceTime}
                onChange={(e) =>
                  setForm({ ...form, defaultAverageServiceTime: e.target.value })
                }
                error={fieldErrors.defaultAverageServiceTime}
                required
              />
              <p className="text-sm text-body dark:text-slate-400 md:col-span-2">
                The application name appears in the sidebar, header and landing page.
                The default average time pre-fills new services and is applied by the
                backend when a service is created without one.
              </p>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Queue Availability"
              description="Control whether customers can take new tokens."
            />
            <div className="space-y-5 p-5 sm:p-6">
              <Toggle
                label="Queue joining enabled"
                description="When off, the join API rejects new tokens with a clear message. Existing tokens keep flowing."
                checked={form.queueJoiningEnabled}
                onChange={(value) => setForm({ ...form, queueJoiningEnabled: value })}
              />
              <div className="border-t border-line pt-5 dark:border-slate-800">
                <Toggle
                  label="Maintenance mode"
                  description="Shows a maintenance banner to customers and pauses all new queue joining, like the switch above but framed as maintenance."
                  checked={form.maintenanceMode}
                  onChange={(value) => setForm({ ...form, maintenanceMode: value })}
                />
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Notification Preferences"
              description="Live toast popups for management events. Dashboard data always updates regardless."
            />
            <div className="space-y-5 p-5 sm:p-6">
              <Toggle
                label="Admin toast notifications"
                description="Show toasts to admins when settings or assignments change."
                checked={form.adminToasts}
                onChange={(value) => setForm({ ...form, adminToasts: value })}
              />
              <div className="border-t border-line pt-5 dark:border-slate-800">
                <Toggle
                  label="Staff toast notifications"
                  description="Show toasts to staff when settings change (assignment notices always show)."
                  checked={form.staffToasts}
                  onChange={(value) => setForm({ ...form, staffToasts: value })}
                />
              </div>
            </div>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm text-body dark:text-slate-400">
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              Changes broadcast live to customer, staff and admin screens.
            </p>
            <Button type="submit" size="lg" disabled={saving}>
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? "Saving…" : "Save Settings"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

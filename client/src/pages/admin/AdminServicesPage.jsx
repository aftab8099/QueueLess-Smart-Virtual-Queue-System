import { useCallback, useEffect, useMemo, useState } from "react";
import { Layers, Pencil, Plus, Power, RefreshCw, Trash2 } from "lucide-react";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Card, { CardHeader } from "../../components/Card";
import DataTable from "../../components/DataTable";
import EmptyState from "../../components/EmptyState";
import ErrorDisplay from "../../components/ErrorDisplay";
import {
  ConfirmModal,
  PageHeader,
  SearchInput,
  Select,
  Textarea,
  Toggle,
} from "../../components/FormControls";
import Input from "../../components/Input";
import Modal from "../../components/Modal";
import { CardSkeleton } from "../../components/Skeleton";
import { useToast } from "../../context/ToastContext";
import { normalizeApiError } from "../../services/api";
import {
  createService,
  deleteService,
  fetchAllServices,
  updateService,
} from "../../services/adminService";
import { fetchAdminSettings } from "../../services/settingsService";
import useQueueRealtime from "../../hooks/useQueueRealtime";

const EMPTY_FORM = {
  name: "",
  description: "",
  serviceCode: "",
  tokenPrefix: "",
  averageServiceTime: "",
  isActive: true,
};

/**
 * Service management (Phase 7) — full CRUD against the real
 * service APIs. Deleting a service with counters/tokens deactivates
 * it instead (backend rule, message shown verbatim).
 */
export default function AdminServicesPage() {
  const { toastSuccess, toastError, toastInfo } = useToast();
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null); // { type, service }
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [defaultAvg, setDefaultAvg] = useState(10);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError("");
    }
    try {
      const [list, settings] = await Promise.all([
        fetchAllServices(),
        fetchAdminSettings().catch(() => null),
      ]);
      setServices(list);
      if (settings) setDefaultAvg(settings.defaultAverageServiceTime);
      setError("");
    } catch (err) {
      if (!silent) {
        setError(normalizeApiError(err, "Could not load services.").message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useQueueRealtime(
    {
      "admin:service_updated": () => load(true),
      "admin:queue_updated": () => load(true),
      "admin:counter_updated": () => load(true),
    },
    { onReconnect: () => load(true) }
  );

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return services.filter((service) => {
      if (statusFilter === "active" && !service.isActive) return false;
      if (statusFilter === "inactive" && service.isActive) return false;
      if (!query) return true;
      return `${service.name} ${service.serviceCode} ${service.description}`
        .toLowerCase()
        .includes(query);
    });
  }, [services, search, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, averageServiceTime: String(defaultAvg) });
    setFormErrors({});
    setFormOpen(true);
  };

  const openEdit = (service) => {
    setEditing(service);
    setForm({
      name: service.name,
      description: service.description || "",
      serviceCode: service.serviceCode,
      tokenPrefix: service.tokenPrefix,
      averageServiceTime: String(service.averageServiceTime),
      isActive: service.isActive,
    });
    setFormErrors({});
    setFormOpen(true);
  };

  const validateForm = () => {
    const errors = {};
    if (form.name.trim().length < 2) errors.name = "Service name must be at least 2 characters.";
    if (!/^[A-Za-z0-9]{2,10}$/.test(form.serviceCode.trim())) {
      errors.serviceCode = "Service code must be 2-10 letters or numbers.";
    }
    if (form.tokenPrefix && !/^[A-Za-z]{1,3}$/.test(form.tokenPrefix.trim())) {
      errors.tokenPrefix = "Token prefix must be 1-3 letters.";
    }
    const avg = Number(form.averageServiceTime);
    if (form.averageServiceTime !== "" && (Number.isNaN(avg) || avg < 1 || avg > 240)) {
      errors.averageServiceTime = "Average service time must be between 1 and 240 minutes.";
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!validateForm() || saving) return;
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      serviceCode: form.serviceCode.trim().toUpperCase(),
      tokenPrefix: form.tokenPrefix.trim().toUpperCase() || undefined,
      isActive: form.isActive,
    };
    if (form.averageServiceTime !== "") {
      payload.averageServiceTime = Number(form.averageServiceTime);
    }
    try {
      if (editing) {
        await updateService(editing.id, payload);
        toastSuccess(`Service ${payload.name} updated.`);
      } else {
        await createService(payload);
        toastSuccess(`Service ${payload.name} created.`);
      }
      setFormOpen(false);
      await load(true);
    } catch (err) {
      const normalized = normalizeApiError(err, "Could not save the service.");
      toastError(normalized.message);
      const fieldErrors = {};
      (normalized.errors || []).forEach((item) => {
        fieldErrors[item.field] = item.message;
      });
      setFormErrors(fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async () => {
    if (!confirm || confirmBusy) return;
    setConfirmBusy(true);
    const { type, service } = confirm;
    try {
      if (type === "toggle") {
        await updateService(service.id, { isActive: !service.isActive });
        toastSuccess(
          service.isActive
            ? `${service.name} deactivated. Customers can no longer join this queue.`
            : `${service.name} activated.`
        );
      } else if (type === "delete") {
        const result = await deleteService(service.id);
        if (result.data && result.data.deactivated) toastInfo(result.message);
        else toastSuccess(result.message || "Service deleted.");
      }
      setConfirm(null);
      await load(true);
    } catch (err) {
      toastError(normalizeApiError(err, "Action failed. Please try again.").message);
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service Management"
        description="Create and manage the services customers can queue for."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => load(true)} disabled={loading}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Service
            </Button>
          </div>
        }
      />

      {error && <ErrorDisplay title="Services unavailable" message={error} onRetry={() => load()} />}

      <Card>
        <CardHeader title="All Services" description={`${services.length} services · changes apply live`} />
        <div className="flex flex-wrap gap-3 px-5 pt-4 sm:px-6">
          <SearchInput value={search} onChange={setSearch} placeholder="Search name or code…" label="Search services" />
          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            className="w-full sm:w-44"
            options={[
              { value: "all", label: "All services" },
              { value: "active", label: "Active only" },
              { value: "inactive", label: "Inactive only" },
            ]}
          />
        </div>
        {loading ? (
          <div className="p-5 sm:p-6"><CardSkeleton className="h-56" /></div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="No services found"
            description="Try a different search, or create a new service."
            action={<Button onClick={openCreate}><Plus className="h-4 w-4" aria-hidden="true" />New Service</Button>}
          />
        ) : (
          <div className="pt-2">
            <DataTable
              columns={[
                {
                  key: "name",
                  label: "Service",
                  render: (row) => (
                    <div>
                      <p className="font-semibold">{row.name}</p>
                      <p className="text-xs text-body dark:text-slate-400">
                        {row.serviceCode} · prefix {row.tokenPrefix}- · {row.description || "No description"}
                      </p>
                    </div>
                  ),
                },
                { key: "avg", label: "Avg Time", render: (row) => `${row.averageServiceTime} min` },
                {
                  key: "queue",
                  label: "Queue Today",
                  render: (row) =>
                    row.queue
                      ? `${row.queue.waitingCount} waiting · ${row.queue.servingCount} serving`
                      : "—",
                },
                {
                  key: "counters",
                  label: "Counters",
                  render: (row) =>
                    row.counters && row.counters.length ? (
                      <div className="space-y-1">
                        {row.counters.map((counter) => (
                          <p key={counter.id} className="text-[13px]">
                            {counter.counterCode} · {counter.name}
                            <span className="text-body dark:text-slate-400">
                              {" "}({counter.status}
                              {counter.assignedStaff ? ` · ${counter.assignedStaff.fullName}` : " · unassigned"})
                            </span>
                          </p>
                        ))}
                      </div>
                    ) : (
                      <span className="text-body dark:text-slate-400">No counters yet</span>
                    ),
                },
                {
                  key: "status",
                  label: "Status",
                  render: (row) => (
                    <Badge tone={row.isActive ? "green" : "slate"} dot>
                      {row.isActive ? "Active" : "Inactive"}
                    </Badge>
                  ),
                },
                {
                  key: "actions",
                  label: "Actions",
                  align: "right",
                  render: (row) => (
                    <div className="flex justify-end gap-1.5">
                      <Button variant="ghost" size="sm" onClick={() => openEdit(row)} aria-label={`Edit ${row.name}`}>
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirm({ type: "toggle", service: row })}
                        aria-label={`${row.isActive ? "Deactivate" : "Activate"} ${row.name}`}
                      >
                        <Power className="h-4 w-4" aria-hidden="true" />
                        {row.isActive ? "Deactivate" : "Activate"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirm({ type: "delete", service: row })}
                        aria-label={`Delete ${row.name}`}
                      >
                        <Trash2 className="h-4 w-4 text-danger" aria-hidden="true" />
                      </Button>
                    </div>
                  ),
                },
              ]}
              rows={rows}
            />
          </div>
        )}
      </Card>

      <Modal
        open={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editing ? "Edit Service" : "Create Service"}
        description={
          editing
            ? "Service code and token prefix lock once tokens exist."
            : `Average service time defaults to the system setting (${defaultAvg} min).`
        }
        footer={
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="service-form" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save Changes" : "Create Service"}
            </Button>
          </div>
        }
      >
        <form id="service-form" onSubmit={handleSave} className="space-y-4" noValidate>
          <Input
            label="Service Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            error={formErrors.name}
            placeholder="e.g. Admission Office"
            required
          />
          <Textarea
            label="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            error={formErrors.description}
            placeholder="What this service handles"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Service Code"
              value={form.serviceCode}
              onChange={(e) => setForm({ ...form, serviceCode: e.target.value.toUpperCase() })}
              error={formErrors.serviceCode}
              placeholder="ADM"
              required
            />
            <Input
              label="Token Prefix"
              value={form.tokenPrefix}
              onChange={(e) => setForm({ ...form, tokenPrefix: e.target.value.toUpperCase() })}
              error={formErrors.tokenPrefix}
              placeholder="A"
            />
          </div>
          <Input
            label="Average Service Time (minutes)"
            type="number"
            min="1"
            max="240"
            value={form.averageServiceTime}
            onChange={(e) => setForm({ ...form, averageServiceTime: e.target.value })}
            error={formErrors.averageServiceTime}
            placeholder={String(defaultAvg)}
          />
          <Toggle
            label="Active service"
            description="Inactive services are hidden from customers and cannot be joined."
            checked={form.isActive}
            onChange={(value) => setForm({ ...form, isActive: value })}
          />
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={handleConfirm}
        busy={confirmBusy}
        danger={confirm && (confirm.type === "delete" || confirm.service.isActive)}
        title={
          confirm
            ? confirm.type === "delete"
              ? `Delete ${confirm.service.name}?`
              : confirm.service.isActive
                ? `Deactivate ${confirm.service.name}?`
                : `Activate ${confirm.service.name}?`
            : ""
        }
        description={
          confirm
            ? confirm.type === "delete"
              ? "Services with counters or token history are deactivated instead of permanently deleted, so records stay intact."
              : confirm.service.isActive
                ? "Customers will no longer see or join this service. Existing tokens keep their place."
                : "Customers will be able to see and join this service again (an active counter is still required)."
            : ""
        }
        confirmLabel={
          confirm
            ? confirm.type === "delete"
              ? "Delete Service"
              : confirm.service.isActive
                ? "Deactivate"
                : "Activate"
            : "Confirm"
        }
      />
    </div>
  );
}

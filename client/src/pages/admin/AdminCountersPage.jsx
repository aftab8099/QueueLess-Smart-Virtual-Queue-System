import { useCallback, useEffect, useState } from "react";
import { MonitorSmartphone, PauseCircle, Pencil, PlayCircle, Plus, Power, RefreshCw, Trash2, UserCheck } from "lucide-react";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Card, { CardHeader } from "../../components/Card";
import DataTable from "../../components/DataTable";
import EmptyState from "../../components/EmptyState";
import ErrorDisplay from "../../components/ErrorDisplay";
import { ConfirmModal, PageHeader, Pagination, SearchInput, Select } from "../../components/FormControls";
import Input from "../../components/Input";
import Modal from "../../components/Modal";
import { CardSkeleton } from "../../components/Skeleton";
import { useToast } from "../../context/ToastContext";
import { normalizeApiError } from "../../services/api";
import {
  assignStaffToCounter,
  createCounter,
  deleteCounter,
  fetchAllServices,
  fetchCounters,
  fetchStaff,
  setCounterStatus,
  updateCounter,
} from "../../services/adminService";
import useQueueRealtime from "../../hooks/useQueueRealtime";

const STATUS_BADGE = {
  active: { tone: "green", label: "Active" },
  paused: { tone: "amber", label: "Paused" },
  inactive: { tone: "slate", label: "Inactive" },
};

const EMPTY_FORM = { name: "", counterCode: "", serviceId: "", assignedStaffId: "" };

/**
 * Counter management (Phase 7) — create/edit counters, assign
 * staff (one counter per staff member, enforced by the backend),
 * pause/resume/activate/deactivate with confirmations and live
 * socket refresh.
 */
export default function AdminCountersPage() {
  const { toastSuccess, toastError, toastInfo } = useToast();
  const [counters, setCounters] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [services, setServices] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [serviceFilter, setServiceFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null); // { type, counter, nextStatus }
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [assigningId, setAssigningId] = useState("");

  const load = useCallback(
    async (silent = false, nextPage = page) => {
      if (!silent) {
        setLoading(true);
        setError("");
      }
      try {
        const [counterData, serviceList, staffData] = await Promise.all([
          fetchCounters({
            search: search.trim() || undefined,
            status: statusFilter,
            serviceId: serviceFilter === "all" ? undefined : serviceFilter,
            page: nextPage,
            limit: 20,
          }),
          fetchAllServices(),
          fetchStaff({ status: "active", limit: 100 }),
        ]);
        setCounters(counterData.counters);
        setPagination(counterData.pagination);
        setServices(serviceList);
        setStaffList(staffData.staff);
        setError("");
      } catch (err) {
        if (!silent) {
          setError(normalizeApiError(err, "Could not load counters.").message);
        }
      } finally {
        setLoading(false);
      }
    },
    [search, statusFilter, serviceFilter, page]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => load(false, page), 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, statusFilter, serviceFilter, page]);

  useQueueRealtime(
    {
      "admin:counter_updated": () => load(true),
      "admin:queue_updated": () => load(true),
      "admin:service_updated": () => load(true),
      "staff:assignment_changed": () => load(true),
    },
    { onReconnect: () => load(true) }
  );

  const staffOptionsFor = (counter) => {
    const options = [{ value: "", label: "Unassigned" }];
    for (const staff of staffList) {
      const assignedElsewhere =
        staff.assignedCounter && (!counter || staff.assignedCounter.id !== counter.id);
      options.push({
        value: staff.id,
        label: assignedElsewhere
          ? `${staff.fullName} (at ${staff.assignedCounter.counterCode})`
          : staff.fullName,
      });
    }
    return options;
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, serviceId: services[0] ? services[0].id : "" });
    setFormErrors({});
    setFormOpen(true);
  };

  const openEdit = (counter) => {
    setEditing(counter);
    setForm({
      name: counter.name,
      counterCode: counter.counterCode,
      serviceId: counter.service ? counter.service.id : "",
      assignedStaffId: counter.assignedStaff ? counter.assignedStaff.id : "",
    });
    setFormErrors({});
    setFormOpen(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (saving) return;
    const errors = {};
    if (form.name.trim().length < 2) errors.name = "Counter name must be at least 2 characters.";
    if (!/^[A-Za-z0-9]{1,10}$/.test(form.counterCode.trim())) {
      errors.counterCode = "Counter code must be 1-10 letters or numbers.";
    }
    if (!form.serviceId) errors.serviceId = "Please choose a service.";
    setFormErrors(errors);
    if (Object.keys(errors).length) return;
    setSaving(true);
    try {
      if (editing) {
        await updateCounter(editing.id, {
          name: form.name.trim(),
          counterCode: form.counterCode.trim().toUpperCase(),
          serviceId: form.serviceId,
        });
        const currentStaffId = editing.assignedStaff ? editing.assignedStaff.id : "";
        if (form.assignedStaffId !== currentStaffId) {
          await assignStaffToCounter(editing.id, form.assignedStaffId || null);
        }
        toastSuccess(`Counter ${form.name.trim()} updated.`);
      } else {
        const counter = await createCounter({
          name: form.name.trim(),
          counterCode: form.counterCode.trim().toUpperCase(),
          serviceId: form.serviceId,
          assignedStaffId: form.assignedStaffId || null,
        });
        toastSuccess(`Counter ${counter.name} created.`);
      }
      setFormOpen(false);
      await load(true);
    } catch (err) {
      const normalized = normalizeApiError(err, "Could not save the counter.");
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

  const handleAssign = async (counter, staffId) => {
    setAssigningId(counter.id);
    try {
      await assignStaffToCounter(counter.id, staffId || null);
      toastSuccess(
        staffId
          ? `Staff assigned to ${counter.name}. They have been notified live.`
          : `${counter.name} is now unassigned.`
      );
      await load(true);
    } catch (err) {
      toastError(normalizeApiError(err, "Could not change the assignment.").message);
      await load(true);
    } finally {
      setAssigningId("");
    }
  };

  const handleConfirm = async () => {
    if (!confirm || confirmBusy) return;
    setConfirmBusy(true);
    const { type, counter, nextStatus } = confirm;
    try {
      if (type === "status") {
        await setCounterStatus(counter.id, nextStatus);
        toastSuccess(`${counter.name} is now ${nextStatus}.`);
      } else if (type === "delete") {
        const result = await deleteCounter(counter.id);
        if (result.data && result.data.deactivated) toastInfo(result.message);
        else toastSuccess(result.message || "Counter deleted.");
      }
      setConfirm(null);
      await load(true);
    } catch (err) {
      toastError(normalizeApiError(err, "Action failed. Please try again.").message);
    } finally {
      setConfirmBusy(false);
    }
  };

  const confirmCopy = () => {
    if (!confirm) return { title: "", description: "", label: "Confirm" };
    const { type, counter, nextStatus } = confirm;
    if (type === "delete") {
      return {
        title: `Delete ${counter.name}?`,
        description:
          "Counters with token history are deactivated and unassigned instead of permanently deleted.",
        label: "Delete Counter",
      };
    }
    const descriptions = {
      paused: "The counter stops calling new tokens. Waiting customers keep their place and the current token can still be completed.",
      active: "The counter can call tokens again and the queue reopens if it was closed.",
      inactive: "The counter closes. It cannot be deactivated while serving a token.",
    };
    return {
      title: `${nextStatus === "paused" ? "Pause" : nextStatus === "active" ? "Activate" : "Deactivate"} ${counter.name}?`,
      description: descriptions[nextStatus],
      label: nextStatus === "paused" ? "Pause Counter" : nextStatus === "active" ? "Activate" : "Deactivate",
    };
  };
  const copy = confirmCopy();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Counter Management"
        description="Counters serve one service each and can have one assigned staff member."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => load(true)} disabled={loading}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
            <Button onClick={openCreate} disabled={services.length === 0}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Counter
            </Button>
          </div>
        }
      />

      {error && <ErrorDisplay title="Counters unavailable" message={error} onRetry={() => load()} />}

      <Card>
        <CardHeader title="All Counters" description="Live status, serving token and waiting counts." />
        <div className="flex flex-wrap gap-3 px-5 pt-4 sm:px-6">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name or code…" label="Search counters" />
          <Select
            value={serviceFilter}
            onChange={(v) => { setServiceFilter(v); setPage(1); }}
            className="w-full sm:w-52"
            options={[
              { value: "all", label: "All services" },
              ...services.map((s) => ({ value: s.id, label: s.name })),
            ]}
          />
          <Select
            value={statusFilter}
            onChange={(v) => { setStatusFilter(v); setPage(1); }}
            className="w-full sm:w-44"
            options={[
              { value: "all", label: "All statuses" },
              { value: "active", label: "Active" },
              { value: "paused", label: "Paused" },
              { value: "inactive", label: "Inactive" },
            ]}
          />
        </div>
        {loading ? (
          <div className="p-5 sm:p-6"><CardSkeleton className="h-56" /></div>
        ) : counters.length === 0 ? (
          <EmptyState
            icon={MonitorSmartphone}
            title="No counters found"
            description="Try different filters, or create a counter for a service."
            action={<Button onClick={openCreate}><Plus className="h-4 w-4" aria-hidden="true" />New Counter</Button>}
          />
        ) : (
          <>
            <div className="pt-2">
              <DataTable
                columns={[
                  {
                    key: "name",
                    label: "Counter",
                    render: (row) => (
                      <div>
                        <p className="font-semibold">{row.name}</p>
                        <p className="text-xs text-body dark:text-slate-400">
                          {row.counterCode} · {row.service ? row.service.name : "No service"}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: "staff",
                    label: "Assigned Staff",
                    render: (row) => (
                      <div className="min-w-44">
                        <Select
                          value={row.assignedStaff ? row.assignedStaff.id : ""}
                          onChange={(staffId) => handleAssign(row, staffId)}
                          options={staffOptionsFor(row)}
                          disabled={assigningId === row.id}
                          aria-label={`Assign staff to ${row.name}`}
                        />
                        {row.assignedStaff && row.assignedStaff.email && (
                          <p className="mt-1 text-xs text-body dark:text-slate-400">{row.assignedStaff.email}</p>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: "status",
                    label: "Status",
                    render: (row) => (
                      <Badge tone={STATUS_BADGE[row.status].tone} dot>
                        {STATUS_BADGE[row.status].label}
                      </Badge>
                    ),
                  },
                  {
                    key: "serving",
                    label: "Now Serving",
                    render: (row) => row.currentTokenNumber || "—",
                  },
                  { key: "waiting", label: "Waiting", render: (row) => row.waitingCount ?? 0 },
                  {
                    key: "actions",
                    label: "Actions",
                    align: "right",
                    render: (row) => (
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(row)}>
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          Edit
                        </Button>
                        {row.status === "active" && (
                          <Button variant="ghost" size="sm" onClick={() => setConfirm({ type: "status", counter: row, nextStatus: "paused" })}>
                            <PauseCircle className="h-4 w-4" aria-hidden="true" />
                            Pause
                          </Button>
                        )}
                        {row.status === "paused" && (
                          <Button variant="ghost" size="sm" onClick={() => setConfirm({ type: "status", counter: row, nextStatus: "active" })}>
                            <PlayCircle className="h-4 w-4" aria-hidden="true" />
                            Resume
                          </Button>
                        )}
                        {row.status !== "inactive" ? (
                          <Button variant="ghost" size="sm" onClick={() => setConfirm({ type: "status", counter: row, nextStatus: "inactive" })}>
                            <Power className="h-4 w-4" aria-hidden="true" />
                            Deactivate
                          </Button>
                        ) : (
                          <Button variant="ghost" size="sm" onClick={() => setConfirm({ type: "status", counter: row, nextStatus: "active" })}>
                            <Power className="h-4 w-4" aria-hidden="true" />
                            Activate
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => setConfirm({ type: "delete", counter: row })} aria-label={`Delete ${row.name}`}>
                          <Trash2 className="h-4 w-4 text-danger" aria-hidden="true" />
                        </Button>
                      </div>
                    ),
                  },
                ]}
                rows={counters}
              />
            </div>
            <Pagination
              pagination={pagination}
              onPageChange={(nextPage) => setPage(nextPage)}
            />
          </>
        )}
      </Card>

      <Modal
        open={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editing ? "Edit Counter" : "Create Counter"}
        description="Only active staff members can be assigned, and each staff member serves one counter."
        footer={
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="counter-form" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save Changes" : "Create Counter"}
            </Button>
          </div>
        }
      >
        <form id="counter-form" onSubmit={handleSave} className="space-y-4" noValidate>
          <Input
            label="Counter Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            error={formErrors.name}
            placeholder="e.g. Counter 5"
            required
          />
          <Input
            label="Counter Code"
            value={form.counterCode}
            onChange={(e) => setForm({ ...form, counterCode: e.target.value.toUpperCase() })}
            error={formErrors.counterCode}
            placeholder="C5"
            required
          />
          <Select
            label="Associated Service"
            value={form.serviceId}
            onChange={(value) => setForm({ ...form, serviceId: value })}
            options={services.map((s) => ({ value: s.id, label: `${s.name} (${s.serviceCode})` }))}
          />
          {formErrors.serviceId && <p className="text-sm text-danger">{formErrors.serviceId}</p>}
          <Select
            label="Assigned Staff"
            value={form.assignedStaffId}
            onChange={(value) => setForm({ ...form, assignedStaffId: value })}
            options={staffOptionsFor(editing)}
          />
          <p className="flex items-center gap-2 text-sm text-body dark:text-slate-400">
            <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            Staff already assigned elsewhere must be unassigned first — the backend enforces this.
          </p>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={handleConfirm}
        busy={confirmBusy}
        danger={confirm && (confirm.type === "delete" || confirm.nextStatus === "inactive")}
        title={copy.title}
        description={copy.description}
        confirmLabel={copy.label}
      />
    </div>
  );
}

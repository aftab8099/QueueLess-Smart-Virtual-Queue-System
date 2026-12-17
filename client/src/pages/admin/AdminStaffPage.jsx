import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Power, RefreshCw, UserPlus, Users } from "lucide-react";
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
  createStaff,
  fetchCounters,
  fetchStaff,
  setStaffStatus,
  updateStaff,
} from "../../services/adminService";
import useQueueRealtime from "../../hooks/useQueueRealtime";
import { formatDateTime } from "../../utils/formatDate";

const EMPTY_CREATE = { fullName: "", email: "", temporaryPassword: "" };

function passwordHint(password) {
  if (!password) return "At least 8 characters with a letter and a number.";
  const checks = [
    password.length >= 8,
    /[A-Za-z]/.test(password),
    /\d/.test(password),
  ];
  const passed = checks.filter(Boolean).length;
  return passed === 3
    ? "Password meets the requirements."
    : `Password strength: ${passed}/3 requirements met (8+ characters, a letter, a number).`;
}

/**
 * Staff management (Phase 7) — admin-created staff accounts only.
 * Public registration can never create staff/admin. Deactivating an
 * assigned staff member unassigns their counter (blocked with a
 * clear error while they are serving a token).
 */
export default function AdminStaffPage() {
  const { toastSuccess, toastError } = useToast();
  const [staff, setStaff] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [counters, setCounters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE);
  const [createErrors, setCreateErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({ fullName: "", newPassword: "" });
  const [editErrors, setEditErrors] = useState({});
  const [confirm, setConfirm] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [assigningId, setAssigningId] = useState("");

  const load = useCallback(
    async (silent = false, nextPage = page) => {
      if (!silent) {
        setLoading(true);
        setError("");
      }
      try {
        const [staffData, counterData] = await Promise.all([
          fetchStaff({
            search: search.trim() || undefined,
            status: statusFilter,
            page: nextPage,
            limit: 20,
          }),
          fetchCounters({ limit: 100 }),
        ]);
        setStaff(staffData.staff);
        setPagination(staffData.pagination);
        setCounters(counterData.counters);
        setError("");
      } catch (err) {
        if (!silent) {
          setError(normalizeApiError(err, "Could not load staff members.").message);
        }
      } finally {
        setLoading(false);
      }
    },
    [search, statusFilter, page]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => load(false, page), 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, statusFilter, page]);

  useQueueRealtime(
    {
      "staff:assignment_changed": () => load(true),
      "admin:counter_updated": () => load(true),
    },
    { onReconnect: () => load(true) }
  );

  const counterOptionsFor = (member) => {
    const options = [{ value: "", label: "Unassigned" }];
    for (const counter of counters) {
      const takenByOther =
        counter.assignedStaff && counter.assignedStaff.id !== member.id;
      options.push({
        value: counter.id,
        label: takenByOther
          ? `${counter.counterCode} · ${counter.name} (taken)`
          : `${counter.counterCode} · ${counter.name}${counter.service ? ` — ${counter.service.name}` : ""}`,
      });
    }
    return options;
  };

  const handleAssignCounter = async (member, counterId) => {
    setAssigningId(member.id);
    try {
      if (counterId) {
        await assignStaffToCounter(counterId, member.id);
        toastSuccess(`${member.fullName} assigned. They have been notified live.`);
      } else if (member.assignedCounter) {
        await assignStaffToCounter(member.assignedCounter.id, null);
        toastSuccess(`${member.fullName} unassigned from their counter.`);
      }
      await load(true);
    } catch (err) {
      toastError(normalizeApiError(err, "Could not change the assignment.").message);
      await load(true);
    } finally {
      setAssigningId("");
    }
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    if (saving) return;
    const errors = {};
    if (createForm.fullName.trim().length < 3) errors.fullName = "Please enter the full name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(createForm.email.trim())) {
      errors.email = "Please enter a valid email address.";
    }
    const password = createForm.temporaryPassword;
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      errors.temporaryPassword = "Password must be 8+ characters with a letter and a number.";
    }
    setCreateErrors(errors);
    if (Object.keys(errors).length) return;
    setSaving(true);
    try {
      const created = await createStaff({
        fullName: createForm.fullName.trim(),
        email: createForm.email.trim(),
        temporaryPassword: password,
      });
      toastSuccess(`Staff account created for ${created.fullName}. Share the temporary password securely.`);
      setCreateOpen(false);
      setCreateForm(EMPTY_CREATE);
      await load(true);
    } catch (err) {
      const normalized = normalizeApiError(err, "Could not create the staff account.");
      toastError(normalized.message);
      const fieldErrors = {};
      (normalized.errors || []).forEach((item) => {
        fieldErrors[item.field] = item.message;
      });
      if (normalized.status === 409) fieldErrors.email = normalized.message;
      setCreateErrors(fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (member) => {
    setEditing(member);
    setEditForm({ fullName: member.fullName, newPassword: "" });
    setEditErrors({});
  };

  const handleEdit = async (event) => {
    event.preventDefault();
    if (!editing || saving) return;
    const errors = {};
    if (editForm.fullName.trim().length < 3) errors.fullName = "Please enter the full name.";
    if (
      editForm.newPassword &&
      (editForm.newPassword.length < 8 ||
        !/[A-Za-z]/.test(editForm.newPassword) ||
        !/\d/.test(editForm.newPassword))
    ) {
      errors.newPassword = "Password must be 8+ characters with a letter and a number.";
    }
    setEditErrors(errors);
    if (Object.keys(errors).length) return;
    setSaving(true);
    try {
      await updateStaff(editing.id, {
        fullName: editForm.fullName.trim(),
        ...(editForm.newPassword ? { newPassword: editForm.newPassword } : {}),
      });
      toastSuccess(`${editForm.fullName.trim()} updated.`);
      setEditing(null);
      await load(true);
    } catch (err) {
      toastError(normalizeApiError(err, "Could not update the staff member.").message);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async () => {
    if (!confirm || confirmBusy) return;
    setConfirmBusy(true);
    try {
      const data = await setStaffStatus(confirm.id, !confirm.isActive);
      toastSuccess(
        confirm.isActive
          ? data.unassignedFromCounter
            ? `${confirm.fullName} deactivated and unassigned from ${data.unassignedFromCounter.name}.`
            : `${confirm.fullName} deactivated.`
          : `${confirm.fullName} activated. Assign them to a counter to start serving.`
      );
      setConfirm(null);
      await load(true);
    } catch (err) {
      // e.g. 409 while serving a token — keep the modal open context
      // by surfacing the exact backend reason.
      toastError(normalizeApiError(err, "Action failed. Please try again.").message);
      setConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff Management"
        description="Staff accounts are created by admins only. Public registration always creates customer accounts."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => load(true)} disabled={loading}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
            <Button onClick={() => { setCreateForm(EMPTY_CREATE); setCreateErrors({}); setCreateOpen(true); }}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Add Staff
            </Button>
          </div>
        }
      />

      {error && <ErrorDisplay title="Staff unavailable" message={error} onRetry={() => load()} />}

      <Card>
        <CardHeader title="All Staff Members" description="Assign counters, edit details, or activate/deactivate accounts." />
        <div className="flex flex-wrap gap-3 px-5 pt-4 sm:px-6">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name or email…" label="Search staff" />
          <Select
            value={statusFilter}
            onChange={(v) => { setStatusFilter(v); setPage(1); }}
            className="w-full sm:w-44"
            options={[
              { value: "all", label: "All staff" },
              { value: "active", label: "Active only" },
              { value: "inactive", label: "Inactive only" },
            ]}
          />
        </div>
        {loading ? (
          <div className="p-5 sm:p-6"><CardSkeleton className="h-56" /></div>
        ) : staff.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No staff members found"
            description="Try a different search, or add a staff account."
            action={<Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" aria-hidden="true" />Add Staff</Button>}
          />
        ) : (
          <>
            <div className="pt-2">
              <DataTable
                columns={[
                  {
                    key: "name",
                    label: "Staff Member",
                    render: (row) => (
                      <div>
                        <p className="font-semibold">{row.fullName}</p>
                        <p className="text-xs text-body dark:text-slate-400">{row.email}</p>
                      </div>
                    ),
                  },
                  {
                    key: "counter",
                    label: "Assigned Counter",
                    render: (row) => (
                      <div className="min-w-48">
                        <Select
                          value={row.assignedCounter ? row.assignedCounter.id : ""}
                          onChange={(counterId) => handleAssignCounter(row, counterId)}
                          options={counterOptionsFor(row)}
                          disabled={!row.isActive || assigningId === row.id}
                          aria-label={`Assign counter to ${row.fullName}`}
                        />
                        {row.assignedCounter && row.assignedCounter.service && (
                          <p className="mt-1 text-xs text-body dark:text-slate-400">
                            {row.assignedCounter.service.name} · counter {row.assignedCounter.status}
                          </p>
                        )}
                        {!row.isActive && (
                          <p className="mt-1 text-xs text-body dark:text-slate-400">
                            Activate to assign a counter.
                          </p>
                        )}
                      </div>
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
                  { key: "joined", label: "Joined", render: (row) => formatDateTime(row.createdAt) },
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
                        <Button variant="ghost" size="sm" onClick={() => setConfirm(row)}>
                          <Power className="h-4 w-4" aria-hidden="true" />
                          {row.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
                    ),
                  },
                ]}
                rows={staff}
              />
            </div>
            <Pagination pagination={pagination} onPageChange={(nextPage) => setPage(nextPage)} />
          </>
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={() => !saving && setCreateOpen(false)}
        title="Add Staff Member"
        description="The account gets the staff role. Share the temporary password with them securely."
        footer={
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="staff-create-form" disabled={saving}>
              {saving ? "Creating…" : "Create Staff Account"}
            </Button>
          </div>
        }
      >
        <form id="staff-create-form" onSubmit={handleCreate} className="space-y-4" noValidate>
          <Input
            label="Full Name"
            value={createForm.fullName}
            onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })}
            error={createErrors.fullName}
            placeholder="e.g. Priya Sharma"
            required
          />
          <Input
            label="Email"
            type="email"
            value={createForm.email}
            onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
            error={createErrors.email}
            placeholder="staff@example.com"
            required
          />
          <div>
            <Input
              label="Temporary Password"
              type="password"
              value={createForm.temporaryPassword}
              onChange={(e) => setCreateForm({ ...createForm, temporaryPassword: e.target.value })}
              error={createErrors.temporaryPassword}
              placeholder="Set a temporary password"
              required
            />
            <p className="mt-1.5 text-sm text-body dark:text-slate-400">
              {passwordHint(createForm.temporaryPassword)}
            </p>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editing)}
        onClose={() => !saving && setEditing(null)}
        title="Edit Staff Member"
        description={editing ? `Email ${editing.email} is the login identity and cannot be changed here.` : ""}
        footer={
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="staff-edit-form" disabled={saving}>
              {saving ? "Saving…" : "Save Changes"}
            </Button>
          </div>
        }
      >
        <form id="staff-edit-form" onSubmit={handleEdit} className="space-y-4" noValidate>
          <Input
            label="Full Name"
            value={editForm.fullName}
            onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
            error={editErrors.fullName}
            required
          />
          <div>
            <Input
              label="Reset Password (optional)"
              type="password"
              value={editForm.newPassword}
              onChange={(e) => setEditForm({ ...editForm, newPassword: e.target.value })}
              error={editErrors.newPassword}
              placeholder="Leave blank to keep current password"
            />
            <p className="mt-1.5 text-sm text-body dark:text-slate-400">
              {editForm.newPassword ? passwordHint(editForm.newPassword) : "Only fill this to set a new password for this staff member."}
            </p>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={handleConfirm}
        busy={confirmBusy}
        danger={confirm ? confirm.isActive : false}
        title={confirm ? `${confirm.isActive ? "Deactivate" : "Activate"} ${confirm.fullName}?` : ""}
        description={
          confirm
            ? confirm.isActive
              ? confirm.assignedCounter
                ? `They will be unassigned from ${confirm.assignedCounter.name} and will no longer be able to sign in. If they are currently serving a token, deactivation is blocked until it is completed or skipped.`
                : "They will no longer be able to sign in. Their account and history are preserved."
              : "They will be able to sign in again. Assign them to a counter so they can serve a queue."
            : ""
        }
        confirmLabel={confirm && confirm.isActive ? "Deactivate" : "Activate"}
      />
    </div>
  );
}

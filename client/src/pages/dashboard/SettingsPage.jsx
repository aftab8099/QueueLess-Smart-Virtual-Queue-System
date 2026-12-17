import { useEffect, useState } from "react";
import { BellRing, CheckCircle2, Lock, Mail, Moon, Save, ShieldCheck, Sun, UserRound } from "lucide-react";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Card, { CardHeader } from "../../components/Card";
import Input from "../../components/Input";
import { roleLabel, useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { authErrorMessage, authFieldErrors, updateProfileRequest } from "../../services/authService";
import { validateName } from "../../utils/validation";

/**
 * Settings (Phase 3): profile is connected to the real profile API
 * (full name editable; email and role are read-only). Password
 * change and notification preferences are honest placeholders for
 * later phases — nothing pretends to save.
 */
export default function SettingsPage() {
  const { theme, toggleTheme } = useTheme();
  const { user, updateUser } = useAuth();
  const [fullName, setFullName] = useState("");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [preferences, setPreferences] = useState({
    turnAlerts: true,
    tokenUpdates: true,
    weeklySummary: false,
  });

  useEffect(() => {
    if (user) setFullName(user.fullName);
  }, [user]);

  const saveProfile = async (event) => {
    event.preventDefault();
    const nameError = validateName(fullName);
    setErrors({ fullName: nameError });
    setSuccess("");
    setFormError("");
    if (nameError) return;

    setSaving(true);
    try {
      const updatedUser = await updateProfileRequest({ fullName: fullName.trim() });
      updateUser(updatedUser);
      setSuccess("Profile updated successfully.");
    } catch (error) {
      const fieldErrors = authFieldErrors(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      setFormError(authErrorMessage(error, "Could not update your profile. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const preferenceRows = [
    {
      key: "turnAlerts",
      title: "Turn alerts",
      description: "Notify me when my turn is approaching.",
    },
    {
      key: "tokenUpdates",
      title: "Token updates",
      description: "Notify me when a token is confirmed, skipped or completed.",
    },
    {
      key: "weeklySummary",
      title: "Weekly summary",
      description: "Send a weekly summary of my visits and waiting time.",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-heading dark:text-white">
            Settings
          </h2>
          <p className="mt-1 text-sm text-body dark:text-slate-400">
            Manage your profile and preferences.
          </p>
        </div>
        {user && <Badge tone="indigo">{roleLabel(user.role)} account</Badge>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Profile" description="Your account details on QueueLess." />
          <form onSubmit={saveProfile} noValidate className="space-y-5 px-5 pb-6 pt-5 sm:px-6">
            {success && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-700 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-300"
              >
                <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                {success}
              </div>
            )}
            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              >
                {formError}
              </div>
            )}
            <Input
              label="Full name"
              icon={UserRound}
              value={fullName}
              onChange={(event) => {
                setFullName(event.target.value);
                setErrors({});
                setSuccess("");
              }}
              error={errors.fullName}
              autoComplete="name"
              disabled={saving}
            />
            <div>
              <Input
                label="Email"
                type="email"
                icon={Mail}
                value={user ? user.email : ""}
                readOnly
                disabled
                autoComplete="email"
              />
              <p className="mt-1.5 text-[13px] text-body dark:text-slate-400">
                Email cannot be changed from here.
              </p>
            </div>
            <p className="flex items-center gap-2 text-sm text-body dark:text-slate-400">
              <ShieldCheck className="h-4.5 w-4.5 text-primary dark:text-indigo-300" aria-hidden="true" />
              Role: <span className="font-semibold text-heading dark:text-white">{user ? roleLabel(user.role) : ""}</span>
            </p>
            <Button type="submit" disabled={saving}>
              <Save className="h-4.5 w-4.5" aria-hidden="true" />
              {saving ? "Saving…" : "Save profile"}
            </Button>
          </form>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Appearance" description="Choose how QueueLess looks on this device." />
            <div className="flex items-center justify-between gap-4 px-5 pb-6 pt-5 sm:px-6">
              <p className="flex items-center gap-2.5 text-sm font-medium text-heading dark:text-slate-100">
                {theme === "dark" ? (
                  <Moon className="h-5 w-5 text-primary dark:text-indigo-300" aria-hidden="true" />
                ) : (
                  <Sun className="h-5 w-5 text-warning" aria-hidden="true" />
                )}
                {theme === "dark" ? "Dark theme is on" : "Light theme is on"}
              </p>
              <Button variant="secondary" onClick={toggleTheme}>
                Switch to {theme === "dark" ? "light" : "dark"}
              </Button>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Notification preferences"
              description="Saved on this device for now — account-level preferences arrive with notifications in a later phase."
            />
            <ul className="divide-y divide-slate-100 px-5 pb-4 dark:divide-slate-800/60 sm:px-6">
              {preferenceRows.map((row) => (
                <li key={row.key} className="flex items-center justify-between gap-4 py-4">
                  <div>
                    <p className="flex items-center gap-2 text-sm font-semibold text-heading dark:text-slate-100">
                      <BellRing className="h-4 w-4 text-primary dark:text-indigo-300" aria-hidden="true" />
                      {row.title}
                    </p>
                    <p className="mt-0.5 text-[13px] text-body dark:text-slate-400">{row.description}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences[row.key]}
                    aria-label={row.title}
                    onClick={() =>
                      setPreferences((current) => ({ ...current, [row.key]: !current[row.key] }))
                    }
                    className={`relative h-6 w-11 shrink-0 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
                      preferences[row.key] ? "bg-primary" : "bg-slate-300 dark:bg-slate-700"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                        preferences[row.key] ? "left-[22px]" : "left-0.5"
                      }`}
                    />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card className="lg:col-span-2">
          <CardHeader
            title="Change password"
            description="Password change will be available in a later phase. Your current password stays active until then."
          />
          <div className="grid gap-5 px-5 pb-6 pt-5 sm:px-6 md:grid-cols-3">
            <Input label="Current password" type="password" icon={Lock} value="" disabled autoComplete="current-password" />
            <Input label="New password" type="password" icon={Lock} value="" disabled autoComplete="new-password" />
            <Input label="Confirm new password" type="password" icon={Lock} value="" disabled autoComplete="new-password" />
            <div className="md:col-span-3">
              <Button variant="secondary" disabled>
                Update password (coming in a later phase)
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { BellRing, CheckCircle2, Lock, Mail, Moon, Save, ShieldCheck, Sun, UserRound } from "lucide-react";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Card, { CardHeader } from "../../components/Card";
import Input from "../../components/Input";
import { roleLabel, useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { authErrorMessage, authFieldErrors, updateProfileRequest } from "../../services/authService";
import { changePassword, updateProfile } from "../../services/userService";
import { normalizeApiError } from "../../services/api";
import { validateName, validatePassword } from "../../utils/validation";

/**
 * Settings: profile, notification preferences and password change
 * are wired to the real APIs. A preference toggle only stays
 * flipped when the backend echoes the saved value back — if the
 * account-level preference is not supported yet, the toggle
 * reverts and the page says so instead of pretending to save.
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
    emailNotifications: true,
    positionUpdateNotifications: true,
    announcementNotifications: true,
  });
  const [savingPreference, setSavingPreference] = useState("");
  const [preferenceError, setPreferenceError] = useState("");
  const [passwords, setPasswords] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  const loadedUserIdRef = useRef(null);
  useEffect(() => {
    if (user) {
      if (loadedUserIdRef.current !== user.id) {
        loadedUserIdRef.current = user.id;
        setFullName(user.fullName);
      }
      const saved = user.notificationPreferences;
      if (saved && typeof saved === "object") {
        setPreferences({
          emailNotifications: saved.emailNotifications !== false,
          positionUpdateNotifications: saved.positionUpdateNotifications !== false,
          announcementNotifications: saved.announcementNotifications !== false,
        });
      }
    }
  }, [user]);

  const togglePreference = async (key) => {
    if (savingPreference) return;
    const next = { ...preferences, [key]: !preferences[key] };
    setPreferences(next);
    setPreferenceError("");
    setSavingPreference(key);
    try {
      const updatedUser = await updateProfile({ notificationPreferences: next });
      const saved = updatedUser && updatedUser.notificationPreferences;
      if (
        !saved ||
        saved.emailNotifications !== next.emailNotifications ||
        saved.positionUpdateNotifications !== next.positionUpdateNotifications ||
        saved.announcementNotifications !== next.announcementNotifications
      ) {
        // Backend accepted the request but did not persist/echo the
        // preference — do not claim it saved.
        setPreferences(preferences);
        setPreferenceError(
          "Account-level notification preferences are not available on the server yet, so this change was not saved."
        );
        return;
      }
      updateUser(updatedUser);
    } catch (error) {
      setPreferences(preferences);
      setPreferenceError(
        normalizeApiError(
          error,
          "Could not save this preference. Please try again."
        ).message
      );
    } finally {
      setSavingPreference("");
    }
  };

  const submitPasswordChange = async (event) => {
    event.preventDefault();
    if (changingPassword) return;
    const nextErrors = {};
    if (!passwords.currentPassword) {
      nextErrors.currentPassword = "Current password is required.";
    }
    nextErrors.newPassword = validatePassword(passwords.newPassword);
    if (!nextErrors.newPassword && passwords.newPassword === passwords.currentPassword) {
      nextErrors.newPassword = "New password must be different from your current password.";
    }
    if (passwords.confirmPassword !== passwords.newPassword) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }
    Object.keys(nextErrors).forEach((key) => {
      if (!nextErrors[key]) delete nextErrors[key];
    });
    setPasswordErrors(nextErrors);
    setPasswordError("");
    setPasswordSuccess("");
    if (Object.keys(nextErrors).length) return;

    setChangingPassword(true);
    try {
      await changePassword({
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      setPasswords({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setPasswordSuccess("Password updated successfully. Use your new password next time you log in.");
    } catch (error) {
      const normalized = normalizeApiError(
        error,
        "Could not change your password. Please try again."
      );
      const fieldErrors = authFieldErrors(error);
      if (Object.keys(fieldErrors).length) setPasswordErrors(fieldErrors);
      setPasswordError(
        normalized.status === 404
          ? "Password change is not available on the server yet — your current password is unchanged."
          : normalized.message
      );
    } finally {
      setChangingPassword(false);
    }
  };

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
      key: "positionUpdateNotifications",
      title: "Position updates",
      description: "Notify me when my turn is approaching.",
    },
    {
      key: "announcementNotifications",
      title: "Announcements",
      description: "Receive announcements from the service team.",
    },
    {
      key: "emailNotifications",
      title: "Email notifications",
      description: "Also send queue updates by email when email is enabled.",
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
              description="Saved to your account. A change only stays on once the server confirms it."
            />
            {preferenceError && (
              <div
                role="alert"
                className="mx-5 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300 sm:mx-6"
              >
                {preferenceError}
              </div>
            )}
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
                    disabled={Boolean(savingPreference)}
                    onClick={() => togglePreference(row.key)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-slate-900 ${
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
            description="Enter your current password and choose a new one (at least 8 characters, with a letter and a number)."
          />
          <form onSubmit={submitPasswordChange} noValidate className="px-5 pb-6 pt-5 sm:px-6">
            {passwordSuccess && (
              <div
                role="status"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-700 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-300"
              >
                <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                {passwordSuccess}
              </div>
            )}
            {passwordError && (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              >
                {passwordError}
              </div>
            )}
            <div className="grid gap-5 md:grid-cols-3">
              <Input
                label="Current password"
                type="password"
                icon={Lock}
                value={passwords.currentPassword}
                onChange={(event) => {
                  setPasswords((current) => ({ ...current, currentPassword: event.target.value }));
                  setPasswordErrors((current) => ({ ...current, currentPassword: "" }));
                  setPasswordSuccess("");
                }}
                error={passwordErrors.currentPassword}
                autoComplete="current-password"
                disabled={changingPassword}
              />
              <Input
                label="New password"
                type="password"
                icon={Lock}
                value={passwords.newPassword}
                onChange={(event) => {
                  setPasswords((current) => ({ ...current, newPassword: event.target.value }));
                  setPasswordErrors((current) => ({ ...current, newPassword: "" }));
                  setPasswordSuccess("");
                }}
                error={passwordErrors.newPassword}
                autoComplete="new-password"
                disabled={changingPassword}
              />
              <Input
                label="Confirm new password"
                type="password"
                icon={Lock}
                value={passwords.confirmPassword}
                onChange={(event) => {
                  setPasswords((current) => ({ ...current, confirmPassword: event.target.value }));
                  setPasswordErrors((current) => ({ ...current, confirmPassword: "" }));
                  setPasswordSuccess("");
                }}
                error={passwordErrors.confirmPassword}
                autoComplete="new-password"
                disabled={changingPassword}
              />
            </div>
            <div className="mt-5">
              <Button type="submit" disabled={changingPassword}>
                <Lock className="h-4.5 w-4.5" aria-hidden="true" />
                {changingPassword ? "Updating…" : "Update password"}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, LoaderCircle, Lock, Mail, UserRound } from "lucide-react";
import Button from "../components/Button";
import Input from "../components/Input";
import { roleHomePath, useAuth } from "../context/AuthContext";
import { authErrorMessage, authFieldErrors } from "../services/authService";
import { validateEmail, validateName, validatePassword } from "../utils/validation";

/**
 * Register page connected to the real API (Phase 3).
 * Public registration always creates a standard user account; the
 * backend sets the session cookie and we land on the dashboard.
 */
export default function RegisterPage() {
  const { user, loading: sessionLoading, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!sessionLoading && user) {
      navigate(roleHomePath(user.role), { replace: true });
    }
  }, [sessionLoading, user, navigate]);

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setErrors((current) => ({ ...current, [field]: "" }));
    setFormError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {
      fullName: validateName(form.fullName),
      email: validateEmail(form.email),
      password: validatePassword(form.password),
      confirmPassword: !form.confirmPassword
        ? "Please confirm your password."
        : form.confirmPassword !== form.password
          ? "Passwords do not match."
          : "",
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    setFormError("");
    try {
      const registeredUser = await register({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      navigate(roleHomePath(registeredUser.role), { replace: true });
    } catch (error) {
      const fieldErrors = authFieldErrors(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      setFormError(authErrorMessage(error, "Registration failed. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-heading dark:text-white">
        Create your account
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-body dark:text-slate-400">
        Join QueueLess and never stand in a physical line again.
      </p>

      {formError && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden="true" />
          {formError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
        <Input
          label="Full name"
          icon={UserRound}
          placeholder="Enter your full name"
          autoComplete="name"
          value={form.fullName}
          onChange={update("fullName")}
          error={errors.fullName}
          disabled={submitting}
        />
        <Input
          label="Email"
          type="email"
          icon={Mail}
          placeholder="you@example.com"
          autoComplete="email"
          value={form.email}
          onChange={update("email")}
          error={errors.email}
          disabled={submitting}
        />
        <div>
          <Input
            label="Password"
            type="password"
            icon={Lock}
            placeholder="At least 8 characters"
            autoComplete="new-password"
            value={form.password}
            onChange={update("password")}
            error={errors.password}
            disabled={submitting}
          />
          {!errors.password && (
            <p className="mt-1.5 text-[13px] text-body dark:text-slate-400">
              Use at least 8 characters with a letter and a number.
            </p>
          )}
        </div>
        <Input
          label="Confirm password"
          type="password"
          icon={Lock}
          placeholder="Repeat your password"
          autoComplete="new-password"
          value={form.confirmPassword}
          onChange={update("confirmPassword")}
          error={errors.confirmPassword}
          disabled={submitting}
        />
        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting ? (
            <>
              <LoaderCircle className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
              Creating account…
            </>
          ) : (
            <>
              Register
              <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
            </>
          )}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-body dark:text-slate-400">
        Already have an account?{" "}
        <Link to="/login" className="font-semibold text-primary transition hover:text-primary-hover">
          Log in
        </Link>
      </p>
    </div>
  );
}

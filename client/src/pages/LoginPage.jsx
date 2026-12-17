import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, ArrowRight, LoaderCircle, Lock, Mail } from "lucide-react";
import Button from "../components/Button";
import Input from "../components/Input";
import { roleHomePath, useAuth } from "../context/AuthContext";
import { authErrorMessage, authFieldErrors } from "../services/authService";
import { validateEmail } from "../utils/validation";

/**
 * Login page connected to the real API (Phase 3).
 * On success the backend sets an HttpOnly cookie and we redirect to
 * the dashboard for the user's role (or back to the page they were
 * trying to open, when it belongs to their role).
 */
export default function LoginPage() {
  const { user, loading: sessionLoading, login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({ email: "", password: "", remember: false });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Already signed in? Go straight to the right dashboard.
  useEffect(() => {
    if (!sessionLoading && user) {
      navigate(roleHomePath(user.role), { replace: true });
    }
  }, [sessionLoading, user, navigate]);

  const update = (field) => (event) => {
    const value = field === "remember" ? event.target.checked : event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: "" }));
    setFormError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {
      email: validateEmail(form.email),
      password: form.password ? "" : "Password is required.",
    };
    setErrors(nextErrors);
    if (nextErrors.email || nextErrors.password) return;

    setSubmitting(true);
    setFormError("");
    try {
      const loggedInUser = await login({
        email: form.email.trim(),
        password: form.password,
        rememberMe: form.remember,
      });
      const home = roleHomePath(loggedInUser.role);
      const redirect = searchParams.get("redirect");
      const destination =
        redirect && (redirect === home || redirect.startsWith(`${home}/`))
          ? redirect
          : home;
      navigate(destination, { replace: true });
    } catch (error) {
      const fieldErrors = authFieldErrors(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      setFormError(authErrorMessage(error, "Login failed. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-heading dark:text-white">
        Welcome back
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-body dark:text-slate-400">
        Log in to track your tokens and manage your queues.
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
        <Input
          label="Password"
          type="password"
          icon={Lock}
          placeholder="Enter your password"
          autoComplete="current-password"
          value={form.password}
          onChange={update("password")}
          error={errors.password}
          disabled={submitting}
        />
        <div className="flex items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-body dark:text-slate-300">
            <input
              type="checkbox"
              checked={form.remember}
              onChange={update("remember")}
              disabled={submitting}
              className="h-4 w-4 rounded border-line accent-indigo-600 focus:ring-primary dark:border-slate-600"
            />
            Remember me
          </label>
          <Link
            to="/forgot-password"
            className="text-sm font-semibold text-primary transition hover:text-primary-hover"
          >
            Forgot password?
          </Link>
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting ? (
            <>
              <LoaderCircle className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
              Logging in…
            </>
          ) : (
            <>
              Login
              <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
            </>
          )}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-body dark:text-slate-400">
        New to QueueLess?{" "}
        <Link to="/register" className="font-semibold text-primary transition hover:text-primary-hover">
          Create an account
        </Link>
      </p>
    </div>
  );
}

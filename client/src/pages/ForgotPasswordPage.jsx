import { Link } from "react-router-dom";
import { AlertTriangle, ArrowLeft } from "lucide-react";

/**
 * Forgot-password page — honest notice. Email-based password reset
 * is not implemented on the backend yet, so this page must not
 * promise a reset link or collect an email it cannot act on.
 */
export default function ForgotPasswordPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-heading dark:text-white">
        Forgot your password?
      </h1>

      <div
        role="alert"
        className="mt-6 flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-sm leading-relaxed text-amber-900 ring-1 ring-inset ring-amber-600/25 dark:bg-amber-500/10 dark:text-amber-100"
      >
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold">Password reset by email is not available yet.</p>
          <p className="mt-1">
            We cannot send you a reset link right now, and no email will be
            sent from this page. If you remember your password, log in as
            usual — once signed in, you can change it from Settings. If you
            are locked out, please contact the administrator of your
            QueueLess service to reset your account.
          </p>
        </div>
      </div>

      <p className="mt-6 text-center text-sm text-body dark:text-slate-400">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 font-semibold text-primary transition hover:text-primary-hover"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to login
        </Link>
      </p>
    </div>
  );
}

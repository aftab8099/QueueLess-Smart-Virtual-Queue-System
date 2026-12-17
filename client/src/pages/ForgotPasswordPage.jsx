import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Mail, Send } from "lucide-react";
import Button from "../components/Button";
import Input from "../components/Input";
import { usePreviewNotice } from "../components/PreviewNotice";
import { validateEmail } from "../utils/validation";

/**
 * Forgot-password UI. Email-based password reset is not part of
 * Phase 3, so submitting shows an honest notice — no email is sent
 * and nothing pretends otherwise.
 */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const notice = usePreviewNotice();

  const handleSubmit = (event) => {
    event.preventDefault();
    const emailError = validateEmail(email);
    setError(emailError);
    if (emailError) return;
    notice.show(
      "Password reset",
      "Password reset by email is not available yet — it arrives in a later phase, so no email has been sent. If you remember your password, you can log in as usual."
    );
  };

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-heading dark:text-white">
        Forgot your password?
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-body dark:text-slate-400">
        Enter the email linked to your account and we will send you a secure link to
        reset your password.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
        <Input
          label="Email"
          type="email"
          icon={Mail}
          placeholder="you@example.com"
          autoComplete="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setError("");
          }}
          error={error}
        />
        <Button type="submit" size="lg" className="w-full">
          <Send className="h-4.5 w-4.5" aria-hidden="true" />
          Send reset link
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-body dark:text-slate-400">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 font-semibold text-primary transition hover:text-primary-hover"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to login
        </Link>
      </p>
      {notice.element}
    </div>
  );
}

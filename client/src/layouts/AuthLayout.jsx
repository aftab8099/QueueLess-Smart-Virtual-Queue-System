import { Outlet } from "react-router-dom";
import { BellRing, Clock3, QrCode, ShieldCheck } from "lucide-react";
import Logo from "../components/Logo";

const POINTS = [
  { icon: Clock3, text: "Track your position and waiting time in real time" },
  { icon: BellRing, text: "Get notified before your turn arrives" },
  { icon: QrCode, text: "Verify your turn instantly with a QR code" },
  { icon: ShieldCheck, text: "Your token stays private and secure" },
];

/** Split-screen shell for login / register / forgot-password. */
export default function AuthLayout() {
  return (
    <div className="flex min-h-screen bg-app-bg dark:bg-slate-950">
      {/* Brand panel (desktop) */}
      <aside className="relative hidden w-[44%] overflow-hidden bg-slate-950 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-primary/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-40 -right-24 h-96 w-96 rounded-full bg-violet-600/25 blur-3xl"
        />
        <div className="relative">
          <Logo dark />
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-bold leading-tight tracking-tight text-white">
            Skip the wait.
            <span className="block bg-gradient-to-r from-indigo-300 to-violet-300 bg-clip-text text-transparent">
              Own your time.
            </span>
          </h2>
          <ul className="mt-8 space-y-4">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-[15px] text-slate-300">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-indigo-300">
                  <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-slate-500">
          Smart Virtual Queue Management for hospitals, banks, service centres and more.
        </p>
      </aside>

      {/* Form side */}
      <main className="flex flex-1 flex-col px-4 py-8 sm:px-8">
        <div className="lg:hidden">
          <Logo />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <Outlet />
        </div>
        <p className="text-center text-xs text-body dark:text-slate-500">
          © {new Date().getFullYear()} QueueLess. All rights reserved.
        </p>
      </main>
    </div>
  );
}

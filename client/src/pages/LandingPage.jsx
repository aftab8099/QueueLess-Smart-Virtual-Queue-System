import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  BellRing,
  Building2,
  CheckCircle2,
  Clock3,
  Menu,
  QrCode,
  Sparkles,
  Ticket,
  UserRound,
  Users,
  X,
} from "lucide-react";
import Logo from "../components/Logo";
import Button from "../components/Button";
import Badge from "../components/Badge";
import Card from "../components/Card";
import ApiStatusCard from "../components/ApiStatusCard";
import { useHealthCheck } from "../hooks/useHealthCheck";
import { roleHomePath, useAuth } from "../context/AuthContext";
import Avatar from "../components/Avatar";
import { currentToken } from "../data/previewData";

const NAV_LINKS = [
  { label: "Home", href: "#home" },
  { label: "Features", href: "#features" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "About", href: "#about" },
];

const FEATURES = [
  {
    icon: Ticket,
    title: "Virtual Token Generation",
    description:
      "Join any queue from your phone and receive a digital token instantly — no paper slips, no physical line.",
  },
  {
    icon: Clock3,
    title: "Real-Time Queue Tracking",
    description:
      "Watch your position move live and see exactly how many people are ahead of you at any moment.",
  },
  {
    icon: Sparkles,
    title: "Smart Waiting Time",
    description:
      "QueueLess estimates your waiting time from live service speed, so you can plan your arrival precisely.",
  },
  {
    icon: QrCode,
    title: "QR Code Verification",
    description:
      "Confirm your turn in seconds with secure QR verification when you reach the counter.",
  },
  {
    icon: BellRing,
    title: "Digital Notifications",
    description:
      "Get alerted as your turn approaches, so you never miss your slot while you wait comfortably.",
  },
  {
    icon: BarChart3,
    title: "Queue Analytics",
    description:
      "Organizations see peak hours, waiting trends and counter performance to staff smarter every day.",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Choose a Service",
    description:
      "Pick the organization and service you need — a hospital consultation, a bank counter, a service centre.",
  },
  {
    step: "02",
    title: "Get Your Digital Token",
    description:
      "Receive your virtual token instantly with your position in the queue and an estimated waiting time.",
  },
  {
    step: "03",
    title: "Track Your Turn",
    description:
      "Follow your progress from anywhere and arrive just in time. Verify with QR and you are done.",
  },
];

const BENEFITS = [
  {
    icon: UserRound,
    title: "For Customers",
    points: [
      "No standing in long physical lines",
      "Wait anywhere — home, office or café",
      "Clear position and waiting-time updates",
    ],
  },
  {
    icon: Building2,
    title: "For Organizations",
    points: [
      "Calmer, uncrowded waiting areas",
      "Live visibility across every counter",
      "Analytics to plan staff and peak hours",
    ],
  },
  {
    icon: Users,
    title: "For Staff",
    points: [
      "One clear console for the next token",
      "Call, skip or complete in a single tap",
      "Less crowd management, more service",
    ],
  },
];

/** Dashboard preview built from real QueueLess components (preview data). */
function DashboardPreview() {
  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="absolute -inset-6 rounded-[2rem] bg-gradient-to-br from-indigo-200/60 via-violet-100/50 to-transparent blur-2xl dark:from-indigo-500/20 dark:via-violet-500/10"
      />
      <Card className="relative overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-red-400" aria-hidden="true" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" aria-hidden="true" />
            <span className="h-2.5 w-2.5 rounded-full bg-green-400" aria-hidden="true" />
          </div>
          <Badge status="Preview">Preview data</Badge>
        </div>
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-body dark:text-slate-400">
                Your token
              </p>
              <p className="mt-1 text-3xl font-bold tracking-tight text-heading dark:text-white">
                {currentToken.number}
              </p>
              <p className="mt-1 text-sm text-body dark:text-slate-400">
                {currentToken.service} · {currentToken.organization}
              </p>
            </div>
            <Badge status={currentToken.status} dot />
          </div>

          <div>
            <div className="flex items-center justify-between text-[13px] font-medium">
              <span className="text-body dark:text-slate-400">
                Now serving{" "}
                <span className="font-semibold text-heading dark:text-white">
                  {currentToken.nowServing}
                </span>
              </span>
              <span className="text-primary dark:text-indigo-300">
                {currentToken.peopleAhead} people ahead
              </span>
            </div>
            <div
              className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
              role="progressbar"
              aria-valuenow={currentToken.progress}
              aria-valuemin="0"
              aria-valuemax="100"
              aria-label="Queue progress"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary to-violet-500"
                style={{ width: `${currentToken.progress}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Position", value: `#${currentToken.position}` },
              { label: "Est. wait", value: `${currentToken.estimatedWaitMinutes} min` },
              { label: "Counter", value: "1" },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl bg-app-bg px-3 py-3 text-center dark:bg-slate-800/60"
              >
                <p className="text-base font-bold text-heading dark:text-white">{item.value}</p>
                <p className="mt-0.5 text-xs text-body dark:text-slate-400">{item.label}</p>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2.5 rounded-xl bg-green-50 px-4 py-3 text-sm font-medium text-green-800 dark:bg-green-500/10 dark:text-green-300">
            <BellRing className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
            We will notify you when your turn is near.
          </div>
        </div>
      </Card>
    </div>
  );
}

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { status, data, error, retry } = useHealthCheck();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate("/", { replace: true });
  };

  return (
    <div id="home" className="overflow-x-clip">
      {/* Navbar */}
      <header className="sticky top-0 z-40 border-b border-line/70 bg-white/85 backdrop-blur dark:border-slate-800 dark:bg-slate-950/85">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Logo />
          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                className="rounded-lg px-3.5 py-2 text-sm font-medium text-body transition hover:bg-slate-100 hover:text-heading focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            {user ? (
              <>
                <span className="flex items-center gap-2 pr-1 text-sm font-semibold text-heading dark:text-white">
                  <Avatar name={user.fullName} size="sm" />
                  <span className="max-w-[140px] truncate">{user.fullName}</span>
                </span>
                <Button variant="ghost" onClick={handleLogout}>
                  Log out
                </Button>
                <Button to={roleHomePath(user.role)}>
                  Dashboard
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" to="/login">
                  Login
                </Button>
                <Button to="/register">
                  Get Started
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-body transition hover:bg-slate-100 hover:text-heading focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-slate-300 dark:hover:bg-slate-800 md:hidden"
          >
            {menuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
        {menuOpen && (
          <nav
            aria-label="Mobile"
            className="border-t border-line bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-950 md:hidden"
          >
            <div className="space-y-1">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  onClick={() => setMenuOpen(false)}
                  className="block rounded-lg px-3 py-2.5 text-[15px] font-medium text-heading transition hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  {link.label}
                </a>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 dark:border-slate-800">
              {user ? (
                <>
                  <Button variant="secondary" onClick={handleLogout}>
                    Log out
                  </Button>
                  <Button to={roleHomePath(user.role)} onClick={() => setMenuOpen(false)}>
                    Dashboard
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="secondary" to="/login" onClick={() => setMenuOpen(false)}>
                    Login
                  </Button>
                  <Button to="/register" onClick={() => setMenuOpen(false)}>
                    Get Started
                  </Button>
                </>
              )}
            </div>
          </nav>
        )}
      </header>

      {/* Hero */}
      <section className="relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-gradient-to-b from-indigo-100/80 via-indigo-50/40 to-transparent dark:from-indigo-500/10 dark:via-indigo-500/5"
        />
        <div className="relative mx-auto grid w-full max-w-7xl items-center gap-12 px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-2 lg:gap-16 lg:px-8">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs font-semibold uppercase tracking-wide text-indigo-700 dark:border-indigo-500/30 dark:bg-slate-900 dark:text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Smart Virtual Queue Management
            </span>
            <h1 className="mt-6 text-4xl font-extrabold leading-[1.08] tracking-tight text-heading dark:text-white sm:text-5xl">
              Skip The Wait.{" "}
              <span className="bg-gradient-to-r from-primary to-violet-500 bg-clip-text text-transparent">
                Own Your Time.
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-body dark:text-slate-400 sm:text-lg">
              Experience smarter queues with real-time virtual tokens. Join a queue from
              anywhere and track your turn without standing in line.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" to={user ? roleHomePath(user.role) : "/register"}>
                {user ? "Go to Dashboard" : "Get Started"}
                <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
              </Button>
              <Button size="lg" variant="secondary" href="#features">
                Explore Features
              </Button>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-body dark:text-slate-400">
              {["No app download needed", "Works for any service counter", "Live position updates"].map(
                (point) => (
                  <li key={point} className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                    {point}
                  </li>
                )
              )}
            </ul>
          </div>
          <DashboardPreview />
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-20 py-16 sm:py-20">
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-wide text-primary">Features</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-heading dark:text-white">
              Everything a modern queue needs
            </h2>
            <p className="mt-3 text-base leading-relaxed text-body dark:text-slate-400">
              From the first token to the final verification, QueueLess keeps every step
              calm, clear and predictable.
            </p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, description }) => (
              <Card key={title} className="p-6 transition hover:-translate-y-0.5 hover:shadow-pop">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-primary dark:bg-indigo-500/10 dark:text-indigo-300">
                  <Icon className="h-5.5 w-5.5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-base font-semibold text-heading dark:text-white">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-body dark:text-slate-400">
                  {description}
                </p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-20 bg-white py-16 dark:bg-slate-900/50 sm:py-20">
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-wide text-primary">
              How It Works
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-heading dark:text-white">
              Three steps to a calmer wait
            </h2>
          </div>
          <ol className="mt-12 grid gap-5 md:grid-cols-3">
            {STEPS.map((item) => (
              <li key={item.step} className="relative rounded-2xl border border-line bg-app-bg p-6 dark:border-slate-800 dark:bg-slate-900">
                <span className="text-sm font-bold tracking-widest text-secondary">{item.step}</span>
                <h3 className="mt-3 text-lg font-semibold text-heading dark:text-white">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-body dark:text-slate-400">
                  {item.description}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Benefits */}
      <section className="py-16 sm:py-20">
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-wide text-primary">Benefits</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-heading dark:text-white">
              Better for everyone in the queue
            </h2>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {BENEFITS.map(({ icon: Icon, title, points }) => (
              <Card key={title} className="p-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300">
                  <Icon className="h-5.5 w-5.5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-base font-semibold text-heading dark:text-white">{title}</h3>
                <ul className="mt-3 space-y-2.5">
                  {points.map((point) => (
                    <li key={point} className="flex items-start gap-2 text-sm leading-relaxed text-body dark:text-slate-400">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                      {point}
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* About + live system status (Phase 1 health check) */}
      <section id="about" className="scroll-mt-20 bg-white py-16 dark:bg-slate-900/50 sm:py-20">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:px-8">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-primary">About</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-heading dark:text-white">
              Built to give people their time back
            </h2>
            <p className="mt-4 text-base leading-relaxed text-body dark:text-slate-400">
              QueueLess replaces physical lines with smart virtual queues for hospitals,
              banks, government offices and service centres. Customers join from anywhere
              and arrive exactly when it is their turn, while teams manage every counter
              from one clear dashboard.
            </p>
            <p className="mt-3 text-base leading-relaxed text-body dark:text-slate-400">
              The platform is being built phase by phase — the interface you see here is
              connected to the live QueueLess API, whose real status is shown alongside.
            </p>
            <div className="mt-6">
              <Button variant="secondary" to="/dashboard">
                View dashboard preview
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
          <ApiStatusCard status={status} data={data} error={error} onRetry={retry} />
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 sm:py-20">
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-14 text-center sm:px-12">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-primary/40 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-28 -right-16 h-72 w-72 rounded-full bg-violet-600/30 blur-3xl"
            />
            <div className="relative mx-auto max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Your Time Matters. Start QueueLess Today.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-300">
                Join your next queue from anywhere and arrive exactly when it is your turn.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Button size="lg" to={user ? roleHomePath(user.role) : "/register"}>
                  {user ? "Go to Dashboard" : "Get Started"}
                  <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
                </Button>
                <Button
                  size="lg"
                  variant="ghost"
                  href="#features"
                  className="text-slate-200 ring-1 ring-white/20 hover:bg-white/10 hover:text-white"
                >
                  Explore Features
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-line bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-4 lg:px-8">
          <div className="md:col-span-2">
            <Logo />
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-body dark:text-slate-400">
              QueueLess is a smart virtual queue management system that helps people skip
              physical lines and helps organizations serve them calmly.
            </p>
            <p className="mt-4 flex items-center gap-2 text-sm font-medium text-body dark:text-slate-400">
              <span
                className={`h-2 w-2 rounded-full ${
                  status === "connected"
                    ? "bg-success"
                    : status === "loading"
                      ? "bg-warning"
                      : "bg-danger"
                }`}
                aria-hidden="true"
              />
              {status === "connected"
                ? "API connected"
                : status === "loading"
                  ? "Checking API status…"
                  : "API unreachable"}
            </p>
          </div>
          <nav aria-label="Product">
            <h3 className="text-sm font-semibold text-heading dark:text-white">Product</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-body dark:text-slate-400">
              <li><a href="#features" className="transition hover:text-primary">Features</a></li>
              <li><a href="#how-it-works" className="transition hover:text-primary">How It Works</a></li>
              <li><Link to="/dashboard" className="transition hover:text-primary">Dashboard preview</Link></li>
              <li><Link to="/register" className="transition hover:text-primary">Get Started</Link></li>
            </ul>
          </nav>
          <nav aria-label="Support">
            <h3 className="text-sm font-semibold text-heading dark:text-white">Support</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-body dark:text-slate-400">
              <li><a href="#about" className="transition hover:text-primary">About QueueLess</a></li>
              <li><Link to="/login" className="transition hover:text-primary">Login</Link></li>
              <li><Link to="/forgot-password" className="transition hover:text-primary">Forgot password</Link></li>
            </ul>
          </nav>
        </div>
        <div className="border-t border-line dark:border-slate-800">
          <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-sm text-body dark:text-slate-500 sm:flex-row sm:px-6 lg:px-8">
            <p>© {new Date().getFullYear()} QueueLess. All rights reserved.</p>
            <p>Skip the wait. Own your time.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

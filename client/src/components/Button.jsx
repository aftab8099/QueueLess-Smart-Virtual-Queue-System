import { Link } from "react-router-dom";

const VARIANTS = {
  primary:
    "bg-primary text-white shadow-sm shadow-indigo-600/25 hover:bg-primary-hover focus-visible:ring-primary",
  secondary:
    "bg-white text-heading ring-1 ring-line hover:bg-slate-50 focus-visible:ring-primary dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700 dark:hover:bg-slate-700",
  ghost:
    "text-body hover:bg-slate-100 hover:text-heading focus-visible:ring-primary dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white",
  danger:
    "bg-danger text-white shadow-sm shadow-red-500/25 hover:bg-red-600 focus-visible:ring-danger",
  success:
    "bg-success text-white shadow-sm shadow-green-600/25 hover:bg-green-700 focus-visible:ring-success",
};

const SIZES = {
  sm: "h-9 px-3.5 text-sm",
  md: "h-10 px-4 text-sm",
  lg: "h-11 px-5 text-[15px]",
};

/**
 * Reusable button. Renders a router Link when `to` is given,
 * an anchor when `href` is given, otherwise a <button>.
 */
export default function Button({
  variant = "primary",
  size = "md",
  to,
  href,
  className = "",
  children,
  ...props
}) {
  const classes = `inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-slate-900 ${VARIANTS[variant]} ${SIZES[size]} ${className}`;

  if (to) {
    return (
      <Link to={to} className={classes} {...props}>
        {children}
      </Link>
    );
  }
  if (href) {
    return (
      <a href={href} className={classes} {...props}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" className={classes} {...props}>
      {children}
    </button>
  );
}

const SIZES = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
};

function initials(name = "") {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

/** Initials avatar with a subtle indigo-violet gradient. */
export default function Avatar({ name, size = "md", className = "" }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet-500 font-semibold text-white ${SIZES[size]} ${className}`}
    >
      {initials(name) || "Q"}
    </span>
  );
}

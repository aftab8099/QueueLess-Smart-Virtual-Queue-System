import { Compass } from "lucide-react";
import Button from "../components/Button";

/**
 * Fallback page for unknown routes.
 */
export default function NotFoundPage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col items-center px-4 py-24 text-center sm:px-6 lg:px-8">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-primary dark:bg-indigo-500/10 dark:text-indigo-300">
        <Compass className="h-7 w-7" aria-hidden="true" />
      </span>
      <h1 className="mt-6 text-3xl font-bold tracking-tight text-heading dark:text-white">
        Page not found
      </h1>
      <p className="mt-2 max-w-md text-body dark:text-slate-400">
        The page you are looking for does not exist or may have been moved.
      </p>
      <Button to="/" className="mt-6">
        Back to home
      </Button>
    </div>
  );
}

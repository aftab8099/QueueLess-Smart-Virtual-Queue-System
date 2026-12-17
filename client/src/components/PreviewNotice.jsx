import { useState } from "react";
import { Info } from "lucide-react";
import Modal from "./Modal";
import Button from "./Button";

/**
 * Honest "this arrives in a later phase" modal for preview actions.
 * Usage: const notice = usePreviewNotice(); ... notice.show("Call Next")
 * and render {notice.element}.
 */
export function usePreviewNotice() {
  const [state, setState] = useState(null);

  const show = (feature, detail) =>
    setState({
      feature,
      detail:
        detail ||
        "This is a Phase 2 interface preview. The working feature will be connected in a later phase, so nothing has been changed or submitted.",
    });

  const element = (
    <Modal
      open={Boolean(state)}
      onClose={() => setState(null)}
      title={state ? `${state.feature} — coming soon` : ""}
      description={state?.detail}
      footer={<Button onClick={() => setState(null)}>Got it</Button>}
    >
      <div className="flex items-center gap-2 rounded-lg bg-indigo-50 px-3.5 py-2.5 text-sm font-medium text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
        <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
        Preview interface — no live data is affected.
      </div>
    </Modal>
  );

  return { show, element };
}

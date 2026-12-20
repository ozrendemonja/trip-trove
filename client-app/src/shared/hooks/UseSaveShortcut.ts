import { useEffect, useEffectEvent } from "react";
import {
  isShortcut,
  keyComboFromEvent
} from "../../features/AI-table/utils/Shortcuts";

export function useSaveShortcut(onSave: () => void, enabled = true): void {
  const handleKeyDown = useEffectEvent((event: KeyboardEvent): void => {
    if (!isShortcut("form.save", keyComboFromEvent(event))) return;
    event.preventDefault();
    event.stopPropagation();
    onSave();
  });

  useEffect(() => {
    if (!enabled) return;

    // Give the active form priority over page-level shortcuts.
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () =>
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [enabled]);
}

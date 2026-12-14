import {
  Button,
  Toast,
  ToastTitle,
  Toaster,
  Tooltip,
  useId,
  useToastController
} from "@fluentui/react-components";
import { ArrowDownload20Regular } from "@fluentui/react-icons";
import { useEffect, useRef, useState, type ReactElement } from "react";
import type { GetItineraryResponse } from "../../clients/manager";
import type { Trip } from "./domain/Trip.types";
import type { PlanningWorkspace } from "./useTripPlanningWorkspace";

const LABEL = "Download itinerary";

function requestDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function ItineraryDownload({
  trip,
  workspace,
  unavailableReason,
  refresh
}: {
  trip: Trip;
  workspace: PlanningWorkspace;
  unavailableReason?: string;
  refresh: () => Promise<GetItineraryResponse | undefined>;
}): ReactElement {
  const toasterId = useId("itinerary-download");
  const { dispatchToast } = useToastController(toasterId);
  const attempt = useRef<AbortController>(undefined);
  const [downloading, setDownloading] = useState(false);
  useEffect(() => () => attempt.current?.abort(), []);

  const reason = downloading
    ? "Wait for the itinerary document to be prepared."
    : unavailableReason;
  const report = (
    message: string,
    intent: "info" | "warning" | "error"
  ): void =>
    dispatchToast(
      <Toast>
        <ToastTitle>{message}</ToastTitle>
      </Toast>,
      {
        intent,
        timeout: intent === "info" ? undefined : 8000,
        pauseOnHover: true
      }
    );

  const download = async (): Promise<void> => {
    if (reason || attempt.current || workspace.hasLocalWork()) return;
    const controller = new AbortController();
    attempt.current = controller;
    setDownloading(true);
    const version = workspace.writeVersion();
    const canContinue = (): boolean => {
      if (controller.signal.aborted) return false;
      if (workspace.hasLocalWork() || workspace.writeVersion() !== version) {
        report(
          "The download was interrupted by a planning change. Finish or resolve it and try again.",
          "warning"
        );
        return false;
      }
      return true;
    };

    try {
      const saved = await refresh();
      // The itinerary shows its existing refresh error if the read failed.
      if (!canContinue() || !saved) return;
      try {
        const { buildItineraryDocument } = await import("./itineraryDocument");
        if (!canContinue()) return;
        const { blob, filename } = await buildItineraryDocument(
          saved,
          trip,
          new Date()
        );
        if (!canContinue()) return;
        requestDownload(blob, filename);
        report("Download requested", "info");
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("Could not prepare the itinerary download.", error);
        report("The itinerary document couldn't be downloaded.", "error");
      }
    } finally {
      attempt.current = undefined;
      if (!controller.signal.aborted) setDownloading(false);
    }
  };

  return (
    <>
      <Tooltip
        content={reason ? `${LABEL} — ${reason}` : LABEL}
        relationship={reason ? "description" : "label"}
      >
        <Button
          appearance="subtle"
          size="small"
          aria-label={LABEL}
          icon={<ArrowDownload20Regular />}
          disabledFocusable={!!reason}
          onPointerDown={(event) => {
            if (reason) event.preventDefault();
          }}
          onClick={() => void download()}
        />
      </Tooltip>
      <Toaster toasterId={toasterId} />
    </>
  );
}

import { Badge } from "@fluentui/react-components";
import { City16Regular } from "@fluentui/react-icons";
import type { ReactElement } from "react";
import { destinationKey, type BoardPlace } from "./Board.types";

type DestinationKind = "City" | "Region";

export function labelDestinations<T extends BoardPlace>(
  destinations: readonly T[]
): {
  destination: T;
  key: string;
  label: string;
  badge?: DestinationKind;
}[] {
  return destinations.map((destination) => {
    const { name } = destination;
    const key = destinationKey(destination);
    const kind = destination.kind === "REGION" ? "Region" : "City";
    const collision = destinations.some(
      (other) => other.name === name && destinationKey(other) !== key
    );
    return {
      destination,
      key,
      label: collision ? `${name} (${kind})` : name,
      badge: collision ? kind : undefined
    };
  });
}

function RegionMark(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.1"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path
        d="M1 6 4.5 5 6 1.5 9 2.5 11 1 15 3 13.5 7l1 3L11 11l-.5 3-3 .5L5 12H2l.5-3Z"
        fill="currentColor"
        fillOpacity=".08"
      />
      <path d="M6 1.5 7.5 5 6 7 9 8.5 8 11l2.5 3M9 8.5 12 8 13.5 7M6 7 2 8" />
      <path d="M1 6 4.5 5 6 1.5 7.5 5 6 7 2 8Z" fill="currentColor" />
    </svg>
  );
}

export function DestinationBadge({
  kind
}: {
  kind: DestinationKind;
}): ReactElement {
  return (
    <Badge
      className="board-destination-badge"
      data-area={kind}
      appearance="tint"
      icon={kind === "City" ? <City16Regular /> : <RegionMark />}
    >
      {kind}
    </Badge>
  );
}

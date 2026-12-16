import type { ReactElement } from "react";
import {
  Button,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Text
} from "@fluentui/react-components";
import { Info16Regular } from "@fluentui/react-icons";
import type { TripAttractionGroup } from "../../my-trip/domain/TripPlanning.types";
import { COLUMN_TO_GROUP } from "../utils/PrepareDraft";

type Explanation = { heading: string; body?: string };

const guidanceByGroup: Record<
  TripAttractionGroup,
  { description: string; starred: Explanation; notStarred: Explanation }
> = {
  PRIMARY: {
    description: "These take priority over Secondary Spots.",
    starred: {
      heading: "Must visit.",
      body: "Plan your day around this stop."
    },
    notStarred: {
      heading: "Aim to visit.",
      body: "It’s OK to skip it if it’s closed or a starred Top attraction takes priority."
    }
  },
  SECONDARY: {
    description: "Consider these when you’re nearby.",
    starred: {
      heading: "Worth a short detour.",
      body: "Try to fit it in while you’re in the area."
    },
    notStarred: {
      heading: "Only if passing by.",
      body: "Stop here if no nearby starred Secondary spot fits your schedule."
    }
  },
  EXCLUDED: {
    description: "Leave these out of your itinerary for now.",
    starred: {
      heading: "First backup.",
      body: "Move it to Secondary Spots if you need another stop."
    },
    notStarred: { heading: "Save it for another trip." }
  }
};

export function BoardColumnHeader({
  title,
  location
}: {
  title: string;
  location: string;
}): ReactElement {
  if (!Object.hasOwn(COLUMN_TO_GROUP, title)) return <h2>{title}</h2>;

  const guidance = guidanceByGroup[COLUMN_TO_GROUP[title]];
  const label = `About ${title} in ${location}`;
  const rows = [
    { label: "Starred", glyph: "★", ...guidance.starred },
    { label: "Not starred", glyph: "☆", ...guidance.notStarred }
  ];

  return (
    <div className="board-column-header">
      <div className="board-column-title">
        <h2>{title}</h2>
        <Popover size="small" positioning="below" withArrow>
          <PopoverTrigger disableButtonEnhancement>
            <Button
              appearance="subtle"
              size="small"
              icon={<Info16Regular />}
              aria-label={label}
              aria-haspopup="dialog"
            />
          </PopoverTrigger>
          <PopoverSurface
            role="dialog"
            aria-label={label}
            tabIndex={-1}
            className="board-column-help"
          >
            <ul className="board-column-help-rows">
              {rows.map(({ label: state, glyph, heading, body }) => (
                <li key={state}>
                  <Text as="span" role="img" aria-label={state}>
                    {glyph}
                  </Text>
                  <Text>
                    <Text as="strong" weight="semibold">
                      {heading}
                    </Text>
                    {body && ` ${body}`}
                  </Text>
                </li>
              ))}
            </ul>
          </PopoverSurface>
        </Popover>
      </div>
      <Text
        as="p"
        size={200}
        align="center"
        block
        className="board-column-description"
      >
        {guidance.description}
      </Text>
    </div>
  );
}

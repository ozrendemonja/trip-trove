import { makeStyles, shorthands, tokens } from "@fluentui/react-components";

export const DAY_COLUMN_MIN_WIDTH = 270;
export const DAY_COLUMN_GAP = 12;

export const useClasses = makeStyles({
  pager: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXXS
  },
  dateList: {
    maxHeight: "min(360px, 60vh)",
    overflowY: "auto"
  },
  itinerary: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
    rowGap: tokens.spacingVerticalM
  },
  itineraryColumns: {
    display: "grid",
    flexGrow: 1,
    gridTemplateColumns: "minmax(0, 232px) minmax(0, 1fr)",
    gap: `${DAY_COLUMN_GAP}px`,
    "& [draggable=true]": { cursor: "grab" },
    "& [data-itinerary-dragging]": { opacity: 0.35 },
    "@media (max-width: 600px)": {
      gridTemplateColumns: "minmax(0, 1fr)",
      gridTemplateRows: "auto 1fr"
    }
  },
  unscheduledAttractions: {
    minWidth: 0,
    minHeight: 0,
    maxHeight: "100dvh",
    contain: "size",
    overflowWrap: "anywhere",
    "@media (max-width: 600px)": {
      contain: "none",
      maxHeight: "42dvh"
    }
  },
  unscheduledTitle: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalSNudge,
    margin: 0
  },
  unscheduledHint: {
    color: tokens.colorNeutralForeground3
  },
  unscheduledPrepare: {
    minWidth: 0,
    maxWidth: "100%",
    whiteSpace: "normal"
  },
  unscheduledBrowse: {
    display: "grid",
    rowGap: tokens.spacingVerticalXS
  },
  unscheduledTools: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalXS
  },
  unscheduledNavigation: {
    minHeight: "24px",
    fontVariantNumeric: "tabular-nums"
  },
  unscheduledKind: {
    maxWidth: "100%",
    minWidth: 0,
    textAlign: "start",
    whiteSpace: "normal"
  },
  unscheduledCityList: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    alignContent: "start",
    rowGap: tokens.spacingVerticalS
  },
  unscheduledScroll: {
    overflowY: "auto",
    overflowAnchor: "none",
    minHeight: 0
  },
  unscheduledCityHeading: {
    position: "sticky",
    top: 0,
    zIndex: 1,
    backgroundColor: tokens.colorNeutralBackground1
  },
  unscheduledVirtualList: {
    rowGap: 0,
    "& > .fui-AccordionItem > .fui-AccordionHeader": {
      paddingBlockEnd: tokens.spacingVerticalXS
    }
  },
  unscheduledVirtualCards: {
    position: "relative",
    "& > li": {
      position: "absolute",
      insetInline: 0,
      boxSizing: "border-box",
      paddingBlockEnd: tokens.spacingVerticalXS
    }
  },
  unscheduledToggle: {
    paddingInline: tokens.spacingHorizontalXXS,
    columnGap: tokens.spacingHorizontalXS
  },
  unscheduledPlaceName: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap"
  },
  unscheduledPlaceCount: {
    flexShrink: 0,
    whiteSpace: "nowrap"
  },
  unscheduledMustSee: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXXS,
    marginInlineStart: "auto",
    whiteSpace: "nowrap",
    color: tokens.colorStatusWarningForeground1,
    "& svg": { flexShrink: 0 }
  },
  unscheduledPanel: {
    margin: 0
  },
  unscheduledCards: {
    display: "grid",
    margin: 0,
    padding: 0,
    listStyleType: "none",
    gap: tokens.spacingVerticalXS,
    "& [data-pool-insert=before]": {
      boxShadow: `0 -3px ${tokens.colorBrandBackground}`
    },
    "& [data-pool-insert=after]": {
      boxShadow: `0 3px ${tokens.colorBrandBackground}`
    }
  },
  unscheduledCard: {
    minWidth: 0,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalXS} ${tokens.spacingVerticalSNudge} ${tokens.spacingHorizontalS}`,
    rowGap: tokens.spacingVerticalXXS,
    boxShadow: "none",
    "&[data-last-looked-up]": {
      boxShadow: `inset 3px 0 ${tokens.colorBrandStroke1}`
    },
    "&[data-current-match]": {
      backgroundColor: tokens.colorBrandBackground2,
      boxShadow: `inset 3px 0 ${tokens.colorBrandStroke1}, inset 0 0 0 1px ${tokens.colorBrandStroke1}`
    },
    ":focus-visible": {
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: "-2px"
    },
    "@media (hover: hover) and (pointer: fine)": {
      "&:not(:hover):not(:focus-within) [aria-haspopup=menu]:not([aria-expanded=true])":
        {
          opacity: 0
        }
    }
  },
  unscheduledNameRow: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0, max-content) auto",
    justifyContent: "start",
    alignItems: "start",
    columnGap: tokens.spacingHorizontalXS,
    "& > svg": { marginTop: tokens.spacingVerticalXS }
  },
  unscheduledName: {
    marginTop: tokens.spacingVerticalXXS,
    overflowWrap: "anywhere",
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase300
  },
  unscheduledSecondaryName: {
    fontWeight: tokens.fontWeightRegular
  },
  attractionName: {
    minWidth: 0,
    padding: 0,
    color: tokens.colorNeutralForeground1,
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: "anywhere",
    textAlign: "start",
    justifyContent: "start"
  },
  iconLabel: {
    display: "flex",
    alignItems: "baseline",
    columnGap: tokens.spacingHorizontalXS,
    "& svg": { flexShrink: 0, alignSelf: "center" }
  },
  dragPreview: {
    position: "fixed",
    zIndex: 1000,
    boxSizing: "content-box",
    pointerEvents: "none",
    padding: "12px",
    margin: "-12px",
    "& > *": {
      transform: "rotate(-2deg)",
      borderRadius: tokens.borderRadiusMedium,
      backgroundColor: tokens.colorNeutralBackground1,
      boxShadow: tokens.shadow8
    }
  },
  unscheduledFacts: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto auto",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXXS,
    color: tokens.colorNeutralForeground3,
    "& > .fui-Button": {
      minWidth: 0,
      paddingInline: tokens.spacingHorizontalXS
    }
  },
  unscheduledMatchCategory: {
    color: tokens.colorBrandForeground1
  },
  factsSections: {
    display: "grid",
    rowGap: tokens.spacingVerticalM,
    overflowWrap: "anywhere"
  },
  factsAction: { textAlign: "end" },
  factsList: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) minmax(0, 2fr)",
    gap: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalM}`,
    margin: `${tokens.spacingVerticalXS} 0 0`,
    "& dd": { margin: 0, whiteSpace: "pre-wrap" }
  },
  star: { color: tokens.colorStatusWarningForeground1 },
  ring: { color: tokens.colorNeutralForeground1 },
  faint: { color: tokens.colorNeutralStroke1Pressed },
  visuallyHidden: {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap"
  },
  dayRow: {
    display: "grid",
    flexGrow: 1,
    minWidth: 0,
    minHeight: "180px",
    gap: `${DAY_COLUMN_GAP}px`
  },
  day: {
    minWidth: 0,
    overflowWrap: "anywhere"
  },
  hiddenDragSource: {
    position: "absolute",
    opacity: 0,
    pointerEvents: "none",
    width: 0,
    height: 0,
    overflow: "hidden"
  },
  activeDropTarget: { outline: `2px solid ${tokens.colorBrandBackground}` },
  activeDropDate: { backgroundColor: tokens.colorBrandBackground },
  dayHeader: {
    position: "relative",
    "@media (min-width: 601px) and (hover: hover) and (pointer: fine)": {
      "&:not(:hover):not(:focus-within) > button:not([aria-expanded=true])": {
        opacity: 0
      }
    }
  },
  dayMenuTrigger: {
    position: "absolute",
    insetInlineEnd: 0,
    insetBlockStart: 0
  },
  dayHeading: {
    margin: 0,
    textAlign: "center"
  },
  dayLabel: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    rowGap: tokens.spacingVerticalXXS
  },
  noteControl: {
    display: "grid",
    justifyItems: "start",
    gap: tokens.spacingVerticalXXS,
    minWidth: 0
  },
  note: {
    width: "100%",
    boxSizing: "border-box",
    paddingBlockStart: tokens.spacingVerticalS
  },
  // Tucked into the note's top-right corner without making the first line taller.
  noteEdit: {
    flexShrink: 0,
    marginInlineStart: "auto",
    marginBlock: "-4px",
    marginInlineEnd: "-6px"
  },
  notePreview: {
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 3,
    overflow: "hidden"
  },
  noteForm: {
    display: "grid",
    rowGap: tokens.spacingVerticalS,
    "& textarea": { whiteSpace: "pre-wrap" }
  },
  transferModeField: {
    display: "grid",
    rowGap: tokens.spacingVerticalXXS,
    minWidth: 0,
    border: 0,
    padding: 0,
    margin: 0,
    "& legend": { padding: 0, marginBottom: tokens.spacingVerticalXXS }
  },
  transferModeChoices: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalXS
  },
  transferStepHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between"
  },
  dateNumber: {
    position: "relative",
    overflow: "visible",
    display: "grid",
    placeItems: "center",
    width: "34px",
    height: "34px",
    minWidth: 0,
    padding: 0,
    border: 0,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground3
  },
  timeline: {
    "--clock-width": "max(48px, 5.5ch)",
    ":has([data-clock-seconds])": { "--clock-width": "8.5ch" },
    "--rail-width": "max(28px, calc(14px + var(--alternative-lanes, 0px)))",
    "--rail-start": `calc(var(--clock-width) + ${tokens.spacingHorizontalS})`,
    "--body-start": `calc(var(--rail-start) + var(--rail-width) + ${tokens.spacingHorizontalS})`,
    position: "relative",
    display: "grid",
    margin: 0,
    padding: 0,
    rowGap: tokens.spacingVerticalXXS,
    "::before": {
      content: '""',
      position: "absolute",
      pointerEvents: "none",
      top: "10px",
      bottom: "12px",
      insetInlineStart: "calc(var(--rail-start) + 7px)",
      width: "2px",
      backgroundColor: tokens.colorNeutralStroke2
    }
  },
  pathList: {
    display: "contents",
    listStyleType: "none"
  },
  alternativePath: {
    "& > :first-child": { minHeight: "20px" },
    "& > :last-child": { paddingBlockEnd: "18px" }
  },
  alternativeRails: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    pointerEvents: "none",
    fill: "none",
    stroke: tokens.colorNeutralStroke2,
    strokeWidth: 2
  },
  transferLine: {
    justifySelf: "start",
    minWidth: 0,
    padding: 0,
    border: 0,
    columnGap: "20px",
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground2,
    "& .fui-Button__icon": {
      width: "16px",
      margin: 0,
      backgroundColor: tokens.colorNeutralBackground1,
      "& svg": { width: "16px", height: "16px" }
    },
    whiteSpace: "normal",
    textAlign: "start",
    overflowWrap: "anywhere"
  },
  entry: {
    position: "relative",
    ":focus-visible": {
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: "2px"
    }
  },
  clocks: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    alignItems: "end",
    textAlign: "end",
    color: tokens.colorNeutralForeground3,
    fontVariantNumeric: "tabular-nums"
  },
  savedClocks: {
    "& > .fui-Input:not(:focus-within)": {
      color: tokens.colorStatusSuccessForeground1,
      backgroundColor: tokens.colorStatusSuccessBackground1,
      borderRadius: tokens.borderRadiusSmall
    }
  },
  clockInput: {
    minWidth: 0,
    width: "100%",
    minHeight: 0,
    padding: 0,
    border: 0,
    borderRadius: 0,
    backgroundColor: "transparent",
    color: "inherit",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    "& input": {
      width: "100%",
      minWidth: 0,
      padding: 0,
      color: "inherit",
      textAlign: "end",
      cursor: "text"
    },
    ":hover": {
      textDecorationLine: "underline",
      textDecorationStyle: "dotted"
    },
    ":focus-within": {
      position: "relative",
      zIndex: 1,
      backgroundColor: tokens.colorNeutralBackground1
    }
  },
  attractionClock: {
    color: tokens.colorNeutralForeground1,
    fontWeight: tokens.fontWeightSemibold
  },
  endClock: {
    fontSize: tokens.fontSizeBase200
  },
  datedClock: {
    alignSelf: "start",
    width: "22ch",
    "& input": { textAlign: "start" }
  },
  startLock: {
    minWidth: 0,
    minHeight: 0,
    marginTop: "3px",
    padding: "1px 0",
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase100,
    "& .fui-Button__icon": {
      width: "12px",
      height: "12px",
      fontSize: "12px",
      marginRight: "2px",
      color: "inherit"
    },
    "&:not([aria-disabled=true])": {
      color: tokens.colorNeutralForeground3,
      "&:hover, &:hover:active": {
        color: tokens.colorNeutralForeground2,
        backgroundColor: tokens.colorSubtleBackgroundHover
      }
    },
    "&[aria-pressed=true]:not([aria-disabled=true])": {
      color: tokens.colorNeutralForeground2
    }
  },
  attractionStartLock: {
    fontWeight: tokens.fontWeightSemibold
  },
  entryCard: {
    display: "grid",
    gridTemplateColumns:
      "var(--clock-width) var(--rail-width) minmax(0, 1fr) auto",
    columnGap: tokens.spacingHorizontalS,
    alignItems: "start",
    borderRadius: tokens.borderRadiusMedium,
    // Row controls wait for hover or focus; a fixed start's lock and an open
    // menu's trigger stay visible.
    "@media (hover: hover) and (pointer: fine)": {
      "&:not(:hover):not(:focus-within) .fui-ToggleButton[aria-pressed=false], &:not(:hover):not(:focus-within) [aria-haspopup=menu]:not([aria-expanded=true])":
        {
          opacity: 0
        }
    }
  },
  timelineMarker: {
    display: "grid",
    placeItems: "center",
    width: "16px",
    height: "20px",
    marginInlineStart: "var(--alternative-offset, 0px)",
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground2,
    "& svg": { width: "16px", height: "16px" }
  },
  savedMarker: {
    color: tokens.colorStatusSuccessForeground1,
    borderRadius: tokens.borderRadiusCircular,
    boxShadow: `0 0 0 3px ${tokens.colorStatusSuccessBackground1}`
  },
  entryBody: {
    minWidth: 0,
    "& .fui-Button": {
      minHeight: 0,
      border: 0,
      fontSize: tokens.fontSizeBase300,
      lineHeight: tokens.lineHeightBase300,
      ":hover": {
        textDecorationLine: "underline",
        textDecorationStyle: "dotted"
      }
    }
  },
  typedBody: {
    "& .fui-Button": {
      color: tokens.colorNeutralForeground2,
      fontSize: tokens.fontSizeBase200,
      fontWeight: tokens.fontWeightRegular,
      lineHeight: tokens.lineHeightBase200
    }
  },
  entryKind: {
    color: tokens.colorNeutralForeground3
  },
  timelineMeta: {
    color: tokens.colorNeutralForeground3,
    overflowWrap: "anywhere"
  },
  timelineNote: {
    display: "inline-flex",
    alignItems: "flex-start",
    gap: tokens.spacingHorizontalXS,
    marginTop: tokens.spacingVerticalXS,
    maxWidth: "100%",
    boxSizing: "border-box",
    paddingBlockStart: tokens.spacingVerticalSNudge,
    "& svg": { flexShrink: 0, marginTop: "1px" }
  },
  compactNote: {
    padding: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalSNudge}`,
    backgroundColor: "#fffbe0",
    border: "1px solid #eadc8e",
    borderRadius: tokens.borderRadiusMedium
  },
  entryGrouping: {
    marginInlineStart: "var(--body-start)",
    minWidth: 0
  },
  groupedAttractions: {
    position: "relative",
    marginBlock: tokens.spacingVerticalXS,
    "::before": {
      content: '""',
      position: "absolute",
      insetBlock: 0,
      insetInlineStart: "7px",
      width: "2px",
      backgroundColor: tokens.colorNeutralStroke2
    }
  },
  groupedCaption: {
    paddingInlineStart: tokens.spacingHorizontalXL,
    color: tokens.colorNeutralForeground3
  },
  groupedMembers: {
    display: "grid",
    gap: tokens.spacingVerticalXS,
    listStyleType: "none",
    padding: 0,
    margin: 0
  },
  groupedMember: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: "16px minmax(0, 1fr) auto",
    columnGap: tokens.spacingHorizontalXS,
    alignItems: "start",
    "@media (hover: hover) and (pointer: fine)": {
      "&:not(:hover):not(:focus-within) > [aria-haspopup=menu]:not([aria-expanded=true])":
        {
          opacity: 0
        }
    }
  },
  groupedMarker: {
    display: "grid",
    placeItems: "center",
    height: tokens.lineHeightBase300,
    "& svg": {
      width: "12px",
      height: "12px",
      borderRadius: tokens.borderRadiusCircular,
      backgroundColor: tokens.colorNeutralBackground1
    }
  },
  groupedMemberLabel: {
    display: "flex",
    columnGap: tokens.spacingHorizontalXS,
    "& > div": { minWidth: 0 },
    "& > svg": {
      flexShrink: 0,
      width: "14px",
      height: "14px",
      marginTop: tokens.spacingVerticalXXS
    },
    "& .fui-Button": {
      minHeight: 0,
      border: 0
    }
  },
  groupingPicker: {
    display: "grid",
    gap: tokens.spacingVerticalXS,
    marginBlock: tokens.spacingVerticalXS
  },
  groupingCandidates: {
    listStyleType: "none",
    padding: 0,
    margin: 0,
    maxHeight: "12rem",
    overflowY: "auto"
  },
  positionFields: {
    display: "grid",
    rowGap: tokens.spacingVerticalM
  },
  timingControls: {
    display: "grid",
    justifyItems: "start",
    gap: tokens.spacingVerticalS
  },
  entryMessage: {
    gridColumn: "1 / -1",
    marginTop: tokens.spacingVerticalXS
  },
  entryError: {
    color: tokens.colorStatusDangerForeground1
  },
  timelineConnector: {
    position: "relative",
    paddingInlineStart:
      "calc(var(--rail-start) + var(--alternative-offset, 0px))"
  },
  gapItemActions: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalL,
    fontStyle: "italic",
    color: tokens.colorNeutralForeground3,
    "@media (hover: hover) and (pointer: fine)": {
      "& .fui-Button": { opacity: 0 },
      "&:hover .fui-Button, & .fui-Button:focus-visible, & .fui-Button[aria-expanded=true]":
        {
          opacity: 1
        }
    },
    "& .fui-Button": {
      minWidth: "24px",
      width: "24px",
      minHeight: "24px",
      marginInlineStart: "-4px",
      padding: 0,
      border: 0
    },
    "& .fui-Button__icon": {
      width: "16px",
      height: "16px",
      borderRadius: tokens.borderRadiusSmall,
      border: `1px solid ${tokens.colorNeutralStroke2}`,
      backgroundColor: tokens.colorNeutralBackground1
    }
  },
  dropSlot: {
    minHeight: "6px"
  },
  activeDropSlot: {
    "::after": {
      content: '""',
      position: "absolute",
      pointerEvents: "none",
      insetInline: 0,
      bottom: 0,
      height: "3px",
      borderRadius: tokens.borderRadiusSmall,
      backgroundColor: tokens.colorBrandBackground
    },
    ":last-child::after": { top: 0, bottom: "auto" }
  },
  emptyDropSlot: {
    display: "grid",
    placeItems: "center",
    minHeight: "72px",
    border: `1px dashed ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground3
  },
  activeEmptyDropSlot: {
    ...shorthands.borderColor(tokens.colorBrandBackground),
    backgroundColor: tokens.colorBrandBackground2
  },
  entryDraft: {
    display: "grid",
    minWidth: 0,
    rowGap: tokens.spacingVerticalS,
    backgroundColor: tokens.colorNeutralBackground2,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingHorizontalS,
    "& input": { minWidth: 0 }
  },
  draftActions: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalXS
  }
});

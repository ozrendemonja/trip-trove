import { makeStyles, shorthands, tokens } from "@fluentui/react-components";

export const useReviewStyles = makeStyles({
  reviewSection: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS
  },
  stars: {
    display: "grid",
    gridTemplateColumns: "max-content minmax(0, 1fr)",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS
  },
  meanings: {
    display: "grid",
    fontSize: "0.7rem",
    lineHeight: "1.3",
    color: tokens.colorNeutralForeground2
  },
  meaning: {
    gridArea: "1 / 1",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center"
  },
  meaningName: {
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1
  },
  meaningSizer: { visibility: "hidden" },
  noteText: {
    paddingInlineEnd: tokens.spacingHorizontalL,
    overflowWrap: "anywhere"
  },
  noteInput: {
    display: "block",
    boxSizing: "border-box"
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    "& .note-add-inline-btn": { marginTop: 0, whiteSpace: "nowrap" }
  },
  revisit: {
    minWidth: 0,
    minHeight: 0,
    padding: "3px 8px",
    fontSize: "0.6rem",
    fontWeight: tokens.fontWeightRegular,
    lineHeight: "1.2",
    whiteSpace: "nowrap"
  },
  revisitOn: { fontWeight: tokens.fontWeightSemibold },
  revisitOff: { ...shorthands.borderStyle("dashed") },
  revisitIcon: {
    width: "12px",
    height: "12px",
    fontSize: "12px",
    marginRight: tokens.spacingHorizontalXXS,
    "& svg": { width: "12px", height: "12px" }
  },
  clearRating: {
    marginInlineStart: "auto",
    minWidth: 0,
    minHeight: 0,
    padding: "3px 4px",
    fontSize: "0.6rem",
    fontWeight: tokens.fontWeightRegular,
    lineHeight: "1.2",
    color: tokens.colorNeutralForeground2,
    whiteSpace: "nowrap"
  },
  error: { color: tokens.colorStatusDangerForeground1 }
});

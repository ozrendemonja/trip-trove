import { makeStyles, tokens } from "@fluentui/react-components";

export const useClasses = makeStyles({
  figures: {
    display: "grid",
    gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
    marginBottom: tokens.spacingVerticalXXS
  },
  figure: {
    minWidth: 0,
    flexDirection: "column",
    rowGap: tokens.spacingVerticalXXS,
    padding: tokens.spacingHorizontalXXS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    "& .fui-Button__icon": { margin: 0 }
  },
  split: {
    display: "flex",
    height: "4px",
    marginTop: tokens.spacingVerticalXXS,
    borderRadius: tokens.borderRadiusCircular,
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground3
  },
  detail: {
    maxWidth: "min(280px, calc(100vw - 32px))",
    overflowWrap: "anywhere"
  },
  list: {
    margin: 0,
    marginTop: tokens.spacingVerticalS,
    padding: 0,
    listStyleType: "none",
    display: "grid",
    rowGap: tokens.spacingVerticalXS,
    "& dd": { margin: 0 }
  },
  detailRow: {
    display: "flex",
    justifyContent: "space-between",
    columnGap: tokens.spacingHorizontalL
  },
  mealHost: {
    display: "block",
    color: tokens.colorNeutralForeground2
  }
});

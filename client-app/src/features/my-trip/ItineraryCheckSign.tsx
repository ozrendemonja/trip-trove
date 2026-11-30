import {
  Button,
  Caption1,
  Spinner,
  Text,
  Tooltip,
  makeStyles,
  mergeClasses,
  tokens,
  useModalAttributes
} from "@fluentui/react-components";
import {
  Alert16Regular,
  CheckmarkCircle16Filled,
  CheckmarkCircle16Regular,
  CircleHint16Regular,
  CloudOff16Regular,
  type FluentIcon
} from "@fluentui/react-icons";
import type { ReactElement } from "react";
import type { CheckSign, CheckSignTone } from "./itineraryCheckState";

const icons: Record<Exclude<CheckSignTone, "loading">, FluentIcon> = {
  changes: Alert16Regular,
  clear: CheckmarkCircle16Filled,
  accepted: CheckmarkCircle16Regular,
  open: CircleHint16Regular,
  unknown: CloudOff16Regular
};

const useStyles = makeStyles({
  status: { display: "inline-flex", flexShrink: 0 },
  sign: {
    minWidth: "24px",
    minHeight: "24px",
    paddingInline: tokens.spacingHorizontalXXS,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase300
  },
  changes: {
    color: tokens.colorPaletteRedForeground1,
    ":hover": { color: tokens.colorPaletteRedForeground1 },
    ":hover:active": { color: tokens.colorPaletteRedForeground1 }
  },
  visible: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXXS
  },
  icon: { flexShrink: 0 },
  clear: { color: tokens.colorPaletteGreenForeground1 },
  neutral: { color: tokens.colorNeutralForeground3 },
  tip: {
    display: "grid",
    rowGap: tokens.spacingVerticalXXS,
    textAlign: "start"
  },
  hidden: {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap"
  }
});

interface Props {
  sign: CheckSign;
  onOpen: () => void;
}

// A bell with the number of changes to check, a check mark or a dashed
// circle. The status region announces state changes; the tooltip repeats
// the button's accessible name for sighted users, so it stays out of the
// accessibility tree.
export function ItineraryCheckSign({ sign, onOpen }: Props): ReactElement {
  const classes = useStyles();
  const { triggerAttributes } = useModalAttributes();
  const Icon = sign.tone === "loading" ? undefined : icons[sign.tone];
  return (
    <span role="status" className={classes.status}>
      <Tooltip
        relationship="inaccessible"
        positioning="below"
        withArrow
        content={
          <span className={classes.tip}>
            <Text size={200} weight="semibold">
              {sign.title}
            </Text>
            {sign.details.map((line) => (
              <Caption1 key={line}>{line}</Caption1>
            ))}
          </span>
        }
      >
        <Button
          {...triggerAttributes}
          size="small"
          appearance="transparent"
          aria-haspopup="dialog"
          disabledFocusable={sign.tone === "loading"}
          className={mergeClasses(
            classes.sign,
            sign.tone === "changes" && classes.changes
          )}
          onClick={onOpen}
        >
          <span aria-hidden="true" className={classes.visible}>
            {Icon ? (
              <Icon
                className={mergeClasses(
                  classes.icon,
                  sign.tone === "clear"
                    ? classes.clear
                    : sign.tone !== "changes" && classes.neutral
                )}
              />
            ) : (
              <Spinner size="extra-tiny" />
            )}
            {sign.changes > 0 && sign.changes}
          </span>
          <span className={classes.hidden}>
            {[sign.title, ...sign.details].join(". ")}
          </span>
        </Button>
      </Tooltip>
    </span>
  );
}

import type { ComponentPropsWithoutRef, ReactElement } from "react";

export type BoardEditControlMode = "active" | "reserved" | "hidden";

type Props = ComponentPropsWithoutRef<"button"> & {
  mode: BoardEditControlMode;
};

export function BoardEditButton({
  mode,
  className,
  children,
  ...props
}: Props): ReactElement | null {
  if (mode === "hidden") return null;
  const classes = `board-edit-control ${className ?? ""}`;
  if (mode === "reserved") {
    return (
      <span
        className={`${classes} board-edit-control-space`}
        aria-hidden="true"
      >
        {children}
      </span>
    );
  }
  return (
    <button type="button" className={classes} {...props}>
      {children}
    </button>
  );
}

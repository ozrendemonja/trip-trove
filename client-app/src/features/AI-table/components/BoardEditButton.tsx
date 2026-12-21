import {
  createContext,
  useContext,
  type ComponentPropsWithoutRef,
  type PropsWithChildren,
  type ReactElement
} from "react";

export type BoardEditControlMode = "active" | "reserved" | "hidden";

export const StarSavePending = createContext(false);

// Native fieldsets lock edits without animating Fluent's disabled styles.
export function BoardEditField({ children }: PropsWithChildren): ReactElement {
  const pending = useContext(StarSavePending);
  return (
    <fieldset
      className="board-edit-field"
      role="presentation"
      disabled={pending}
    >
      {children}
    </fieldset>
  );
}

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
    <BoardEditField>
      <button type="button" className={classes} {...props}>
        {children}
      </button>
    </BoardEditField>
  );
}

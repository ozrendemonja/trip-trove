import {
  Link,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Text
} from "@fluentui/react-components";
import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement
} from "react";
import type { WorkingHoursDto } from "../../../clients/manager";
import {
  boardWorkingHours,
  workingHoursRuleFacts
} from "../utils/WorkingHours";

export function BoardWorkingHours({
  hours,
  attractionName
}: {
  hours: WorkingHoursDto;
  attractionName: string;
}): ReactElement {
  const { full, summary } = boardWorkingHours(hours);
  const probe = useRef<HTMLSpanElement>(null);
  const [fits, setFits] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const element = probe.current;
    if (!element) return;
    const update = (): void =>
      setFits(element.scrollWidth <= element.clientWidth);
    const observer = new ResizeObserver(update);
    observer.observe(element);
    update();
    return () => observer.disconnect();
  }, [full]);

  const text = fits ? full : summary;
  const label = `Working hours for ${attractionName}`;
  return (
    <span className="board-hours-reading">
      <span
        aria-hidden
        className="board-hours-probe"
        data-hours={full}
        ref={probe}
      />
      <Popover
        size="small"
        positioning="below"
        withArrow
        open={open}
        onOpenChange={(_, data) => setOpen(data.open)}
      >
        <PopoverTrigger disableButtonEnhancement>
          <Link
            as="button"
            type="button"
            appearance="subtle"
            aria-label={`${text}; ${label}`}
            aria-haspopup="dialog"
          >
            {text}
          </Link>
        </PopoverTrigger>
        <PopoverSurface
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          className="board-hours-rules"
        >
          <dl>
            {open &&
              workingHoursRuleFacts(hours).map(([name, value]) => (
                <Fragment key={name}>
                  <dt>
                    <Text weight="semibold">{name}</Text>
                  </dt>
                  <dd>{value}</dd>
                </Fragment>
              ))}
          </dl>
        </PopoverSurface>
      </Popover>
    </span>
  );
}

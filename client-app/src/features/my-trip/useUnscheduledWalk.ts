import type { AccordionToggleEventHandler } from "@fluentui/react-components";
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject
} from "react";
import { readableFactValue } from "./AttractionFactsDialog";
import {
  unscheduledCategoryMatches,
  type CategoryMatch,
  type UnscheduledCategory,
  type UnscheduledPlace
} from "./unscheduledCategoryMatches";
import { useUnscheduledRows } from "./useUnscheduledRows";

export interface UnscheduledWalkSections {
  cityToggleId: (place: string) => string;
  collapsed: readonly string[];
  openPlace: (place: string) => void;
  restoreCollapsed: (places: readonly string[]) => void;
  onToggle: AccordionToggleEventHandler<string>;
}

type WalkOrigin = {
  top: number;
  collapsed: readonly string[];
  anchor?: { id: number; inset: number };
};
type WalkSearch = {
  origin: WalkOrigin;
  category?: UnscheduledCategory;
  selectedId?: number;
};
type WalkScroll =
  { top: number } | { restore: WalkOrigin } | { place: string; id?: number };

function firstVisibleCard(panel: HTMLDivElement): HTMLElement | undefined {
  const { top, bottom } = panel.getBoundingClientRect();
  return Array.from(
    panel.querySelectorAll<HTMLElement>("[data-attraction-id]")
  ).find((card) => {
    const bounds = card.getBoundingClientRect();
    return bounds.bottom > top && bounds.top < bottom;
  });
}

interface UnscheduledWalk {
  list: RefObject<HTMLDivElement | null>;
  kindButton: RefObject<HTMLButtonElement | null>;
  rows: ReturnType<typeof useUnscheduledRows>;
  virtualized: boolean;
  placeId: (key: string) => string;
  openItems: string[];
  togglePlace: AccordionToggleEventHandler<string>;
  toggleAll: () => void;
  jumpToPlace: (key: string) => void;
  category?: UnscheduledCategory;
  categories: UnscheduledCategory[];
  matches: ReturnType<typeof unscheduledCategoryMatches>;
  selectedId?: number;
  cursor: number;
  canStep: boolean;
  browsing: boolean;
  chooseCategory: (category: UnscheduledCategory) => void;
  step: (direction: 1 | -1) => void;
  finish: (action: "back" | "stay") => void;
  setFocusedId: (id: number) => void;
}

export function useUnscheduledWalk(
  places: readonly UnscheduledPlace[],
  {
    cityToggleId,
    collapsed,
    openPlace,
    restoreCollapsed,
    onToggle
  }: UnscheduledWalkSections,
  pinnedIds: readonly (number | undefined)[]
): UnscheduledWalk {
  const boardCards = useMemo(
    () => places.flatMap(({ cards }) => cards),
    [places]
  );
  const categories = useMemo(
    () =>
      Array.from(new Set(boardCards.map(({ category }) => category))).sort(
        (left, right) =>
          readableFactValue(left).localeCompare(readableFactValue(right))
      ),
    [boardCards]
  );
  const list = useRef<HTMLDivElement>(null);
  const kindButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState<WalkSearch>();
  const [scroll, setScroll] = useState<WalkScroll>();
  const appliedScroll = useRef<WalkScroll | undefined>(undefined);
  const category = search?.category;
  const matches = useMemo(
    () => unscheduledCategoryMatches(places, category),
    [places, category]
  );
  const openItems = useMemo(
    () =>
      places.map(({ key }) => key).filter((key) => !collapsed.includes(key)),
    [places, collapsed]
  );
  const [focusedId, setFocusedId] = useState<number>();
  const virtualized = boardCards.length > 100;
  const rows = useUnscheduledRows(list, places, openItems, virtualized, [
    focusedId,
    ...pinnedIds,
    scroll && "restore" in scroll ? scroll.restore.anchor?.id : undefined
  ]);
  const cursor = matches.ordered.findIndex(
    ({ id }) => id === search?.selectedId
  );
  const selectedMatch = matches.ordered[cursor];
  const lastKnownMatch = useRef<CategoryMatch | undefined>(undefined);
  useLayoutEffect(() => {
    if (selectedMatch || search?.selectedId === undefined)
      lastKnownMatch.current = selectedMatch;
  }, [selectedMatch, search?.selectedId]);
  const placeId = useCallback(
    (key: string): string => `${cityToggleId(key)}-place`,
    [cityToggleId]
  );

  useLayoutEffect(() => {
    const panel = list.current;
    if (!scroll || !panel || appliedScroll.current === scroll) return;
    // Fluent's panels finish opening after this layout effect.
    const frame = requestAnimationFrame(() => {
      appliedScroll.current = scroll;
      if ("restore" in scroll) {
        const { top, anchor } = scroll.restore;
        const card =
          anchor && panel.querySelector(`[data-attraction-id="${anchor.id}"]`);
        panel.scrollTop =
          card && anchor
            ? panel.scrollTop +
              card.getBoundingClientRect().top -
              panel.getBoundingClientRect().top -
              anchor.inset
            : top;
        return;
      }
      if ("top" in scroll) {
        panel.scrollTop = scroll.top;
        return;
      }
      const { top } = panel.getBoundingClientRect();
      if (scroll.id === undefined) {
        const place = panel.ownerDocument.getElementById(placeId(scroll.place));
        if (place) panel.scrollTop += place.getBoundingClientRect().top - top;
        return;
      }
      const card = panel.querySelector(`[data-attraction-id="${scroll.id}"]`);
      if (!card) {
        rows.center(scroll.id);
        return;
      }
      const bounds = card.getBoundingClientRect();
      const headingHeight =
        panel.ownerDocument.getElementById(cityToggleId(scroll.place))
          ?.offsetHeight ?? 0;
      if (
        bounds.top < top + headingHeight + bounds.height ||
        bounds.bottom + bounds.height > top + panel.clientHeight
      ) {
        if (virtualized) rows.center(scroll.id);
        else
          panel.scrollTop +=
            bounds.top - top - (panel.clientHeight - bounds.height) / 2;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [cityToggleId, placeId, rows, scroll, virtualized]);

  const origin = (): WalkOrigin => {
    const panel = list.current;
    const saved: WalkOrigin = { top: panel?.scrollTop ?? 0, collapsed };
    if (!panel) return saved;
    const card = firstVisibleCard(panel);
    if (card)
      saved.anchor = {
        id: Number(card.dataset.attractionId),
        inset:
          card.getBoundingClientRect().top - panel.getBoundingClientRect().top
      };
    return saved;
  };
  const jumpToMatch = (
    match: CategoryMatch,
    nextCategory: UnscheduledCategory
  ): void => {
    openPlace(match.place);
    setSearch({
      origin: search?.origin ?? origin(),
      category: nextCategory,
      selectedId: match.id
    });
    setScroll({ id: match.id, place: match.place });
  };
  const jumpToPlace = (key: string): void => {
    if (category) {
      const match = matches.ordered.find(({ place }) => place === key);
      if (match) jumpToMatch(match, category);
      return;
    }
    openPlace(key);
    setSearch({ origin: search?.origin ?? origin() });
    setScroll({ place: key });
  };
  const togglePlace: AccordionToggleEventHandler<string> = (event, data) => {
    const { value, openItems: nextOpen } = data;
    if (nextOpen.includes(value)) {
      const firstMatch =
        category && matches.ordered.find(({ place }) => place === value);
      if (category && firstMatch) {
        jumpToMatch(firstMatch, category);
        return;
      }
    } else {
      const panel = list.current;
      const place = panel?.ownerDocument.getElementById(placeId(value));
      if (
        panel &&
        place &&
        place.getBoundingClientRect().top < panel.getBoundingClientRect().top
      ) {
        setScroll({ place: value });
      }
    }
    onToggle(event, data);
  };
  const toggleAll = (): void => {
    if (openItems.length) {
      restoreCollapsed(places.map(({ key }) => key));
      setScroll({ top: 0 });
    } else {
      restoreCollapsed([]);
      const match =
        selectedMatch ??
        (search?.selectedId === undefined ? matches.ordered[0] : undefined);
      if (category && match && search) {
        setSearch({ ...search, selectedId: match.id });
        setScroll({ id: match.id, place: match.place });
      }
    }
  };
  const finish = (action: "back" | "stay"): void => {
    if (!search) return;
    if (action === "back") {
      restoreCollapsed(search.origin.collapsed);
      setScroll({ restore: search.origin });
    } else {
      setScroll({ restore: origin() });
    }
    setSearch(undefined);
    kindButton.current?.focus({ preventScroll: true });
  };
  const chooseCategory = (nextCategory: UnscheduledCategory): void => {
    if (category === nextCategory) {
      finish("back");
      return;
    }
    const panel = list.current;
    const first = panel && firstVisibleCard(panel);
    const position = boardCards.findIndex(
      ({ attractionId }) => attractionId === Number(first?.dataset.attractionId)
    );
    const next = unscheduledCategoryMatches(places, nextCategory).ordered;
    const match =
      next.find(
        (item) => item.position >= position && openItems.includes(item.place)
      ) ?? next[0];
    if (match && openItems.length) {
      jumpToMatch(match, nextCategory);
    } else {
      setSearch({ origin: search?.origin ?? origin(), category: nextCategory });
      setScroll(undefined);
    }
  };
  const step = (direction: 1 | -1): void => {
    const { ordered } = matches;
    if (!category || !ordered.length) return;
    if (cursor >= 0) {
      jumpToMatch(
        ordered[(cursor + direction + ordered.length) % ordered.length],
        category
      );
      return;
    }

    const wrap = direction === 1 ? ordered[0] : ordered[ordered.length - 1];
    const previous = lastKnownMatch.current;
    if (!previous || previous.id !== search?.selectedId) {
      jumpToMatch(wrap, category);
      return;
    }

    // A scheduled card leaves a gap; a re-categorized card still marks its position.
    const inBoard = boardCards.findIndex(
      ({ attractionId }) => attractionId === previous.id
    );
    const position = inBoard < 0 ? previous.position : inBoard;
    const firstAfter = inBoard < 0 ? position : position + 1;
    const nearby =
      direction === 1
        ? ordered.find((match) => match.position >= firstAfter)
        : ordered.findLast((match) => match.position < position);
    jumpToMatch(nearby ?? wrap, category);
  };
  return {
    list,
    kindButton,
    rows,
    virtualized,
    placeId,
    openItems,
    togglePlace,
    toggleAll,
    jumpToPlace,
    category,
    categories,
    matches,
    selectedId: selectedMatch?.id,
    cursor,
    canStep: matches.ordered.length > (cursor < 0 ? 0 : 1),
    browsing: !!search,
    chooseCategory,
    step,
    finish,
    setFocusedId
  };
}

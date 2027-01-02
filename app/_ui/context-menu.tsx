import {
  createContext,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Icon, type IconName } from "./icon.tsx";

const EDGE_PX = 8;
const DONE_MS = 700;

const FAILED = "That didn’t work.";

export type MenuItem = {
  label: string;
  /** The letter that chooses the item while the menu is open. */
  shortcut: string;
  icon: IconName;
  run: () => void | Promise<void>;
  /** Shown for a moment before the menu closes, when nothing else on the page shows that it worked. */
  done?: string;
  /** Says why it failed, when the reason is worth more than "That didn’t work." */
  explain?: (error: unknown) => string | null;
  /** Asked in the menu before a destructive item runs. */
  question?: string;
  startsGroup?: boolean;
};

/** One of a few that exclude each other, in a row above the items. */
export type MenuChoice = { label: string; symbol: string; shortcut: string; isChosen: boolean; run: () => void };

export type MenuContent = { label: string; header: ReactNode; choices?: MenuChoice[]; items: MenuItem[] };

type OpenMenu = MenuContent & { x: number; y: number; isFromPointer: boolean; target: HTMLElement };

type Open = (event: MouseEvent<HTMLElement>, content: MenuContent) => void;

type Menus = {
  openFor: Open;
  openAnywhere: Open;
  /** Adds an item to the menu of selected text, and returns how to take it out again. */
  offer: (item: MenuItem) => () => void;
};

const MenuContext = createContext<Menus>({ openFor: () => {}, openAnywhere: () => {}, offer: () => () => {} });

/** Returns a function for `onContextMenu` on one thing. Links and selected text inside it are left to the page's menu. */
export function useContextMenu() {
  return useContext(MenuContext).openFor;
}

/** Returns a function for `onContextMenu` on the whole page, which adds what a link or selected text needs. */
export function usePageMenu() {
  return useContext(MenuContext).openAnywhere;
}

/** Puts one more thing to do first in the menu of selected text. Null while there is nothing to offer. */
export function useSelectionItem(item: MenuItem | null) {
  const { offer } = useContext(MenuContext);
  useEffect(() => (item ? offer(item) : undefined), [item, offer]);
}

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const openCount = useRef(0);
  const hadSelection = useRef(false);
  const offered = useRef(new Set<MenuItem>());

  // On a Mac, the right click itself selects a word, so only a selection made before it counts.
  useEffect(() => {
    const remember = () => {
      hadSelection.current = getSelection()?.isCollapsed === false;
    };
    document.addEventListener("pointerdown", remember, true);
    return () => document.removeEventListener("pointerdown", remember, true);
  }, []);

  const menus = useMemo(() => {
    function show(event: MouseEvent, content: MenuContent, target: HTMLElement) {
      event.preventDefault();
      openCount.current += 1;
      setMenu({ ...content, x: event.clientX, y: event.clientY, isFromPointer: event.button === 2, target });
    }

    function openFor(event: MouseEvent<HTMLElement>, content: MenuContent) {
      const target = event.currentTarget;
      if (content.items.length === 0 || needsBrowserMenu(event) || isOnInnerControl(event.target as Element, target)) return;
      if (selectionTouches(target)) {
        if (hadSelection.current) return;
        getSelection()!.removeAllRanges();
      }
      show(event, content, target);
    }

    function openAnywhere(event: MouseEvent<HTMLElement>, content: MenuContent) {
      if (event.defaultPrevented || needsBrowserMenu(event)) return;
      const clicked = event.target as Element;
      const link = clicked.closest<HTMLAnchorElement>("a");
      const selected = hadSelection.current && selectionTouches(clicked) ? getSelection()!.toString() : "";
      const extra = selected.trim() ? [...offered.current, ...selectionItems(selected)] : link ? linkItems(link.href) : [];
      const letters = new Set(extra.map((item) => item.shortcut));
      const rest = content.items.filter((item) => !letters.has(item.shortcut));
      if (extra.length > 0 && rest[0]) rest[0] = { ...rest[0], startsGroup: true };
      show(event, { ...content, items: [...extra, ...rest] }, link ?? event.currentTarget);
    }

    function offer(item: MenuItem) {
      offered.current.add(item);
      return () => void offered.current.delete(item);
    }

    return { openFor, openAnywhere, offer };
  }, []);

  return (
    <MenuContext value={menus}>
      {children}
      {menu && <Menu key={openCount.current} {...menu} close={() => setMenu(null)} />}
    </MenuContext>
  );
}

/** Text fields need the browser's spelling and paste, and on touch screens the same event starts a text selection. */
function needsBrowserMenu(event: MouseEvent): boolean {
  const isInField = (event.target as Element).closest("input, textarea") !== null;
  return event.shiftKey || isInField || matchMedia("(pointer: coarse)").matches;
}

function isOnInnerControl(clicked: Element, target: HTMLElement): boolean {
  const control = clicked.closest("a, button");
  return control !== null && control !== target && target.contains(control) && !control.hasAttribute("data-menu-area");
}

function selectionItems(text: string): MenuItem[] {
  return [
    {
      label: "Copy selected text",
      shortcut: "c",
      icon: "copy",
      run: () => navigator.clipboard.writeText(text),
      done: "Text copied",
    },
  ];
}

function linkItems(href: string): MenuItem[] {
  return [
    { label: "Open in new tab", shortcut: "o", icon: "open", run: () => openInNewTab(href) },
    { label: "Copy link", shortcut: "l", icon: "link", run: () => copyLink(href), done: "Link copied" },
  ];
}

function selectionTouches(target: Element): boolean {
  const selection = getSelection();
  return selection !== null && !selection.isCollapsed && selection.containsNode(target, true);
}

type Phase = "choosing" | "asking" | "busy" | "done" | "failed";

function Menu({ label, header, choices = [], items, x, y, isFromPointer, target, close }: OpenMenu & { close: () => void }) {
  const element = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("choosing");
  const [chosen, setChosen] = useState<MenuItem | null>(null);
  const [problem, setProblem] = useState(FAILED);
  const isAsking = chosen?.question !== undefined;

  const closeRef = useRef(close);
  closeRef.current = close;

  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const menu = element.current!;
    menu.showPopover();
    menu.focus({ preventScroll: true });
    target.dataset.menuOpen = "";
    return () => {
      delete target.dataset.menuOpen;
      if (menu.contains(document.activeElement) || document.activeElement === document.body) {
        before?.focus({ preventScroll: true });
      }
    };
  }, [target]);

  useLayoutEffect(() => {
    const menu = element.current!;
    const { offsetWidth: width, offsetHeight: height } = menu;
    const opensLeft = x + width + EDGE_PX > innerWidth;
    const opensUp = y + height + EDGE_PX > innerHeight;
    menu.style.left = `${Math.max(EDGE_PX, opensLeft ? x - width : x)}px`;
    menu.style.top = `${Math.max(EDGE_PX, opensUp ? y - height : y)}px`;
    menu.style.transformOrigin = `${opensUp ? "bottom" : "top"} ${opensLeft ? "right" : "left"}`;
  }, [x, y, isAsking]);

  useEffect(() => {
    const dismiss = () => closeRef.current();
    function dismissOutside(event: Event) {
      if (!element.current?.contains(event.target as Node)) dismiss();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("wheel", dismissOutside, { capture: true, passive: true });
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("wheel", dismissOutside, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
    };
  }, []);

  useEffect(() => {
    if (phase !== "done") return;
    const timer = setTimeout(() => closeRef.current(), DONE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  function choose(item: MenuItem) {
    if (phase === "busy" || phase === "done") return;
    setChosen(item);
    if (item.question && phase === "choosing") setPhase("asking");
    else void run(item);
  }

  async function run(item: MenuItem) {
    try {
      const running = item.run();
      if (running) {
        setPhase("busy");
        await running;
      }
      if (item.done) setPhase("done");
      else close();
    } catch (error) {
      setProblem(item.explain?.(error) ?? FAILED);
      setPhase("failed");
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const buttons = [...element.current!.querySelectorAll<HTMLElement>("[role^=menuitem]")];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const isInRow = at >= 0 && at < choices.length;
    const next = {
      ArrowDown: isInRow ? choices.length : (at + 1) % buttons.length,
      ArrowUp: at <= 0 || isInRow ? buttons.length - 1 : at - 1,
      ArrowRight: isInRow ? (at + 1) % choices.length : undefined,
      ArrowLeft: isInRow ? (at + choices.length - 1) % choices.length : undefined,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    const shortcut = buttons.find((button) => button.dataset.shortcut === event.key.toLowerCase());
    if (next === undefined && !shortcut) return;
    event.preventDefault();
    if (!shortcut) buttons[next!]?.focus();
    // Holding the delete key down must not also confirm it.
    else if (!event.repeat) shortcut.click();
  }

  return (
    <>
      <span className="visually-hidden" role="status">
        {phase === "asking" && chosen?.question}
        {phase === "done" && chosen?.done}
        {phase === "failed" && problem}
      </span>
      <div
        ref={element}
        className="menu"
        popover="manual"
        role="menu"
        aria-label={label}
        tabIndex={-1}
        data-animated={isFromPointer || undefined}
        onKeyDown={onKeyDown}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div className="menu-header" role="presentation">
          {header}
        </div>
        {choices.length > 0 && !isAsking && (
          <div className="menu-choices" role="group">
            {choices.map(({ label, symbol, shortcut, isChosen, run }) => (
              <button
                key={shortcut}
                className="menu-choice"
                role="menuitemradio"
                tabIndex={-1}
                aria-label={label}
                aria-checked={isChosen}
                aria-keyshortcuts={shortcut}
                data-shortcut={shortcut}
                onClick={() => {
                  run();
                  close();
                }}
                onPointerMove={(event) => event.currentTarget.focus({ preventScroll: true })}
              >
                <span>{symbol}</span>
                <kbd aria-hidden="true">{shortcut}</kbd>
              </button>
            ))}
          </div>
        )}
        {isAsking ? (
          <>
            <p className="menu-question" role="presentation">
              {phase === "failed" ? problem : chosen.question}
            </p>
            <Item
              item={{ ...chosen, label: phase === "failed" ? "Try again" : chosen.label }}
              isDanger
              isBusy={phase === "busy"}
              choose={() => choose(chosen)}
            />
            <Item item={{ label: "Keep", shortcut: "k", icon: "close", run: close }} hasFocus choose={close} />
          </>
        ) : (
          items.map((item) => {
            const outcome = item.label === chosen?.label ? phase : null;
            const shown =
              outcome === "done" && item.done
                ? { ...item, label: item.done, icon: "check" as const }
                : outcome === "failed"
                  ? { ...item, label: problem === FAILED ? `${FAILED} Try again` : problem }
                  : item;
            return (
              <Item key={item.shortcut} item={shown} isDanger={item.question !== undefined} choose={() => choose(item)} />
            );
          })
        )}
      </div>
    </>
  );
}

type ItemProps = {
  item: MenuItem;
  choose: () => void;
  isDanger?: boolean;
  isBusy?: boolean;
  hasFocus?: boolean;
};

function Item({ item, choose, isDanger = false, isBusy = false, hasFocus = false }: ItemProps) {
  return (
    <button
      className="menu-item"
      role="menuitem"
      tabIndex={-1}
      autoFocus={hasFocus}
      data-danger={isDanger || undefined}
      data-starts-group={item.startsGroup}
      data-shortcut={item.shortcut}
      aria-keyshortcuts={item.shortcut}
      aria-disabled={isBusy || undefined}
      onClick={choose}
      onPointerMove={(event) => event.currentTarget.focus({ preventScroll: true })}
    >
      <Icon name={item.icon} />
      {item.label}
      <kbd aria-hidden="true">{item.shortcut.toUpperCase()}</kbd>
    </button>
  );
}


export function openInNewTab(path: string) {
  window.open(path, "_blank", "noopener");
}

export function copyLink(path: string): Promise<void> {
  return navigator.clipboard.writeText(new URL(path, location.origin).href);
}

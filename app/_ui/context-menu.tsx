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

const EDGE_PX = 8;
const DONE_MS = 700;

const FAILED = "That didn’t work.";

export type MenuItem = {
  label: string;
  /** The letter that chooses the item while the menu is open. */
  shortcut: string;
  icon: keyof typeof ICONS;
  run: () => void | Promise<void>;
  /** Shown for a moment before the menu closes, when nothing else on the page shows that it worked. */
  done?: string;
  /** Says why it failed, when the reason is worth more than "That didn’t work." */
  explain?: (error: unknown) => string | null;
  /** Asked in the menu before a destructive item runs. */
  question?: string;
  startsGroup?: boolean;
};

export type MenuContent = { label: string; header: ReactNode; items: MenuItem[] };

type OpenMenu = MenuContent & { x: number; y: number; isFromPointer: boolean; target: HTMLElement };

type Open = (event: MouseEvent<HTMLElement>, content: MenuContent) => void;

const MenuContext = createContext<{ openFor: Open; openAnywhere: Open }>({ openFor: () => {}, openAnywhere: () => {} });

/** Returns a function for `onContextMenu` on one thing. Links and selected text inside it are left to the page's menu. */
export function useContextMenu() {
  return useContext(MenuContext).openFor;
}

/** Returns a function for `onContextMenu` on the whole page, which adds what a link or selected text needs. */
export function usePageMenu() {
  return useContext(MenuContext).openAnywhere;
}

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const openCount = useRef(0);
  const hadSelection = useRef(false);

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
      const extra = selected.trim() ? selectionItems(selected) : link ? linkItems(link.href) : [];
      const letters = new Set(extra.map((item) => item.shortcut));
      const rest = content.items.filter((item) => !letters.has(item.shortcut));
      if (extra.length > 0 && rest[0]) rest[0] = { ...rest[0], startsGroup: true };
      show(event, { ...content, items: [...extra, ...rest] }, link ?? event.currentTarget);
    }

    return { openFor, openAnywhere };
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

function Menu({ label, header, items, x, y, isFromPointer, target, close }: OpenMenu & { close: () => void }) {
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
    const buttons = [...element.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: (at + 1) % buttons.length,
      ArrowUp: at <= 0 ? buttons.length - 1 : at - 1,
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
            <Item item={{ label: "Keep", shortcut: "k", icon: "back", run: close }} hasFocus choose={close} />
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
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d={ICONS[item.icon]} />
      </svg>
      {item.label}
      <kbd aria-hidden="true">{item.shortcut.toUpperCase()}</kbd>
    </button>
  );
}

export const ICONS = {
  reply: "M8 5 3.5 9.5 8 14M3.5 9.5H12a4.5 4.5 0 0 1 4.5 4.5v1.5",
  thread: "M3.5 4.5h13v9H9l-3.5 3v-3h-2zM7 8h6M7 10.5h3.5",
  handoff: "M5 3h7l3 3v11H5zM8 9h4M8 12.5h4",
  decision: "M4 4h12v12H4zM7 10.2l2.2 2.2L13.2 8",
  "known-issue": "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M10 6.5v4.3M10 13.4v.1",
  copy: "M7.5 7.5h9v9h-9zM12.5 7.5v-4h-9v9h4",
  link: "M8.5 11.5a3 3 0 0 0 4.2 0l2.9-2.9a3 3 0 0 0-4.2-4.2l-1 1M11.5 8.5a3 3 0 0 0-4.2 0l-2.9 2.9a3 3 0 0 0 4.2 4.2l1-1",
  open: "M11.5 3.5h5v5M16.5 3.5 9 11M8 4.5H3.5v12h12V12",
  branch: "M6 3.5v8.5M6 12a2.25 2.25 0 1 0 0 4.5A2.25 2.25 0 0 0 6 12M14 3.5A2.25 2.25 0 1 0 14 8a2.25 2.25 0 0 0 0-4.5M14 8c0 3-2.5 4-6 5",
  commit: "M10 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6M2.5 10H7M13 10h4.5",
  check: "m4 10.5 4 4 8-9",
  pin: "M7 3h6M8 3v5l-3 3.5h10L12 8V3M10 11.5V17",
  edit: "M4 16l.8-3.6L13 4.2a1.4 1.4 0 0 1 2 0l.8.8a1.4 1.4 0 0 1 0 2L7.6 15.2zM11.5 5.7l2.8 2.8",
  trash: "M3.5 5.5h13M8 5.5v-2h4v2M5 5.5l.7 11h8.6l.7-11M8.5 9v4.5M11.5 9v4.5",
  search: "M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M13 13l4 4",
  plus: "M10 4v12M4 10h12",
  sidebar: "M3.5 4h13v12h-13zM8 4v12",
  settings: "M3 6h7M14 6h3M3 14h3M10 14h7M12 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4M8 12a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  back: "M5 5l10 10M15 5 5 15",
};

export function openInNewTab(path: string) {
  window.open(path, "_blank", "noopener");
}

export function copyLink(path: string): Promise<void> {
  return navigator.clipboard.writeText(new URL(path, location.origin).href);
}

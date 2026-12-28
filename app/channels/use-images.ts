import { type ClipboardEvent, type RefObject, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { shrinkImage } from "../_lib/images.ts";
import { waitingImages } from "../_lib/waiting-images.ts";

/** The images that wait in the message box with this draft. */
export function useImages(draftKey: string, refuse: (why: string) => void) {
  const images = useSyncExternalStore(
    waitingImages.listen,
    () => waitingImages.in(draftKey),
    () => waitingImages.in(draftKey),
  );
  const add = useCallback(
    (files: File[]) => waitingImages.add(draftKey, files, shrinkImage, refuse),
    [draftKey, refuse],
  );

  function onPaste(event: ClipboardEvent) {
    const { files } = event.clipboardData;
    // Copied words can come with a picture of themselves, as from a spreadsheet.
    if (files.length === 0 || event.clipboardData.getData("text/plain").trim()) return;
    event.preventDefault();
    add([...files]);
  }

  return { images, add, remove: (id: string) => waitingImages.remove(draftKey, id), onPaste };
}

/** Takes files that are dropped anywhere on the pane around `inside`. Returns that pane while files are held over it. */
export function useDrop(inside: RefObject<HTMLElement | null>, add: (files: File[]) => void): Element | null {
  const [target, setTarget] = useState<Element | null>(null);

  useEffect(() => {
    const pane = inside.current!.closest<HTMLElement>(".pane")!;
    const holdsFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
    const isOver = (event: DragEvent) => pane.contains(event.target as Node);

    // Listens on the whole page, because a browser opens a file that is dropped beside the pane, and leaves Shed.
    function onDragOver(event: DragEvent) {
      if (!holdsFiles(event)) return;
      event.preventDefault();
      setTarget(isOver(event) ? pane : null);
    }
    function onDragLeave(event: DragEvent) {
      if (event.relatedTarget === null) setTarget(null);
    }
    function onDrop(event: DragEvent) {
      if (!holdsFiles(event)) return;
      event.preventDefault();
      setTarget(null);
      if (isOver(event)) add([...event.dataTransfer!.files]);
    }

    document.addEventListener("dragover", onDragOver);
    document.addEventListener("dragleave", onDragLeave);
    document.addEventListener("drop", onDrop);
    return () => {
      document.removeEventListener("dragover", onDragOver);
      document.removeEventListener("dragleave", onDragLeave);
      document.removeEventListener("drop", onDrop);
    };
  }, [inside, add]);

  return target;
}

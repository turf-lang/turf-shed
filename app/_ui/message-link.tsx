import { useSearchParams } from "next/navigation";
import { useEffect } from "react";

/** Opens the message that the address names. The address then forgets it, so that a reload or a copied link does not jump
 * back there. It needs a Suspense boundary, because the server does not know the address when it builds the page. */
export function MessageLink({ open }: { open: (id: number) => void }) {
  const named = useSearchParams().get("message") ?? "";
  useEffect(() => {
    if (!/^\d+$/.test(named)) return;
    open(Number(named));
    history.replaceState(null, "", location.pathname);
  }, [named, open]);
  return null;
}

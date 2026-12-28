import { useMemo } from "react";
import { usePainter } from "../_lib/use-painter.ts";
import { WithGaps } from "./parts.tsx";

/** Code in the colours of its language, or in one colour when the language is not named or not known. */
export function Code({ text, language }: { text: string; language: string | null }) {
  const paint = usePainter(language);
  const pieces = useMemo(() => paint?.(text) ?? [{ text, kind: null }], [paint, text]);
  return pieces.map((piece, index) =>
    piece.kind ? (
      <span key={index} className={`code-${piece.kind}`}>
        {piece.text}
      </span>
    ) : (
      <WithGaps key={index} text={piece.text} />
    ),
  );
}

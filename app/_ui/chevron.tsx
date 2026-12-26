export function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg className="chevron" viewBox="0 0 20 20" aria-hidden="true">
      <path d={direction === "right" ? "m8 5 5 5-5 5" : "m12 5-5 5 5 5"} />
    </svg>
  );
}

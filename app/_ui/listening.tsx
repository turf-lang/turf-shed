/** Says it in words too, because not everyone can tell the dots apart. */
export function Listening({ isOn }: { isOn: boolean }) {
  return (
    <span className="listening" data-on={isOn || undefined}>
      {isOn ? "Listening" : "Not listening"}
    </span>
  );
}

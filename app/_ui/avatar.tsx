const TINTS = 4;

export function Avatar({ name, isAgent = false }: { name: string; isAgent?: boolean }) {
  const letters = Array.from(name);
  const tint = letters.reduce((hash, letter) => (hash * 31 + letter.codePointAt(0)!) % 9973, 0) % TINTS;
  return (
    <span className="avatar" data-tint={isAgent ? "agent" : tint} aria-hidden="true">
      {letters[0]?.toUpperCase()}
    </span>
  );
}

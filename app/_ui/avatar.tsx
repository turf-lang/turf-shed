const TINTS = 4;

export function Avatar({ name }: { name: string }) {
  const letters = Array.from(name);
  const tint = letters.reduce((hash, letter) => (hash * 31 + letter.codePointAt(0)!) % 9973, 0) % TINTS;
  return (
    <span className="avatar" data-tint={tint} aria-hidden="true">
      {letters[0]?.toUpperCase()}
    </span>
  );
}

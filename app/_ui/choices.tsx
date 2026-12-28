type Props<T extends string> = {
  name: string;
  options: { value: T; label: string }[];
  /** Null until it is known. */
  chosen: T | null;
  choose: (value: T) => void;
};

/** A few short options side by side, one of them chosen. */
export function Choices<T extends string>({ name, options, chosen, choose }: Props<T>) {
  return (
    <div className="choices">
      {options.map(({ value, label }) => (
        <label key={value} className="choice">
          <input
            type="radio"
            name={name}
            className="visually-hidden"
            checked={value === chosen}
            onChange={() => choose(value)}
          />
          {label}
        </label>
      ))}
    </div>
  );
}

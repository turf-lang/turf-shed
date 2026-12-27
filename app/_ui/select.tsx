import { Chevron } from "./chevron.tsx";

type Props = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: [value: string, label: string][];
  describedBy?: string;
};

export function Select({ id, value, onChange, options, describedBy }: Props) {
  return (
    <div className="select">
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} aria-describedby={describedBy}>
        {options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <Chevron direction="right" />
    </div>
  );
}

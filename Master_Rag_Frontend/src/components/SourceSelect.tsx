import { ChevronDown } from "lucide-react";

export type SelectOption = {
  label: string;
  value: string;
};

type SourceSelectProps = {
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  id?: string;
};

const SourceSelect = ({
  options,
  value,
  onChange,
  placeholder = "Choisissez une option",
  id = "source-select",
}: SourceSelectProps) => {
  return (
    <div className="relative flex items-center border-r border-border">
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="relative z-10 shrink-0 appearance-none bg-transparent px-3 py-3 pr-7 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none cursor-pointer hover:bg-muted/20 transition-colors"
      >
        <option value="" disabled>
          {placeholder}
        </option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
      </select>
      <ChevronDown size={16} className="absolute right-2 pointer-events-none text-muted-foreground" />
    </div>
  );
};

export default SourceSelect;

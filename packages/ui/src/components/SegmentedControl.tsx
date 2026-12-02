import { RadioGroup } from 'radix-ui';

export type SegmentedControlProps<T extends string> = {
  /** Nome lido pelo leitor de tela, por exemplo "Tipo de negócio". */
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onValueChange: (value: T) => void;
  disabled?: boolean;
};

/** Escolha única entre poucas opções. Setas trocam a opção; Tab entra e sai do grupo. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onValueChange,
  disabled,
}: SegmentedControlProps<T>) {
  return (
    <RadioGroup.Root
      className="ui-segmented"
      aria-label={label}
      orientation="horizontal"
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
      disabled={disabled}
    >
      {options.map((option) => (
        <RadioGroup.Item key={option.value} value={option.value} className="ui-segmented-item">
          {option.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

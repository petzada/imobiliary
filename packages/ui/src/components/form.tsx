import { Checkbox as RadixCheckbox, Select as RadixSelect } from 'radix-ui';
import { createContext, useContext, useId, type ComponentProps, type ReactNode } from 'react';

type FieldContext = { id: string; errorId: string | undefined };
const FieldContext = createContext<FieldContext | null>(null);

/** Liga o controle ao rótulo e à mensagem de erro do `Field` em volta, quando houver. */
function useControlProps(invalid?: boolean) {
  const field = useContext(FieldContext);
  const hasError = invalid ?? Boolean(field?.errorId);
  return {
    id: field?.id,
    'aria-invalid': hasError || undefined,
    'aria-describedby': field?.errorId,
  };
}

export type FieldProps = {
  label: string;
  /** Mensagem curta. Presente, marca o controle como inválido e é lida junto com ele. */
  error?: string;
  children: ReactNode;
};

/** Rótulo + controle (Input, Textarea ou Select) + erro. */
export function Field({ label, error, children }: FieldProps) {
  const id = useId();
  const errorId = error ? `${id}-erro` : undefined;
  return (
    <div className="ui-field">
      <label className="ui-label" htmlFor={id}>
        {label}
      </label>
      <FieldContext value={{ id, errorId }}>{children}</FieldContext>
      {error && (
        <p className="ui-error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}

type Invalid = { invalid?: boolean };

export function Input({ invalid, className, ...props }: ComponentProps<'input'> & Invalid) {
  return (
    <input
      {...useControlProps(invalid)}
      className={['ui-input', className].filter(Boolean).join(' ')}
      {...props}
    />
  );
}

export function Textarea({ invalid, className, ...props }: ComponentProps<'textarea'> & Invalid) {
  return (
    <textarea
      rows={4}
      {...useControlProps(invalid)}
      className={['ui-input', className].filter(Boolean).join(' ')}
      {...props}
    />
  );
}

export type SelectProps = Invalid & {
  options: readonly { value: string; label: string }[];
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  defaultOpen?: boolean;
  disabled?: boolean;
  name?: string;
  /** Só quando não houver `Field` em volta. */
  'aria-label'?: string;
};

export function Select({
  options,
  placeholder,
  invalid,
  'aria-label': ariaLabel,
  ...props
}: SelectProps) {
  return (
    <RadixSelect.Root {...props}>
      <RadixSelect.Trigger
        {...useControlProps(invalid)}
        aria-label={ariaLabel}
        className="ui-input ui-select-trigger"
      >
        <RadixSelect.Value placeholder={placeholder} />
        <RadixSelect.Icon className="ui-select-icon">
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
            <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content className="ui-select-content" position="popper" sideOffset={6}>
          <RadixSelect.Viewport>
            {options.map((option) => (
              <RadixSelect.Item key={option.value} value={option.value} className="ui-select-item">
                <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}

export type CheckboxProps = {
  children: ReactNode;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  error?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
};

export function Checkbox({ children, error, onCheckedChange, ...props }: CheckboxProps) {
  const id = useId();
  const errorId = error ? `${id}-erro` : undefined;
  return (
    <div className="ui-field">
      <div className="ui-checkbox-row">
        <RadixCheckbox.Root
          id={id}
          className="ui-checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          onCheckedChange={(checked) => onCheckedChange?.(checked === true)}
          {...props}
        >
          <RadixCheckbox.Indicator>
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
              <path
                d="m3.5 8.5 3 3 6-7"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </RadixCheckbox.Indicator>
        </RadixCheckbox.Root>
        <label className="ui-checkbox-label" htmlFor={id}>
          {children}
        </label>
      </div>
      {error && (
        <p className="ui-error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}

interface ToggleProps {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange: () => void;
}

export function Toggle({ checked, label, disabled = false, onChange }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      className={checked ? 'toggle toggle--on' : 'toggle'}
      disabled={disabled}
      onClick={onChange}
    />
  );
}

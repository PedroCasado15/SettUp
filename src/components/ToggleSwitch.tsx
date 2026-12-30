interface ToggleSwitchProps {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label?: string;
}

export function ToggleSwitch({
  checked,
  disabled = false,
  onChange,
  label,
}: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`sett-btn relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-all duration-200 ${
        disabled ? "cursor-not-allowed opacity-45" : "cursor-pointer"
      } ${
        checked
          ? "border-[#f2c66d]/70 bg-gradient-to-r from-[#e5a93c] to-[#d9922c] shadow-[0_0_12px_rgba(229,169,60,0.42)]"
          : "border-white/15 bg-zinc-800/80 hover:border-white/30"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ease-out ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

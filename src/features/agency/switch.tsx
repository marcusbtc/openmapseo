export function Switch({ label, hint, name, checked, onChange }: { label: string; hint?: string; name: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="br-switch" data-brand={name}>
      <span>
        {label}
        {hint ? <span className="oml-hint">{hint}</span> : null}
      </span>
      <input type="checkbox" role="switch" className="oml-switch" name={name} checked={checked} onChange={(event) => onChange(event.currentTarget.checked)} />
    </label>
  );
}

import { ArrowDown, ArrowUp } from "lucide-react";

export function ChangeMark({ rising, label, children }: { rising: boolean; label: string; children: string }) {
  const Arrow = rising ? ArrowUp : ArrowDown;
  return (
    <span className="rk-move" data-direction={rising ? "up" : "down"}>
      <Arrow size={13} strokeWidth={2.2} aria-hidden="true" />
      <span aria-hidden="true">{children}</span>
      <span className="cx-only-reader">{label}</span>
    </span>
  );
}

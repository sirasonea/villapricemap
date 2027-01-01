"use client";

import type { PriceMode } from "@/hooks/usePriceMode";

const OPTIONS: { value: PriceMode; label: string }[] = [
  { value: "ppp", label: "평당가" },
  { value: "total", label: "전체가격" },
];

export default function PriceToggle({
  mode,
  onChange,
  disabled,
}: {
  mode: PriceMode;
  onChange: (m: PriceMode) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="가격 표시 방식"
      title={disabled ? "동·구·시 단위에서는 평당가로 고정됩니다" : undefined}
      className={`inline-flex rounded-full bg-ink-100 p-0.5 text-sm ${disabled ? "opacity-50" : ""}`}
    >
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={mode === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1 font-medium transition-colors ${
            mode === o.value ? "bg-ink-700 text-white" : "text-ink-600 hover:text-ink-900"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

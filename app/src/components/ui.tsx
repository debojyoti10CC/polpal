import React, { createContext, useCallback, useContext, useId, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { explorerTx } from "../lib/config";
import { healthText, healthTone } from "../lib/format";

// ---------------------------------------------------------------- Button

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "yes" | "no";
  size?: "small" | "normal";
  block?: boolean;
  loading?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}

/** Button with loading state: stays focusable, announces busy, blocks double submits. */
export function Button({ variant = "secondary", size = "normal", block, loading, disabled, children, className = "", ...rest }: ButtonProps) {
  const cls = ["btn", variant !== "secondary" && variant, size === "small" && "small", block && "block", className]
    .filter(Boolean)
    .join(" ");
  return (
    <button {...rest} className={cls} disabled={disabled || loading} aria-busy={loading || undefined}>
      {loading && <span className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

// ---------------------------------------------------------- AmountInput

interface AmountInputProps {
  label: string;
  value: string;
  onChange(v: string): void;
  unit: string;
  /** Available balance (human units) for the Max button and the hint. */
  max?: number;
  maxLabel?: string;
  error?: string | null;
  hint?: ReactNode;
  disabled?: boolean;
  /** Quick amounts shown as chips under the input. */
  presets?: number[];
}

export function AmountInput({ label, value, onChange, unit, max, maxLabel = "Max", error, hint, disabled, presets }: AmountInputProps) {
  const id = useId();
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  return (
    <div className="field">
      <label htmlFor={id}>
        <span>{label}</span>
        {max !== undefined && (
          <span className="num">
            {maxLabel}: {max.toLocaleString("en-US", { maximumFractionDigits: 2 })} {unit}
          </span>
        )}
      </label>
      <div className="input-wrap" data-invalid={!!error || undefined}>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={value}
          disabled={disabled}
          aria-invalid={!!error || undefined}
          aria-describedby={[error ? errId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined}
          onChange={(e) => {
            const v = e.target.value.replace(",", ".");
            if (v === "" || /^\d*\.?\d{0,6}$/.test(v)) onChange(v);
          }}
        />
        <span className="unit">{unit}</span>
        {max !== undefined && (
          <Button
            type="button"
            size="small"
            variant="ghost"
            disabled={disabled || max <= 0}
            onClick={() => onChange(String(Math.floor(max * 1e6) / 1e6))}
            aria-label={`Use maximum ${unit}`}
          >
            Max
          </Button>
        )}
      </div>
      {presets && presets.length > 0 && (
        <div className="presets" role="group" aria-label={`Quick ${label.toLowerCase()} amounts`}>
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              className="preset"
              aria-pressed={Number(value) === p}
              disabled={disabled || (max !== undefined && p > max)}
              onClick={() => onChange(String(p))}
            >
              {p.toLocaleString("en-US")}
            </button>
          ))}
        </div>
      )}
      {error ? (
        <span id={errId} className="error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span id={hintId} className="hint">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------ Segmented

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; tone?: "yes" | "no" }[];
  value: T;
  onChange(v: T): void;
}) {
  // Radio-group keyboard model: arrows move and select, Tab leaves the group.
  const move = (dir: number) => {
    const i = options.findIndex((o) => o.value === value);
    onChange(options[(i + dir + options.length) % options.length].value);
  };
  return (
    <div
      className="segmented"
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") (e.preventDefault(), move(1));
        if (e.key === "ArrowLeft" || e.key === "ArrowUp") (e.preventDefault(), move(-1));
      }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          className={o.tone}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ----------------------------------------------------------------- Stat

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <div className="stat">
      <span className="label">{label}</span>
      <span className={`value ${tone ?? ""}`}>{value}</span>
      {sub && <span className="sub">{sub}</span>}
    </div>
  );
}

export function ProbBar({ yes, label }: { yes: number; label: string }) {
  const v = Math.max(0, Math.min(1, yes));
  return (
    <div
      className="prob"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      aria-valuetext={`YES ${(v * 100).toFixed(1)}%`}
    >
      <span style={{ width: `${v * 100}%` }} />
    </div>
  );
}

/** Health meter: full bar at 2.0+, text label always present (colour is never the only signal). */
export function HealthBar({ health }: { health: number }) {
  const tone = healthTone(health);
  const fill = health === Infinity ? 1 : Math.max(0.02, Math.min(1, health / 2));
  const color = tone === "yes" ? "var(--color-status-yes)" : tone === "warn" ? "var(--color-status-warning)" : "var(--color-status-no)";
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="spread xs">
        <span className="muted">Health factor</span>
        <span className={`num ${tone}`}>
          {healthText(health)}
          {health < 1 ? " · liquidatable" : health < 1.1 ? " · at risk" : ""}
        </span>
      </div>
      <div
        className="health"
        role="meter"
        aria-label="Loan health factor"
        aria-valuemin={0}
        aria-valuemax={2}
        aria-valuenow={health === Infinity ? 2 : Math.min(2, health)}
        aria-valuetext={`Health ${healthText(health)}`}
      >
        <span style={{ width: `${fill * 100}%`, background: color }} />
      </div>
    </div>
  );
}

export function Skeleton({ h = 20, w = "100%" }: { h?: number; w?: number | string }) {
  return <div className="skeleton" style={{ height: h, width: w }} aria-hidden="true" />;
}

const ICONS = {
  markets: "M4 19V9m6 10V5m6 14v-7m4 7H2",
  wallet: "M3 7h15a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7zm0 0V6a2 2 0 0 1 2-2h11M16 13h.01",
  loan: "M12 3v18M7 8h7a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h8",
  activity: "M3 12h4l3-8 4 16 3-8h4",
  agent: "M12 3a4 4 0 0 1 4 4v1h1a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3h1V7a4 4 0 0 1 4-4zM9 14h.01M15 14h.01",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4",
} as const;

export function Icon({ name, size = 20 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Empty state: what is missing, why, and the one action that fixes it. */
export function Empty({
  title,
  children,
  icon,
  action,
}: {
  title: string;
  children?: ReactNode;
  icon?: keyof typeof ICONS;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      {icon && (
        <span className="empty-icon">
          <Icon name={icon} size={22} />
        </span>
      )}
      <strong>{title}</strong>
      {children}
      {action}
    </div>
  );
}

// ---------------------------------------------------------------- Toasts

interface Toast {
  id: number;
  tone: "success" | "error" | "info";
  text: string;
  sig?: string;
}

const ToastCtx = createContext<{ push(t: Omit<Toast, "id">): void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const dismiss = (id: number) => setItems((xs) => xs.filter((x) => x.id !== id));
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-3), { ...t, id }]);
    setTimeout(() => dismiss(id), t.tone === "error" ? 12_000 : 7_000);
  }, []);
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            <p>
              {t.text}{" "}
              {t.sig && (
                <a href={explorerTx(t.sig)} target="_blank" rel="noreferrer">
                  View transaction
                </a>
              )}
            </p>
            <Button size="small" variant="ghost" onClick={() => dismiss(t.id)} aria-label="Dismiss notification">
              ✕
            </Button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const c = useContext(ToastCtx);
  if (!c) throw new Error("useToast outside ToastProvider");
  return c.push;
}

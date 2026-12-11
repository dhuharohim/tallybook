"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronsUpDown } from "lucide-react";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

/**
 * Tallybook Signature Mark:
 * Four archival tally strokes crossed by a diagonal fifth tally stroke.
 */
export function TallyMark({
  className = "h-7 w-7",
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-lg border shadow-[0_1px_2px_rgba(20,19,17,0.08)]",
        inverted
          ? "border-white/15 bg-[#0D5C46] text-white"
          : "border-[#084736]/20 bg-[#0D5C46] text-white shadow-[0_1px_0_rgba(255,255,255,0.22)_inset,0_2px_6px_rgba(13,92,70,0.22)]",
        className
      )}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-[62%] w-[62%]"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      >
        <path d="M5.5 5.5v13" />
        <path d="M9.8 5.5v13" />
        <path d="M14.2 5.5v13" />
        <path d="M18.5 5.5v13" />
        <path d="M3.8 16.5L20.2 7.5" stroke="#F4D799" strokeWidth="2.2" />
      </svg>
    </span>
  );
}

/**
 * Base UI + Linear inspired tactile button primitive
 */
export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "brand" | "secondary" | "ghost" | "danger";
  size?: "xs" | "sm" | "md" | "icon";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "secondary", size = "md", ...props }, ref) => {
    const variantClasses = {
      primary:
        "border border-[#141311] bg-[#141311] text-white shadow-[0_1px_0_rgba(255,255,255,0.16)_inset,0_1px_2px_rgba(20,19,17,0.16)] hover:bg-[#272522]",
      brand:
        "border border-[#084736] bg-[#0D5C46] text-white shadow-[0_1px_0_rgba(255,255,255,0.18)_inset,0_1px_3px_rgba(13,92,70,0.25)] hover:bg-[#084736]",
      secondary:
        "border border-[rgba(20,19,17,0.13)] bg-white text-[#141311] shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_1px_2px_rgba(20,19,17,0.04)] hover:border-[rgba(20,19,17,0.22)] hover:bg-[#FAF8F4]",
      ghost:
        "border border-transparent bg-transparent text-[#524E48] hover:bg-[rgba(20,19,17,0.05)] hover:text-[#141311]",
      danger:
        "border border-[#C82829]/20 bg-[#FEF2F2] text-[#B91C1C] hover:border-[#C82829]/35 hover:bg-[#FEE2E2]",
    }[variant];

    const sizeClasses = {
      xs: "h-7 px-2.5 text-[12px] gap-1.5 rounded-md",
      sm: "h-8 px-3 text-[12px] gap-1.5 rounded-lg",
      md: "h-10 sm:h-9 px-3.5 text-[13px] gap-2 rounded-lg",
      icon: "h-9 w-9 p-0 rounded-lg",
    }[size];

    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex cursor-pointer items-center justify-center font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C46]/35 focus-visible:ring-offset-1 active:scale-[0.985] disabled:pointer-events-none disabled:opacity-45",
          variantClasses,
          sizeClasses,
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

/**
 * Origin UI + Stripe inspired crisp Badge primitive
 */
export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "neutral" | "brand" | "success" | "warning" | "danger" | "mono";
  dot?: boolean;
}

export function Badge({
  className,
  variant = "neutral",
  dot = false,
  children,
  ...props
}: BadgeProps) {
  const styles = {
    neutral:
      "border-[rgba(20,19,17,0.1)] bg-[#F4F2EC] text-[#524E48]",
    brand:
      "border-[#0D5C46]/20 bg-[#EBF6F2] text-[#0D5C46]",
    success:
      "border-[#117A4B]/20 bg-[#ECFDF5] text-[#117A4B]",
    warning:
      "border-[#B45309]/20 bg-[#FFFBEB] text-[#9A3412]",
    danger:
      "border-[#C82829]/20 bg-[#FEF2F2] text-[#B91C1C]",
    mono:
      "border-[rgba(20,19,17,0.12)] bg-[#FAF8F4] font-mono tabular-nums text-[#141311]",
  }[variant];

  const dotColors = {
    neutral: "bg-[#7C766E]",
    brand: "bg-[#0D5C46]",
    success: "bg-[#117A4B]",
    warning: "bg-[#D97706]",
    danger: "bg-[#C82829]",
    mono: "bg-[#141311]",
  }[variant];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap",
        styles,
        className
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dotColors)}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}

/**
 * Magic UI spotlight + Ramp archival hairline Card container
 */
export interface TallyCardProps extends React.HTMLAttributes<HTMLDivElement> {
  spotlight?: boolean;
  beam?: boolean;
  recessed?: boolean;
}

export function TallyCard({
  className,
  spotlight = false,
  beam = false,
  recessed = false,
  children,
  onMouseMove,
  ...props
}: TallyCardProps) {
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (spotlight) {
      const rect = e.currentTarget.getBoundingClientRect();
      setCoords({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
    onMouseMove?.(e);
  };

  return (
    <div
      onMouseMove={handleMove}
      onMouseLeave={spotlight ? () => setCoords(null) : undefined}
      className={cn(
        "relative rounded-xl border border-[rgba(20,19,17,0.09)] shadow-[0_1px_0_rgba(255,255,255,0.85)_inset,0_1px_2px_rgba(20,19,17,0.04)]",
        recessed ? "bg-[#FAF8F4]" : "bg-white",
        beam && "tb-border-beam",
        className
      )}
      {...props}
    >
      {spotlight && coords && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
          style={{
            background: `radial-gradient(280px circle at ${coords.x}px ${coords.y}px, rgba(13, 92, 70, 0.06), transparent 65%)`,
          }}
        />
      )}
      {children}
    </div>
  );
}

/**
 * Origin UI + shadcn/ui inspired Input (text-base on mobile prevents iOS Safari zoom)
 */
export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  leadingIcon?: React.ReactNode;
  trailingAddon?: React.ReactNode;
  invalid?: boolean;
  mono?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      leadingIcon,
      trailingAddon,
      invalid = false,
      mono = false,
      ...props
    },
    ref
  ) => {
    if (!leadingIcon && !trailingAddon) {
      return (
        <input
          ref={ref}
          className={cn(
            "h-10 w-full rounded-lg border bg-white px-3 text-[16px] text-[#141311] shadow-[0_1px_2px_rgba(20,19,17,0.03)] transition-[border-color,box-shadow] duration-150 placeholder:text-[#7C766E] focus:outline-none sm:h-9 sm:text-[13px]",
            invalid
              ? "border-[#C82829]/45 bg-[#FEF2F2]/40 focus:border-[#C82829] focus:ring-[3px] focus:ring-[#C82829]/12"
              : "border-[rgba(20,19,17,0.14)] focus:border-[#0D5C46] focus:ring-[3px] focus:ring-[#0D5C46]/12",
            mono && "font-mono tabular-nums",
            className
          )}
          {...props}
        />
      );
    }

    return (
      <div
        className={cn(
          "flex h-10 w-full items-center rounded-lg border bg-white shadow-[0_1px_2px_rgba(20,19,17,0.03)] transition-[border-color,box-shadow] duration-150 sm:h-9",
          invalid
            ? "border-[#C82829]/45 bg-[#FEF2F2]/40 focus-within:border-[#C82829] focus-within:ring-[3px] focus-within:ring-[#C82829]/12"
            : "border-[rgba(20,19,17,0.14)] focus-within:border-[#0D5C46] focus-within:ring-[3px] focus-within:ring-[#0D5C46]/12",
          className
        )}
      >
        {leadingIcon && (
          <span className="flex shrink-0 items-center pl-2.5 text-[#7C766E]">
            {leadingIcon}
          </span>
        )}
        <input
          ref={ref}
          className={cn(
            "h-full min-w-0 flex-1 bg-transparent px-2.5 text-[16px] text-[#141311] placeholder:text-[#7C766E] focus:outline-none sm:text-[13px]",
            mono && "font-mono tabular-nums"
          )}
          {...props}
        />
        {trailingAddon && (
          <span className="flex shrink-0 items-center pr-2.5 text-[12px] text-[#7C766E]">
            {trailingAddon}
          </span>
        )}
      </div>
    );
  }
);
Input.displayName = "Input";

/**
 * Origin UI + Base UI inspired Select with tactile chevron & focus ring
 */
export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  prefixLabel?: string;
  mono?: boolean;
  invalid?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, prefixLabel, mono = false, invalid = false, children, ...props }, ref) => {
    return (
      <div
        className={cn(
          "relative inline-flex h-10 w-full items-center rounded-lg border bg-white shadow-[0_1px_2px_rgba(20,19,17,0.03)] transition-[border-color,box-shadow] duration-150 sm:h-9",
          invalid
            ? "border-[#C82829]/45 focus-within:border-[#C82829] focus-within:ring-[3px] focus-within:ring-[#C82829]/12"
            : "border-[rgba(20,19,17,0.14)] focus-within:border-[#0D5C46] focus-within:ring-[3px] focus-within:ring-[#0D5C46]/12",
          className
        )}
      >
        {prefixLabel && (
          <span className="pointer-events-none shrink-0 border-r border-[rgba(20,19,17,0.08)] px-2.5 text-[12px] font-medium text-[#7C766E]">
            {prefixLabel}
          </span>
        )}
        <select
          ref={ref}
          className={cn(
            "h-full w-full cursor-pointer appearance-none bg-transparent py-0 pl-3 pr-8 text-[16px] text-[#141311] focus:outline-none sm:text-[13px]",
            mono && "font-mono font-medium tabular-nums"
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronsUpDown
          className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[#7C766E]"
          strokeWidth={1.75}
        />
      </div>
    );
  }
);
Select.displayName = "Select";

/**
 * Motion Primitives inspired Sliding Pill Tabs (zero extra runtime bundle)
 */
export interface SlidingTabItem<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: number | string;
}

export function SlidingTabs<T extends string>({
  items,
  value,
  onChange,
  className,
}: {
  items: SlidingTabItem<T>[];
  value: T;
  onChange: (next: T) => void;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);

  const measure = () => {
    const activeBtn = btnRefs.current[value];
    const container = containerRef.current;
    if (!activeBtn || !container) return;
    setPill({
      left: activeBtn.offsetLeft,
      width: activeBtn.offsetWidth,
    });
  };

  useLayoutEffect(() => {
    measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, items.length]);

  useEffect(() => {
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      className={cn(
        "no-scrollbar relative inline-flex items-center overflow-x-auto rounded-xl border border-[rgba(20,19,17,0.09)] bg-[#EAE7DF] p-1",
        className
      )}
    >
      {pill && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1 bottom-1 rounded-lg bg-white shadow-[0_1px_2px_rgba(20,19,17,0.08),0_0_0_0.5px_rgba(20,19,17,0.06)] transition-[transform,width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            transform: `translateX(${pill.left - 4}px)`,
            width: `${pill.width}px`,
          }}
        />
      )}
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[item.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              "relative z-10 inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C46]/35",
              active ? "text-[#141311]" : "text-[#524E48] hover:text-[#141311]"
            )}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge !== undefined && item.badge !== 0 && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 font-mono text-[11px] tabular-nums",
                  active
                    ? "bg-[#EBF6F2] text-[#0D5C46]"
                    : "bg-[rgba(20,19,17,0.06)] text-[#7C766E]"
                )}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Magic UI Number Ticker inspired smooth value transition for financial KPIs
 */
export function AnimatedCurrencyValue({
  value,
  formatter,
  className,
}: {
  value: number;
  formatter: (n: number) => string;
  className?: string;
}) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const start = prevRef.current;
    const end = value;
    if (start === end || !Number.isFinite(end)) {
      setDisplay(end);
      prevRef.current = end;
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setDisplay(end);
      prevRef.current = end;
      return;
    }

    const duration = 360;
    const t0 = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(start + (end - start) * eased);
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setDisplay(end);
        prevRef.current = end;
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <span className={cn("font-mono tabular-nums", className)}>
      {formatter(display)}
    </span>
  );
}

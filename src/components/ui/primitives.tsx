"use client";

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ChevronsUpDown } from "lucide-react";

const activeOverlayStack: symbol[] = [];

export function hasActiveOverlay(): boolean {
  return activeOverlayStack.length > 0;
}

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
 * Subtle Archival SVG Background Patterns for TallyCard
 */
export type CardPattern =
  | "none"
  | "ledger-grid"
  | "tally-marks"
  | "diagonal-weave"
  | "concentric";

function CardPatternBackdrop({
  pattern,
  dark = false,
}: {
  pattern: CardPattern;
  dark?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  if (pattern === "none") return null;

  if (pattern === "tally-marks") {
    const pid = `tb-tally-${dark ? "d" : "l"}-${uid}`;
    return (
      <svg
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 h-full w-full",
          dark ? "text-[#F4D799]/[0.09]" : "text-[#0D5C46]/[0.055]"
        )}
        preserveAspectRatio="none"
      >
        <defs>
          <pattern
            id={pid}
            width="64"
            height="48"
            patternUnits="userSpaceOnUse"
          >
            <g
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
              fill="none"
            >
              <path d="M12 12v16M18 12v16M24 12v16M30 12v16" />
              <path d="M9 26L33 14" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${pid})`} />
      </svg>
    );
  }

  if (pattern === "ledger-grid") {
    const pid = `tb-grid-${dark ? "d" : "l"}-${uid}`;
    return (
      <svg
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 h-full w-full",
          dark ? "text-white/[0.06]" : "text-[#141311]/[0.04]"
        )}
      >
        <defs>
          <pattern
            id={pid}
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.9"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${pid})`} />
      </svg>
    );
  }

  if (pattern === "diagonal-weave") {
    const pid = `tb-diag-${dark ? "d" : "l"}-${uid}`;
    return (
      <svg
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 h-full w-full",
          dark ? "text-white/[0.06]" : "text-[#0D5C46]/[0.045]"
        )}
      >
        <defs>
          <pattern
            id={pid}
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="16"
              stroke="currentColor"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${pid})`} />
      </svg>
    );
  }

  // concentric corner arcs
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 240 160"
      fill="none"
      className={cn(
        "pointer-events-none absolute right-0 bottom-0 h-32 w-48",
        dark ? "text-[#F4D799]/[0.1]" : "text-[#0D5C46]/[0.06]"
      )}
    >
      <circle cx="220" cy="145" r="42" stroke="currentColor" strokeWidth="1" />
      <circle cx="220" cy="145" r="74" stroke="currentColor" strokeWidth="1" />
      <circle cx="220" cy="145" r="106" stroke="currentColor" strokeWidth="1" />
      <circle cx="220" cy="145" r="138" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

/**
 * Base UI + Linear inspired tactile button primitive
 */
export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "brand" | "secondary" | "ghost" | "danger" | "dangerSolid";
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
      dangerSolid:
        "border border-[#991B1B] bg-[#B91C1C] text-white shadow-[0_1px_0_rgba(255,255,255,0.16)_inset,0_1px_3px_rgba(185,28,28,0.28)] hover:bg-[#991B1B]",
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
  variant?:
    | "neutral"
    | "brand"
    | "success"
    | "warning"
    | "danger"
    | "mono"
    | "hero";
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
    neutral: "border-[rgba(20,19,17,0.1)] bg-[#F4F2EC] text-[#524E48]",
    brand: "border-[#0D5C46]/20 bg-[#EBF6F2] text-[#0D5C46]",
    success: "border-[#117A4B]/20 bg-[#ECFDF5] text-[#117A4B]",
    warning: "border-[#B45309]/20 bg-[#FFFBEB] text-[#9A3412]",
    danger: "border-[#C82829]/20 bg-[#FEF2F2] text-[#B91C1C]",
    mono: "border-[rgba(20,19,17,0.12)] bg-[#FAF8F4] font-mono tabular-nums text-[#141311]",
    hero: "border-white/15 bg-white/10 font-mono tabular-nums text-[#F4D799]",
  }[variant];

  const dotColors = {
    neutral: "bg-[#7C766E]",
    brand: "bg-[#0D5C46]",
    success: "bg-[#117A4B]",
    warning: "bg-[#D97706]",
    danger: "bg-[#C82829]",
    mono: "bg-[#141311]",
    hero: "bg-[#F4D799]",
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
 * Magic UI spotlight + Ramp hairline + Signature Archival SVG Pattern Card
 */
export interface TallyCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "hero" | "tinted";
  pattern?: CardPattern;
  spotlight?: boolean;
  beam?: boolean;
}

export function TallyCard({
  className,
  variant = "default",
  pattern = "none",
  spotlight = false,
  beam = false,
  children,
  onMouseMove,
  ...props
}: TallyCardProps) {
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);
  const isHero = variant === "hero";

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (spotlight) {
      const rect = e.currentTarget.getBoundingClientRect();
      setCoords({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
    onMouseMove?.(e);
  };

  const surfaceClass = {
    default:
      "border-[rgba(20,19,17,0.09)] bg-gradient-to-br from-white via-[#FEFDFB] to-[#F6F3EB] shadow-[0_1px_0_rgba(255,255,255,0.92)_inset,0_2px_6px_rgba(20,19,17,0.04)]",
    tinted:
      "border-[rgba(20,19,17,0.1)] bg-gradient-to-br from-[#FAF8F3] via-[#F6F3EC] to-[#EFECE3] shadow-[0_1px_0_rgba(255,255,255,0.8)_inset,0_1px_3px_rgba(20,19,17,0.04)]",
    hero:
      "border-[#0A3D2E] bg-gradient-to-br from-[#0F5541] via-[#0B3F31] to-[#082E24] text-white shadow-[0_1px_0_rgba(255,255,255,0.14)_inset,0_8px_24px_rgba(11,63,49,0.22)]",
  }[variant];

  return (
    <div
      onMouseMove={handleMove}
      onMouseLeave={spotlight ? () => setCoords(null) : undefined}
      className={cn(
        "relative overflow-hidden rounded-xl border",
        surfaceClass,
        beam && "tb-border-beam",
        className
      )}
      {...props}
    >
      <CardPatternBackdrop pattern={pattern} dark={isHero} />
      {spotlight && coords && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
          style={{
            background: isHero
              ? `radial-gradient(300px circle at ${coords.x}px ${coords.y}px, rgba(244, 215, 153, 0.14), transparent 65%)`
              : `radial-gradient(280px circle at ${coords.x}px ${coords.y}px, rgba(13, 92, 70, 0.075), transparent 65%)`,
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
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
  (
    {
      className,
      prefixLabel,
      mono = false,
      invalid = false,
      children,
      ...props
    },
    ref
  ) => {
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
 * Motion Primitives inspired Sliding Pill Tabs.
 * Uses ResizeObserver + font-ready hook so dynamic badges never misalign on first load.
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

  const badgeSignature = items.map((i) => `${i.id}:${i.badge ?? ""}`).join("|");

  const measure = useCallback(() => {
    const activeBtn = btnRefs.current[value];
    if (!activeBtn) return;
    setPill({
      left: activeBtn.offsetLeft,
      width: activeBtn.offsetWidth,
    });
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure, badgeSignature]);

  useEffect(() => {
    const activeBtn = btnRefs.current[value];
    const container = containerRef.current;
    if (!activeBtn || !container) return;

    const ro = new ResizeObserver(() => measure());
    ro.observe(activeBtn);
    ro.observe(container);

    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => measure()).catch(() => {});
    }
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [value, measure, badgeSignature]);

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
          className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-lg bg-white shadow-[0_1px_2px_rgba(20,19,17,0.09),0_0_0_0.5px_rgba(20,19,17,0.06)] transition-[transform,width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            transform: `translateX(${pill.left}px)`,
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
                  "rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums",
                  active
                    ? "bg-[#EBF6F2] text-[#0D5C46]"
                    : "bg-[rgba(20,19,17,0.07)] text-[#7C766E]"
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
 * Reusable Animated Overlay supporting smooth BOTH open & close transitions
 * for Modals, Bottom Drawers, and Responsive Detail (Mobile Drawer -> Desktop Modal).
 */
export function AnimatedOverlay({
  open,
  onClose,
  ariaLabel,
  zIndexClass = "z-50",
  variant = "modal",
  panelClassName,
  children,
}: {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  zIndexClass?: string;
  variant?: "modal" | "responsive-detail";
  panelClassName?: string;
  children: React.ReactNode;
}) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);
  const overlayTokenRef = useRef<symbol | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (open) {
      prevFocusRef.current = document.activeElement as HTMLElement | null;
      setRendered(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setVisible(true);
          panelRef.current?.focus({ preventScroll: true });
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      };
    } else {
      setVisible(false);
      const t = setTimeout(() => {
        setRendered(false);
        prevFocusRef.current?.focus?.({ preventScroll: true });
      }, 230);
      return () => clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const token = Symbol("overlay");
    overlayTokenRef.current = token;
    activeOverlayStack.push(token);

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Only the topmost overlay handles Escape
      if (activeOverlayStack[activeOverlayStack.length - 1] !== token) return;
      e.stopPropagation();
      e.stopImmediatePropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const idx = activeOverlayStack.lastIndexOf(token);
      if (idx !== -1) activeOverlayStack.splice(idx, 1);
    };
  }, [open]);

  if (!rendered || typeof document === "undefined") return null;

  const containerAlign =
    variant === "responsive-detail"
      ? "items-end justify-center p-0 lg:items-center lg:p-6"
      : "items-end justify-center p-0 sm:items-center sm:p-4";

  const panelMotion =
    variant === "responsive-detail"
      ? visible
        ? "translate-y-0 opacity-100 lg:scale-100"
        : "translate-y-8 opacity-0 lg:translate-y-3 lg:scale-[0.97]"
      : visible
        ? "translate-y-0 opacity-100 sm:scale-100"
        : "translate-y-6 opacity-0 sm:translate-y-2 sm:scale-[0.97]";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onClick={onClose}
      className={cn(
        "fixed inset-0 flex transition-opacity duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]",
        zIndexClass,
        containerAlign,
        visible
          ? "bg-[#141311]/45 opacity-100 backdrop-blur-[2px]"
          : "bg-[#141311]/0 opacity-0 backdrop-blur-none"
      )}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "outline-none transition-[transform,opacity] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]",
          panelMotion,
          panelClassName
        )}
      >
        {children}
      </div>
    </div>,
    document.body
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
  const currentValRef = useRef(value);

  useEffect(() => {
    const start = currentValRef.current;
    const end = value;
    if (start === end || !Number.isFinite(end)) {
      setDisplay(end);
      currentValRef.current = end;
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setDisplay(end);
      currentValRef.current = end;
      return;
    }

    const duration = 360;
    const t0 = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = p < 1 ? start + (end - start) * eased : end;
      currentValRef.current = next;
      setDisplay(next);
      if (p < 1) {
        raf = requestAnimationFrame(tick);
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

/**
 * Reusable Confirmation Modal with smooth Open & Close animation for destructive actions
 */
export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  destructive = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <AnimatedOverlay
      open={open}
      onClose={onCancel}
      ariaLabel={title}
      zIndexClass="z-[70]"
      variant="modal"
      panelClassName="w-full max-w-sm overflow-hidden rounded-t-2xl border border-[rgba(20,19,17,0.14)] bg-white shadow-[0_24px_56px_rgba(20,19,17,0.24)] sm:rounded-2xl"
    >
      <div className="p-5">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
              destructive
                ? "border-[#C82829]/20 bg-[#FEF2F2] text-[#C82829]"
                : "border-[#0D5C46]/20 bg-[#EBF6F2] text-[#0D5C46]"
            )}
          >
            <AlertTriangle className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[#141311]">
              {title}
            </h3>
            <p className="mt-1.5 text-[13px] leading-5 text-[#524E48]">
              {description}
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant={destructive ? "dangerSolid" : "brand"}
          size="sm"
          onClick={() => {
            onConfirm();
            onCancel();
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </AnimatedOverlay>
  );
}

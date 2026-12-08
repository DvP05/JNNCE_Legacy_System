import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "md" | "lg";

const base =
  "group relative inline-flex items-center justify-center gap-2 rounded-md font-medium " +
  "transition-colors duration-150 motion-reduce:transition-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
  "disabled:pointer-events-none disabled:opacity-60 aria-disabled:pointer-events-none aria-disabled:opacity-60";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-ink text-paper hover:bg-ink/90",
  secondary: "border border-ink bg-transparent text-ink hover:bg-paper-deep",
  ghost: "bg-transparent text-ink hover:bg-paper-deep",
  danger: "bg-danger text-on-danger hover:bg-danger/90",
};

const sizes: Record<ButtonSize, string> = {
  md: "min-h-11 px-4 text-sm",
  lg: "min-h-12 px-6 text-base",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(base, variants[variant], sizes[size], className);
}

/**
 * two26-style 6px Path-orange dot, shown on hover/focus of primary buttons.
 * Absolutely positioned in the left padding: the resting label stays centred
 * and nothing shifts when it appears.
 */
function Dot({ size }: { size: ButtonSize }) {
  return (
    <span
      data-dot
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute top-1/2 size-1.5 -translate-y-1/2 rounded-[3px] bg-path opacity-0",
        "transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none",
        size === "lg" ? "left-2.5" : "left-[5px]",
      )}
    />
  );
}

type Common = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  children: ReactNode;
};

type AsButton = Common &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children"> & {
    href?: undefined;
    ref?: Ref<HTMLButtonElement>;
  };
type AsLink = Common & { href: string; prefetch?: boolean; "aria-current"?: "page" };

export function Button(props: AsButton | AsLink) {
  const { variant = "primary", size = "md", className, children } = props;
  const cls = buttonClasses({ variant, size, className });
  const inner = (
    <>
      {variant === "primary" && <Dot size={size} />}
      {children}
    </>
  );
  if (props.href !== undefined) {
    const { href, prefetch } = props;
    return (
      <Link href={href} prefetch={prefetch} aria-current={props["aria-current"]} className={cls}>
        {inner}
      </Link>
    );
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { variant: _v, size: _s, className: _c, children: _ch, href: _h, type = "button", ...rest } = props;
  return (
    <button type={type} className={cls} {...rest}>
      {inner}
    </button>
  );
}

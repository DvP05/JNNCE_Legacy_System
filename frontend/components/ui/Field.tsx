import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const control =
  "mt-1.5 block w-full min-h-11 rounded-md border border-input bg-card px-3 py-2 text-base text-ink " +
  "placeholder:text-ink-muted transition-colors duration-150 motion-reduce:transition-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
  "aria-invalid:border-danger-ink disabled:opacity-60";

type Base = { label: ReactNode; hint?: ReactNode; error?: ReactNode; className?: string; id?: string };
type InputProps = Base & { as?: "input" } & Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "id">;
type TextareaProps = Base & { as: "textarea" } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className" | "id">;
type SelectProps = Base & { as: "select"; children: ReactNode } & Omit<SelectHTMLAttributes<HTMLSelectElement>, "className" | "id">;

/** Label + control + hint + error, wired with htmlFor / aria-describedby / aria-invalid. */
export function Field(props: InputProps | TextareaProps | SelectProps) {
  const auto = useId();
  const { label, hint, error, className, id: idProp, as = "input", ...rest } = props as Base & {
    as?: string;
    [k: string]: unknown;
  };
  const id = idProp ?? `f${auto}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  const a11y = {
    id,
    "aria-describedby": describedBy,
    "aria-invalid": error ? (true as const) : undefined,
  };

  let el: ReactNode;
  if (as === "textarea") {
    el = <textarea {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)} {...a11y} className={cn(control, "min-h-24")} />;
  } else if (as === "select") {
    el = <select {...(rest as SelectHTMLAttributes<HTMLSelectElement>)} {...a11y} className={control} />;
  } else {
    el = <input {...(rest as InputHTMLAttributes<HTMLInputElement>)} {...a11y} className={control} />;
  }

  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {el}
      {hint && (
        <p id={hintId} className="mt-1.5 text-sm text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-sm font-medium text-danger-ink">
          {error}
        </p>
      )}
    </div>
  );
}

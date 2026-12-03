"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import { btn, cx } from "./ui";

export type FormState = { error?: string; ok?: string } | undefined;

/**
 * A form bound to a server action. Submits through a transition instead of the `action`
 * prop so a failed submission keeps what the user typed.
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Saving…",
  className,
  resetOnSuccess = false,
  resetOnError = false,
  variant = "primary",
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  children: ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  className?: string;
  resetOnSuccess?: boolean;
  /** Put fields back to their saved values when the change is refused. */
  resetOnError?: boolean;
  variant?: "primary" | "secondary";
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if ((state?.ok && resetOnSuccess) || (state?.error && resetOnError)) ref.current?.reset();
  }, [state, resetOnSuccess, resetOnError]);

  return (
    <form
      ref={ref}
      className={cx("space-y-3", className)}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={btn(variant, "sm")}>
          {pending ? pendingLabel : submitLabel}
        </button>
        {state?.error && <p role="alert" className="text-xs text-rose-700">{state.error}</p>}
        {state?.ok && <p role="status" className="text-xs text-emerald-700">{state.ok}</p>}
      </div>
    </form>
  );
}

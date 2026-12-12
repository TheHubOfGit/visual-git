import { useLayoutEffect, useRef, type ReactNode } from "react";

type ModalProps = {
  label: string;
  className: string;
  children: ReactNode;
  onClose: () => void;
};

/** Native modal dialogs make every control behind the dialog inert, including in nested pickers. */
export function Modal({ label, className, children, onClose }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-initial-focus]")?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`modal-layer ${className}`}
      aria-label={label}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        // Escape belongs only to the top dialog. Keep Tab inside the dialog even at its ends.
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
        if (event.key !== "Tab" || event.defaultPrevented) return;
        const controls = [...event.currentTarget.querySelectorAll<HTMLElement>(
          "button:enabled, input:enabled, select:enabled, textarea:enabled, a[href], summary, [tabindex='0']"
        )].filter((node) => node.tabIndex >= 0 && node.getClientRects().length);
        const start = controls.at(0);
        const end = controls.at(-1);
        if (start && end && (event.target === (event.shiftKey ? start : end) || event.target === event.currentTarget)) {
          event.preventDefault();
          (event.shiftKey ? end : start).focus();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {children}
    </dialog>
  );
}

"use client";

import { useId, useRef, useState } from "react";
import { Pencil } from "lucide-react";

import { PD_ERR, PD_INPUT, PD_LABEL } from "@/features/parent/components/courses/pdUi";

interface Props {
  label: string;
  value: string;
  onSave: (value: string) => Promise<void>;
  type?: "text" | "number" | "textarea" | "select";
  /** Choices for `select`; suggestions (any text allowed) for `text`. */
  options?: string[];
  required?: boolean;
  className?: string;
}

/**
 * A value that turns into an input when tapped. Saves on Enter or on leaving
 * the field; Escape cancels.
 */
export default function InlineField({
  label,
  value,
  onSave,
  type = "text",
  options,
  required = false,
  className = "",
}: Props) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const cancelled = useRef(false);

  function open() {
    cancelled.current = false;
    setDraft(value);
    setError("");
    setEditing(true);
  }

  async function commit(next = draft) {
    if (cancelled.current || saving) return;

    const text = next.trim();

    if (text === value) {
      setEditing(false);
      return;
    }

    if (required && !text) {
      setError(`${label} is required.`);
      return;
    }

    try {
      setSaving(true);
      setError("");
      await onSave(text);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const common = {
    id,
    autoFocus: true,
    value: draft,
    disabled: saving,
    onBlur: () => void commit(),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        cancelled.current = true;
        setEditing(false);
      } else if (e.key === "Enter" && type !== "textarea") {
        e.preventDefault();
        void commit();
      }
    },
  };

  return (
    <div className={`min-w-0 ${className}`}>
      {editing ? (
        <label htmlFor={id} className={PD_LABEL}>
          {label}
        </label>
      ) : (
        <span className={PD_LABEL}>{label}</span>
      )}

      {!editing ? (
        <button
          type="button"
          onClick={open}
          aria-label={`Edit ${label}`}
          className="group mt-1 flex min-h-[46px] w-full items-center justify-between gap-2 rounded-xl border border-transparent px-3 text-left text-sm hover:border-pd-line2 focus-visible:border-pd-brand"
        >
          <span className={`min-w-0 whitespace-pre-line break-words ${value ? "text-pd-ink" : "text-pd-ink3"}`}>
            {value || "Add"}
          </span>
          <Pencil size={14} aria-hidden="true" className="shrink-0 text-pd-ink3 group-hover:text-pd-brand" />
        </button>
      ) : type === "textarea" ? (
        <textarea
          {...common}
          rows={3}
          onChange={(e) => setDraft(e.target.value)}
          className={`${PD_INPUT} mt-1 h-auto py-3`}
        />
      ) : type === "select" ? (
        <select
          {...common}
          onChange={(e) => {
            setDraft(e.target.value);
            void commit(e.target.value);
          }}
          className={`${PD_INPUT} mt-1`}
        >
          <option value="">Not set</option>
          {options?.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <>
          <input
            {...common}
            type={type}
            inputMode={type === "number" ? "numeric" : undefined}
            list={options ? `${id}-list` : undefined}
            onChange={(e) => setDraft(e.target.value)}
            className={`${PD_INPUT} mt-1`}
          />
          {options && (
            <datalist id={`${id}-list`}>
              {options.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          )}
        </>
      )}

      {error && (
        <p role="alert" className={`${PD_ERR} mt-1`}>
          {error}
        </p>
      )}
    </div>
  );
}

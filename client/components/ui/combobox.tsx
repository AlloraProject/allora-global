"use client";

import clsx from "clsx";
import { Check, ChevronDown, X } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";

export interface ComboOption<T> {
  key: string;
  label: string;
  /** A quieter second line or trailing note: "NY", "Street · Brooklyn". */
  detail?: string;
  value: T;
}

interface ComboboxProps<T> {
  id?: string;
  ref?: Ref<HTMLInputElement>;
  /** Text of the current choice; empty when nothing is chosen. */
  value: string;
  placeholder: string;
  options: ComboOption<T>[];
  /** Called as the member types (and with "" when the field opens) so the caller can load suggestions. */
  onQuery: (query: string) => void;
  onSelect: (option: ComboOption<T>) => void;
  onClear?: () => void;
  loading?: boolean;
  disabled?: boolean;
  /** Shown in the dropdown when there is nothing to pick: why, or what to type. */
  note?: ReactNode;
  icon?: ReactNode;
  invalid?: boolean;
  describedBy?: string;
  ariaLabel?: string;
}

/** The part of a label that matches what was typed, lit up. */
function Highlighted({ text, query }: { text: string; query: string }) {
  const needle = query.trim().toLowerCase();
  const at = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent font-medium text-accent-soft">{text.slice(at, at + needle.length)}</mark>
      {text.slice(at + needle.length)}
    </>
  );
}

/**
 * Type to narrow, or pick straight from the list. Arrow keys move, Enter chooses, Escape puts
 * the previous choice back. The list opens in the browser's top layer, so it is never clipped by
 * a card and still works inside a dialog.
 */
export function Combobox<T>({ id, ref, value, placeholder, options, onQuery, onSelect, onClear, loading, disabled, note, icon, invalid, describedBy, ariaLabel }: ComboboxProps<T>) {
  const auto = useId();
  const inputId = id ?? `${auto}-input`;
  const listId = `${auto}-list`;
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  /** What is being typed; null while the field simply shows the current choice. */
  const [text, setText] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number }>({ left: 0, width: 0, top: 0, maxHeight: 320 });

  const setRefs = useCallback(
    (node: HTMLInputElement | null) => {
      input.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  const showing = open && !disabled && (options.length > 0 || Boolean(note) || Boolean(loading));

  const measure = useCallback(() => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return;
    const below = window.innerHeight - rect.bottom - 16;
    const above = rect.top - 16;
    const flip = below < 220 && above > below;
    setPlace(
      flip
        ? { left: rect.left, width: rect.width, bottom: window.innerHeight - rect.top + 6, maxHeight: Math.min(340, above) }
        : { left: rect.left, width: rect.width, top: rect.bottom + 6, maxHeight: Math.min(340, Math.max(160, below)) },
    );
  }, []);

  useLayoutEffect(() => {
    const node = list.current;
    if (!node) return;
    if (showing) {
      measure();
      if (!node.matches(":popover-open")) node.showPopover();
    } else if (node.matches(":popover-open")) {
      node.hidePopover();
    }
  }, [showing, measure]);

  useEffect(() => {
    if (!showing) return;
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [showing, measure]);

  // The list can shrink while typing; the highlight never points past its end.
  const current = options.length === 0 ? 0 : Math.min(active, options.length - 1);

  useEffect(() => {
    if (showing) document.getElementById(`${listId}-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [current, showing, listId]);

  function choose(option: ComboOption<T>) {
    onSelect(option);
    setText(null);
    setOpen(false);
  }

  function close(restore: boolean) {
    setOpen(false);
    if (restore) setText(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        onQuery(text ?? "");
        return;
      }
      if (options.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + options.length) % options.length);
    } else if (event.key === "Enter") {
      if (!open) return;
      event.preventDefault();
      const option = options[current];
      if (option) choose(option);
    } else if (event.key === "Escape") {
      if (!open) return;
      // Keep Escape from closing a surrounding dialog: it only closes the list.
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
  }

  function onBlur() {
    if (text !== null) {
      const typed = text.trim().toLowerCase();
      const exact = typed ? options.find((option) => option.label.toLowerCase() === typed) : undefined;
      if (exact) onSelect(exact);
      else if (!typed && value && onClear) onClear();
    }
    close(true);
  }

  const shown = text ?? value;
  return (
    <div ref={box} className={clsx("combo", disabled && "is-disabled")} data-invalid={invalid ? "true" : undefined}>
      {icon && <span className="shrink-0 text-fog-400">{icon}</span>}
      <input
        ref={setRefs}
        id={inputId}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={showing}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showing && options[current] ? `${listId}-${current}` : undefined}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={shown}
        placeholder={placeholder}
        onFocus={(event) => {
          event.currentTarget.select();
          setOpen(true);
          setActive(0);
          onQuery("");
        }}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
          setActive(0);
          onQuery(event.target.value);
        }}
        onClick={() => {
          if (open) return;
          setOpen(true);
          onQuery(text ?? "");
        }}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      />
      {loading && <span className="combo-spinner" aria-hidden="true" />}
      {value && onClear && !disabled && (
        <button
          type="button"
          aria-label="Clear"
          className="shrink-0 rounded-full p-1 text-fog-400 hover:bg-fog-50/[0.08] hover:text-fog-50"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            onClear();
            setText(null);
            input.current?.focus();
          }}
        >
          <X className="size-3.5" />
        </button>
      )}
      <ChevronDown className={clsx("size-4 shrink-0 text-fog-400 transition-transform duration-200", showing && "rotate-180")} aria-hidden="true" />

      <div
        ref={list}
        id={listId}
        role="listbox"
        popover="manual"
        className="combo-list"
        style={{ left: place.left, width: place.width, top: place.top ?? "auto", bottom: place.bottom ?? "auto", maxHeight: place.maxHeight }}
        onMouseDown={(event) => event.preventDefault()}
      >
        {options.map((option, index) => (
          <div
            key={option.key}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === current}
            className={clsx("combo-option", index === current && "is-active")}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(option)}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-fog-50">
                <Highlighted text={option.label} query={text ?? ""} />
              </span>
              {option.detail && <span className="block truncate text-xs text-fog-400">{option.detail}</span>}
            </span>
            {option.label === value && <Check className="size-4 shrink-0 text-accent" aria-hidden="true" />}
          </div>
        ))}
        {options.length === 0 && (
          <p className="px-3 py-2.5 text-sm text-fog-400" role="status">
            {loading ? "Searching…" : note}
          </p>
        )}
      </div>
    </div>
  );
}

"use client";

import { Suspense, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";

import { useUrlSearch } from "@/features/shared/hooks/useUrlSearch";

export interface SuggestItem {
  id: string;
  title: string;
  subtitle?: string;
  href: string;
  imageUrl?: string | null;
}

/** Used when a page does not ask for live suggestions. */
function useNoSuggestions(): SuggestItem[] {
  return [];
}

interface Props {
  /** Page that shows the results, e.g. "/parent/courses". */
  resultsPath: string;
  /** `?tab=` value on that page which shows the results. */
  resultsTab: string;
  /** True when that tab is also what the page opens without `?tab=`. */
  isDefaultTab?: boolean;
  placeholder: string;
  label: string;
  /**
   * Optional live suggestions: a hook returning matches for the typed text
   * (`enabled` is true only while the box is focused). Must be a stable
   * reference, e.g. a module-level hook.
   */
  useSuggestions?: (query: string, enabled: boolean) => SuggestItem[];
}

const WRAPPER = "relative hidden max-w-[400px] flex-1 md:block";

function SearchForm({ resultsPath, resultsTab, isDefaultTab, placeholder, label, useSuggestions }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");

  const onResults =
    pathname === resultsPath && (tab === resultsTab || (!!isDefaultTab && !tab));

  // On the results screen the list filters as you type.
  const [query, setQuery] = useUrlSearch(onResults);

  const useItems = useSuggestions ?? useNoSuggestions;
  const listId = useId();
  const wrapRef = useRef<HTMLFormElement | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const items = useItems(query, open && !onResults);
  const showList = open && !onResults && !!useSuggestions && query.trim().length > 0;

  // Close on a click outside the box.
  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  function go(href: string) {
    setOpen(false);
    setActive(-1);
    router.push(href);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!showList || items.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i <= 0 ? items.length - 1 : i - 1));
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    // Enter on a highlighted suggestion opens that course.
    if (showList && active >= 0 && items[active]) {
      go(items[active].href);
      return;
    }

    setOpen(false);

    const params = new URLSearchParams();
    if (!isDefaultTab) params.set("tab", resultsTab);
    if (query.trim()) params.set("q", query.trim());

    const qs = params.toString();
    router.push(qs ? `${resultsPath}?${qs}` : resultsPath);
  }

  return (
    <form ref={wrapRef} role="search" onSubmit={onSubmit} className={WRAPPER}>
      <button
        type="submit"
        aria-label="Search"
        className="absolute left-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-pd-ink3 hover:text-pd-brand"
      >
        <Search size={18} aria-hidden="true" />
      </button>
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        role={useSuggestions ? "combobox" : undefined}
        aria-expanded={useSuggestions ? showList : undefined}
        aria-controls={useSuggestions ? listId : undefined}
        aria-autocomplete={useSuggestions ? "list" : undefined}
        maxLength={100}
        autoComplete="off"
        placeholder={placeholder}
        aria-label={label}
        className="h-10 w-full rounded-[10px] border border-pd-line bg-pd-bg pl-[42px] pr-4 text-sm outline-none transition focus:border-pd-brand focus:bg-white focus:ring-4 focus:ring-pd-b100"
      />

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-xl border border-pd-line bg-white py-1 shadow-lg"
        >
          {items.map((item, i) => (
            <li key={item.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                // Keep focus in the input so the list does not close before the click lands.
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(item.href)}
                className={`flex w-full items-center gap-3 px-3 py-2 text-left ${
                  i === active ? "bg-pd-b50" : "hover:bg-pd-b50"
                }`}
              >
                {item.imageUrl ? (
                  // Short-lived presigned S3 URL, so next/image's allow-list does not apply.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.imageUrl}
                    alt=""
                    loading="lazy"
                    className="aspect-video w-14 shrink-0 rounded-md bg-pd-b50 object-cover"
                  />
                ) : (
                  <span className="aspect-video w-14 shrink-0 rounded-md bg-pd-b50" aria-hidden="true" />
                )}
                <span className="min-w-0">
                  <b className="block truncate text-sm font-semibold">{item.title}</b>
                  {item.subtitle && (
                    <small className="block truncate text-xs text-pd-ink3">{item.subtitle}</small>
                  )}
                </span>
              </button>
            </li>
          ))}

          {items.length === 0 && (
            <li className="px-3 py-2 text-sm text-pd-ink3">No matching courses</li>
          )}

          <li className="border-t border-pd-line">
            <button
              type="submit"
              onMouseDown={(e) => e.preventDefault()}
              className="w-full px-3 py-2 text-left text-[13px] font-semibold text-pd-brand hover:bg-pd-b50"
            >
              See all results for “{query.trim()}”
            </button>
          </li>
        </ul>
      )}
    </form>
  );
}

/** Top-bar search box shared by the Parent and Teacher dashboards. */
export default function NavbarSearch(props: Props) {
  return (
    <Suspense fallback={<div className={WRAPPER} />}>
      <SearchForm {...props} />
    </Suspense>
  );
}

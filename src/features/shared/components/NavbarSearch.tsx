"use client";

import { Suspense, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";

import { useUrlSearch } from "@/features/shared/hooks/useUrlSearch";

interface Props {
  /** Page that shows the results, e.g. "/parent/courses". */
  resultsPath: string;
  /** `?tab=` value on that page which shows the results. */
  resultsTab: string;
  /** True when that tab is also what the page opens without `?tab=`. */
  isDefaultTab?: boolean;
  placeholder: string;
  label: string;
}

const WRAPPER = "relative hidden max-w-[400px] flex-1 md:block";

function SearchForm({ resultsPath, resultsTab, isDefaultTab, placeholder, label }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");

  const onResults =
    pathname === resultsPath && (tab === resultsTab || (!!isDefaultTab && !tab));

  // On the results screen the list filters as you type.
  const [query, setQuery] = useUrlSearch(onResults);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const params = new URLSearchParams();
    if (!isDefaultTab) params.set("tab", resultsTab);
    if (query.trim()) params.set("q", query.trim());

    const qs = params.toString();
    router.push(qs ? `${resultsPath}?${qs}` : resultsPath);
  }

  return (
    <form role="search" onSubmit={onSubmit} className={WRAPPER}>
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
        onChange={(e) => setQuery(e.target.value)}
        maxLength={100}
        autoComplete="off"
        placeholder={placeholder}
        aria-label={label}
        className="h-10 w-full rounded-[10px] border border-pd-line bg-pd-bg pl-[42px] pr-4 text-sm outline-none transition focus:border-pd-brand focus:bg-white focus:ring-4 focus:ring-pd-b100"
      />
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

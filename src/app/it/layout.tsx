import StaffShell from "@/features/shared/components/layout/StaffShell";

/**
 * Shared IT chrome (top bar + sidebar / bottom bar). Every page under `/it`
 * renders inside it, so pages supply content only. Route protection stays in
 * `middleware.ts` and each page's own `requireIt()`.
 */
export default function ItLayout({ children }: { children: React.ReactNode }) {
  return <StaffShell role="it">{children}</StaffShell>;
}

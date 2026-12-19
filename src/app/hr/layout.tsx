import StaffShell from "@/features/shared/components/layout/StaffShell";

/**
 * Shared HR chrome (top bar + sidebar / bottom bar). Every page under `/hr`
 * renders inside it, so pages supply content only. Route protection stays in
 * `middleware.ts` and each page's own `requireHr()`.
 */
export default function HrLayout({ children }: { children: React.ReactNode }) {
  return <StaffShell role="hr">{children}</StaffShell>;
}

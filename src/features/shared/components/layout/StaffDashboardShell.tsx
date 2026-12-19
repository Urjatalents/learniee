import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { ADMIN_CARD, adminTag } from "@/features/admin/components/ui/adminStyles";
import { AdminHead, AdminStack } from "@/features/admin/components/ui/design";

interface StaffDashboardCard {
  title: string;
  description: string;
  /** When set, the card links there; otherwise it is a "coming soon" placeholder. */
  href?: string;
}

interface StaffDashboardShellProps {
  heading: string;
  subheading: string;
  welcomeName: string;
  cards: StaffDashboardCard[];
}

/**
 * Landing page for an internal staff role (HR, IT): a welcome, then one card
 * per area. Cards with a link are live; the rest are honest "coming soon"
 * placeholders rather than fake data. Rendered inside `StaffShell`.
 */
export default function StaffDashboardShell({
  heading,
  subheading,
  welcomeName,
  cards,
}: StaffDashboardShellProps) {
  return (
    <AdminStack>
      <AdminHead title={heading} description={`Welcome, ${welcomeName}. ${subheading}`} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) =>
          card.href ? (
            <Link
              key={card.title}
              href={card.href}
              className={`${ADMIN_CARD} group flex flex-col gap-1.5 p-5 transition-colors hover:border-pd-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pd-brand`}
            >
              <h2 className="flex items-center justify-between font-heading text-[19px] font-semibold">
                {card.title}
                <ArrowRight
                  size={18}
                  aria-hidden="true"
                  className="text-pd-ink3 transition-transform group-hover:translate-x-0.5 group-hover:text-pd-brand"
                />
              </h2>
              <p className="text-pd-ink3">{card.description}</p>
            </Link>
          ) : (
            <div key={card.title} className="flex flex-col gap-1.5 rounded-2xl border border-dashed border-pd-line2 bg-white p-5">
              <h2 className="flex items-center justify-between gap-2 font-heading text-[19px] font-semibold">
                {card.title}
                <span className={adminTag("gray")}>Coming soon</span>
              </h2>
              <p className="text-pd-ink3">{card.description}</p>
            </div>
          ),
        )}
      </div>
    </AdminStack>
  );
}

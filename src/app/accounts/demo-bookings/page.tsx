import { redirect } from "next/navigation";

import { requireAdminOrAccounts } from "@/lib/verifyAdmin";
import { getDemoBookingRows } from "@/features/accounts/server/export.service";
import DemoBookingsPanel from "@/features/accounts/components/DemoBookingsPanel";
import { AccountsPage, AccountsPageHeader } from "@/features/accounts/components/ui/accountsUi";

export default async function AccountsDemoBookingsPage() {
  const auth = await requireAdminOrAccounts();
  if (!auth) {
    redirect("/login");
  }

  const rows = await getDemoBookingRows();

  return (
    <AccountsPage>
      <AccountsPageHeader
        crumbs={[{ label: "Accounts", href: "/accounts" }, { label: "Demo Bookings" }]}
        title="Demo bookings"
        description="Paid trial classes and their Razorpay references."
      />
      <DemoBookingsPanel rows={rows} />
    </AccountsPage>
  );
}

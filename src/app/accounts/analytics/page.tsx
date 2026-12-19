import { redirect } from "next/navigation";

import { requireAdminOrAccounts } from "@/lib/verifyAdmin";
import AccountsAnalyticsPanel from "@/features/accounts/components/AccountsAnalyticsPanel";
import { AccountsPage, AccountsPageHeader } from "@/features/accounts/components/ui/accountsUi";

export default async function AccountsAnalyticsPage() {
  const auth = await requireAdminOrAccounts();
  if (!auth) {
    redirect("/login");
  }

  return (
    <AccountsPage>
      <AccountsPageHeader
        crumbs={[{ label: "Accounts", href: "/accounts" }, { label: "Analytics" }]}
        title="Analytics"
        description="Revenue, expense and payout status for the period you choose."
      />
      <AccountsAnalyticsPanel />
    </AccountsPage>
  );
}

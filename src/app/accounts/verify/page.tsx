import { redirect } from "next/navigation";

import { requireAdminOrAccounts } from "@/lib/verifyAdmin";
import VerifyPayoutsView from "@/features/accounts/components/VerifyPayoutsView";
import { AccountsPage, AccountsPageHeader } from "@/features/accounts/components/ui/accountsUi";

export default async function AccountsVerifyPage() {
  const auth = await requireAdminOrAccounts();
  if (!auth) {
    redirect("/login");
  }

  return (
    <AccountsPage>
      <AccountsPageHeader
        crumbs={[{ label: "Accounts", href: "/accounts" }, { label: "Verify Payouts" }]}
        title="Verify payouts"
        description="Approve or reject completed cycles before the teacher joins the payment queue."
      />
      <VerifyPayoutsView />
    </AccountsPage>
  );
}

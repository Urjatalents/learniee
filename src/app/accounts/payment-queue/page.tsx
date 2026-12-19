import { redirect } from "next/navigation";

import { requireAdminOrAccounts } from "@/lib/verifyAdmin";
import PaymentQueuePanel from "@/features/accounts/components/PaymentQueuePanel";
import { AccountsPage, AccountsPageHeader } from "@/features/accounts/components/ui/accountsUi";

export default async function AccountsPaymentQueuePage() {
  const auth = await requireAdminOrAccounts();
  if (!auth) {
    redirect("/login");
  }

  return (
    <AccountsPage>
      <AccountsPageHeader
        crumbs={[{ label: "Accounts", href: "/accounts" }, { label: "Payment Queue" }]}
        title="Payment queue"
        description="Teachers with approved cycles waiting to be paid."
      />
      <PaymentQueuePanel />
    </AccountsPage>
  );
}

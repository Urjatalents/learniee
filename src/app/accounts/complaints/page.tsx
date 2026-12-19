import { redirect } from "next/navigation";

import { requireAdminOrAccounts } from "@/lib/verifyAdmin";
import AccountsComplaintsBoard from "@/features/accounts/components/AccountsComplaintsBoard";
import { AccountsPage, AccountsPageHeader } from "@/features/accounts/components/ui/accountsUi";

/** Accounts complaints only. The API scopes by the verified role too. */
export default async function AccountsComplaintsPage() {
  const auth = await requireAdminOrAccounts();
  if (!auth) {
    redirect("/login");
  }

  return (
    <AccountsPage>
      <AccountsPageHeader
        crumbs={[{ label: "Accounts", href: "/accounts" }, { label: "Complaints" }]}
        title="Accounts complaints"
        description="Payment and billing complaints, scoped to the Accounts department."
      />
      <AccountsComplaintsBoard apiBase="/api/staff/complaints" />
    </AccountsPage>
  );
}

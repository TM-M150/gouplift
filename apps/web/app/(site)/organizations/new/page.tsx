import type { Metadata } from "next";
import { NewOrganization } from "@/components/web/organization/new-organization";

export const metadata: Metadata = {
  title: "Create an organization",
};

export default function NewOrganizationPage() {
  return (
    <div className="mx-auto min-h-screen w-full max-w-5xl px-4 pt-24 pb-16 sm:px-6">
      <div className="mb-8 space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          Create an organization
        </h1>
        <p className="max-w-2xl text-base text-pretty text-muted-foreground">
          Register your charity, church, school or group to raise money under
          its name. We check every organization before it can be paid, and you
          can start your page while you wait.
        </p>
      </div>

      <NewOrganization />
    </div>
  );
}

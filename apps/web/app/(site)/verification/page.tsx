import type { Metadata } from "next";
import { VerificationCenter } from "@/components/web/kyc/verification-center";

export const metadata: Metadata = {
  title: "Verify your identity",
};

export default function VerificationPage() {
  return (
    <div className="mx-auto min-h-screen w-full max-w-5xl px-4 pt-24 pb-16">
      <div className="mb-8 space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          Verify your identity
        </h1>
        <p className="max-w-2xl text-base text-pretty text-muted-foreground">
          We check everyone who receives money through GoUplift. You can raise
          funds while you wait, but nothing can be paid out to you until you are
          verified.
        </p>
      </div>

      <VerificationCenter />
    </div>
  );
}

import FundraiserForm from "@/components/web/fundraiser/fundraiser-form";

export default function CreateFundraiserPage() {
  return (
    <div className="mx-auto min-h-screen w-full max-w-5xl px-4 pt-24 pb-16 sm:px-6">
      <div className="mb-6 space-y-2 sm:mb-8">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          Start a fundraiser
        </h1>
        <p className="text-base text-pretty text-muted-foreground">
          Tell your story, set a goal, and start raising support.
        </p>
      </div>

      <FundraiserForm />
    </div>
  );
}

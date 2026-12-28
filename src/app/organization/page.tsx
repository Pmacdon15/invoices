import { OrganizationProfile } from "@clerk/nextjs";
import { dark } from "@clerk/themes";

// The organization switcher's "Manage" opens this page instead of a modal.
// On a phone the switcher lives inside the mobile menu sheet, and Clerk's
// modal opened from there was dismissed together with the sheet, so Manage
// closed instead of opening. Hash routing keeps this a single static page.
export default function OrganizationPage() {
  return (
    <div className="container mx-auto py-8 px-4">
      <h1 className="text-3xl font-bold tracking-tight mb-6">
        Manage organization
      </h1>
      <div className="flex justify-center">
        <OrganizationProfile routing="hash" appearance={{ theme: dark }} />
      </div>
    </div>
  );
}

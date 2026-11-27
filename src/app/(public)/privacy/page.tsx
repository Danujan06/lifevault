import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy" };
export const dynamic = "force-static";

/** Public privacy notice (required by Google's OAuth consent screen). */
export default function PrivacyPage() {
  return (
    <main className="pt-safe pb-safe mx-auto max-w-2xl space-y-4 px-6 py-10 text-sm leading-6">
      <h1 className="text-2xl font-semibold">LifeVault privacy policy</h1>
      <p>
        LifeVault is a private, single-user app. Only its owner&apos;s Google account can sign in. It is not offered to
        the public.
      </p>
      <h2 className="pt-2 text-base font-semibold">What Google data it uses</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Sign-in: your email address and name, only to check that you are the owner. Nothing else is stored.</li>
        <li>
          Google Drive (<code>drive.file</code> scope): only the spreadsheet and files LifeVault itself creates. It cannot
          see any other file in your Drive.
        </li>
      </ul>
      <h2 className="pt-2 text-base font-semibold">How it is protected</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Sensitive values and files are encrypted before they are stored.</li>
        <li>No data is sold, shared, used for advertising or sent to third parties.</li>
        <li>No analytics or tracking.</li>
      </ul>
      <h2 className="pt-2 text-base font-semibold">Removing access</h2>
      <p>
        You can revoke LifeVault&apos;s access at any time at{" "}
        <a className="underline" href="https://myaccount.google.com/permissions">
          myaccount.google.com/permissions
        </a>
        . Deleting the LifeVault folder in your Drive deletes all of its data.
      </p>
      <p>
        <Link className="underline" href="/login">
          Back to LifeVault
        </Link>
      </p>
    </main>
  );
}

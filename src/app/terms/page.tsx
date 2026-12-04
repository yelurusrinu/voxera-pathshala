import type { Metadata } from "next";
import { LegalPage } from "@/components/site/SiteChrome";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms" updated="4 December 2026">
      <p>By making an account you agree to these simple rules. If you are under 18, a parent or guardian should agree with you.</p>
      <h2>What this is</h2>
      <p>Voxera Pathshala is a study helper. It lets you read NCERT textbooks and have them read and explained to you by a voice tutor. NCERT textbooks belong to NCERT. We do not own them.</p>
      <h2>Please do</h2>
      <ul>
        <li>Keep your password to yourself and give correct details.</li>
        <li>Upload only PDFs you are allowed to use.</li>
        <li>Check important answers in your textbook or with your teacher.</li>
      </ul>
      <h2>Please do not</h2>
      <ul>
        <li>Try to break the app, overload it, or get past the daily limits.</li>
        <li>Use it to share anything harmful or unlawful.</li>
      </ul>
      <h2>Good to know</h2>
      <ul>
        <li>The tutor is an AI. It can make mistakes, so use it to learn and not as the final word.</li>
        <li>There are daily limits on voice, lessons and uploads so everyone gets a turn.</li>
        <li>We may change or stop parts of the app. You can delete your account at any time from the Account page.</li>
      </ul>
      <h2>Questions</h2>
      <p>Write to us at <a href="mailto:support@voxera.app">support@voxera.app</a>.</p>
    </LegalPage>
  );
}

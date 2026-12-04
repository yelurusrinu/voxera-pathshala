import type { Metadata } from "next";
import { LegalPage } from "@/components/site/SiteChrome";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="4 December 2026">
      <p>This page says in plain words what Voxera Pathshala keeps about you, why, and what you can do about it. If you are under 18, please read it with a parent or guardian.</p>
      <h2>What we keep</h2>
      <ul>
        <li>Your account: name, email, class, medium, and a password that is stored scrambled, so we cannot read it. If you sign in with Google, we keep your Google account id instead.</li>
        <li>Your study progress: where you stopped in each book, saved lines, notes, quiz results and listening time.</li>
        <li>PDFs you upload. They are private to you.</li>
        <li>Daily usage counts, for example how many voice sessions you started today, so we can keep daily limits fair.</li>
      </ul>
      <h2>Voice and AI</h2>
      <p>When you talk to your tutor, your voice and the part of the book being discussed are sent to the voice engine you chose in Settings so it can answer. We do not keep your recordings. Google Gemini is used only if the app has been set up with it. These services follow their own privacy rules.</p>
      <h2>What we do not do</h2>
      <ul>
        <li>We do not sell your data and we do not show ads.</li>
        <li>We do not show your notes, uploads or progress to other students.</li>
      </ul>
      <h2>Your choices</h2>
      <ul>
        <li>Change your name, class and medium on the Account page.</li>
        <li>Delete an uploaded book from your shelf at any time.</li>
        <li>Delete your account on the Account page. This removes your account, progress, notes and uploads.</li>
      </ul>
      <h2>Questions</h2>
      <p>Write to us at <a href="mailto:privacy@voxera.app">privacy@voxera.app</a>.</p>
    </LegalPage>
  );
}

import type { Metadata } from "next";

export const metadata: Metadata = { title: "SB privacy policy" };

export default function Privacy() {
  return (
    <main className="legal">
      <h1>SB privacy policy</h1>
      <p className="muted">Last updated January 2, 2027</p>
      <p>SB is a private notes app used only by its owner. It is not offered to the public, has no ads and no tracking, and never sells data.</p>

      <h2>What SB reads from Google</h2>
      <p>When the owner connects a Google account, SB can read:</p>
      <ul>
        <li>Google Calendar: events for the next 14 days, and for the day the owner is adding something to. SB adds an event only when the owner taps Add or Hold, and can remove only events it added.</li>
        <li>Gmail: sender, subject and a short preview of inbox messages from the last 7 days. For accounts where the owner turns it on, whole emails, opened only to answer a question.</li>
        <li>Google Drive: the files the owner can open there. They are opened only to answer a question.</li>
        <li>The account&apos;s email address, to show which account is connected.</li>
      </ul>
      <p>SB can create documents in Google Drive and change the ones it created, each time only after the owner approves the text. It cannot send email, or change or delete anything else in Google.</p>

      <h2>How it is used</h2>
      <p>Only to show the owner&apos;s schedule and email in SB, to answer the owner&apos;s questions, to prepare a morning summary, to check whether the people the owner emailed in the last two weeks wrote back (names, subjects and dates only), to point out up to three things a day worth noticing, and to turn an email into a to-do when the owner asks.</p>

      <h2>Where it goes</h2>
      <ul>
        <li>The latest schedule and email previews are kept on the owner&apos;s own devices.</li>
        <li>Files from Google Drive and whole emails are not stored by SB.</li>
        <li>Google sign-in access, notes and to-dos are stored encrypted in a private database hosted by Neon. The app runs on Vercel.</li>
        <li>When the owner asks SB a question or saves a note, and once a day to look for things worth pointing out, the text needed is sent to Anthropic&apos;s Claude API to produce the answer.</li>
        <li>A picture the owner adds to a note is sent to Claude to read its text. SB keeps the text, not the picture.</li>
        <li>The owner can let a work assistant read work notes and to-dos and, if turned on, add and change them. Nothing from Google is included in that.</li>
        <li>If the morning summary is on, it is sent encrypted through the phone maker&apos;s or browser&apos;s notification service.</li>
      </ul>
      <p>Google data is shared with no one else, and is not used for advertising or to train general AI models.</p>
      <p>
        SB&apos;s use of information received from Google APIs adheres to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.
      </p>

      <h2>Removing access</h2>
      <p>
        Disconnecting an account in SB&apos;s settings deletes its stored sign-in and cancels SB&apos;s access. Access can also be removed in{" "}
        <a href="https://myaccount.google.com/connections">Google account settings</a>. Notes and to-dos can be deleted in SB at any time.
      </p>

      <h2>Contact</h2>
      <p>Use the support email shown on Google&apos;s sign-in screen for SB.</p>
    </main>
  );
}

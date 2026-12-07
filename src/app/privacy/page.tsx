import type { Metadata } from "next";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { SITE } from "@/lib/config/site";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "LLMCostLens has no server, no accounts and no analytics. How keys, settings and requests are handled.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Privacy"
        title="No server, no accounts, no tracking"
        lead="Everything runs in your browser. Last updated 6 December 2026."
      />
      <div className="container-page py-14">
        <article className="prose-page">
          <h2>What {SITE.name} is</h2>
          <p>
            {SITE.name} is a static website: HTML, CSS, JavaScript and one JSON data file served to
            your browser. There is no {SITE.name} application server, database, account system or
            analytics, so there is nowhere for us to receive or store anything about you.
          </p>

          <h2>Requests your browser makes</h2>
          <ul>
            <li>
              <strong>This site</strong>: pages and the daily rankings snapshot (
              <code>/data/rankings.json</code>), plus the Vercel AI Gateway snapshots (
              <code>/data/vercel-labs.json</code>, <code>/data/vercel-models.json</code>) on the
              Sources page. Those are copied here when the data refreshes, so your browser never
              contacts vercel.com.
            </li>
            <li>
              <strong>openrouter.ai</strong>: the public model list and prices, looked up live once
              per browser session (no key) and kept only in memory and sessionStorage. With an
              OpenRouter key saved, also the rankings Data API, authenticated with your key.
            </li>
            <li>
              <strong>Your chosen AI provider</strong> (Anthropic, OpenAI, Google Gemini, OpenRouter
              or a local Ollama), only when you ask the analyst a question. It receives a numeric
              summary of the public rankings and your question. Its own privacy policy applies.
            </li>
          </ul>
          <p>The Content Security Policy blocks connections to any other host.</p>

          <h2>My usage (your own spend)</h2>
          <ul>
            <li>
              A usage file you add on the My usage page is read and analysed inside your browser
              tab. It is never uploaded, sent anywhere or stored; closing or reloading the tab
              clears it.
            </li>
            <li>
              The optional key check sends the key you type to <strong>openrouter.ai</strong> only,
              once, to read that key&rsquo;s own spend totals. It is not saved, and the field clears
              after each check.
            </li>
            <li>
              The optional activity import sends the management key you type to{" "}
              <strong>openrouter.ai</strong> only, once, to read your account&rsquo;s last 30 days
              of usage. The key is not saved and the field clears straight away; the activity is
              analysed in your tab like a file.
            </li>
            <li>
              If you type a monthly budget, that one number is kept in your browser&rsquo;s local
              storage so the burn-down survives a reload. Clearing site data removes it.
            </li>
            <li>
              &ldquo;Download summary&rdquo; builds a file of totals in your browser and saves it to
              your device; nothing is sent.
            </li>
          </ul>

          <h2>Your keys</h2>
          <ul>
            <li>
              Keys are encrypted with AES-GCM. The encryption key is a non-extractable Web Crypto
              key kept in this browser&rsquo;s IndexedDB; the ciphertext is in localStorage.
            </li>
            <li>
              A key is decrypted only for the request that needs it and is sent only to its own
              provider.
            </li>
            <li>
              Remove one key or all keys at any time in Settings. Removing all destroys the device
              key.
            </li>
          </ul>

          <h2>Settings on this device</h2>
          <p>
            Preferences (date window, merge toggle, prompt share, scene quality, refresh interval,
            theme) and a count of today&rsquo;s live-data requests are kept in localStorage. Clear
            your browser&rsquo;s site data to delete them.
          </p>

          <h2>Contact</h2>
          <p>
            Questions or concerns: open an issue at{" "}
            <a href={SITE.issuesUrl} target="_blank" rel="noreferrer">
              {SITE.issuesUrl.replace("https://", "")}
            </a>
            .
          </p>
        </article>
      </div>
    </PageShell>
  );
}

import { Coffee, ExternalLink, HandHeart, Heart, ShieldAlert, Star, Wallet } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { CopyButton } from "@/components/ui/CopyButton";
import { SITE } from "@/lib/config/site";
import { SUPPORT, supportLinks, type SupportLink } from "@/lib/support";
import { qrSvg } from "@/lib/support/qr";

export const metadata: Metadata = {
  title: "Support the project",
  description:
    "LLMCostLens is free and open source. Donations help with hosting and development: GitHub Sponsors, Ko-fi, Buy Me a Coffee, Bitcoin and Ethereum.",
  alternates: { canonical: "/support" },
};

const ICONS: Record<SupportLink["id"], typeof Heart> = {
  githubSponsors: Heart,
  kofi: Coffee,
  buyMeACoffee: Coffee,
};

const TONES: Record<SupportLink["id"], string> = {
  githubSponsors: "btn-accent",
  kofi: "btn-outline",
  buyMeACoffee: "btn-outline",
};

async function Address({ name, value, note }: { name: string; value: string; note: string }) {
  // Rendered at build time: the QR code is static SVG, no network or script.
  // Safety: the HTML below comes only from the `qrcode` library encoding the constant addresses
  // in src/lib/support.ts. Keep `value` a build-time constant; never pass user input here.
  const svg = await qrSvg(value);
  return (
    <div className="panel flex flex-col gap-5 p-5 sm:flex-row">
      <div
        role="img"
        aria-label={`QR code for the ${name} address`}
        className="size-40 shrink-0 overflow-hidden rounded-xs bg-[#ffffff] p-1 [&_svg]:size-full"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className="min-w-0 space-y-2">
        <h3 className="flex items-center gap-2 text-lg">
          <Wallet aria-hidden className="size-5 text-cyan" />
          {name}
        </h3>
        <p className="font-mono text-sm break-all text-ink" translate="no">
          {value}
        </p>
        <p className="text-sm text-muted">{note}</p>
        <CopyButton value={value} label={`${name} address`} />
      </div>
    </div>
  );
}

export default function SupportPage() {
  const links = supportLinks();
  const domain = new URL(SITE.url).host;
  return (
    <PageShell>
      <PageHeader
        eyebrow="Support"
        title={
          <>
            Keep LLMCostLens <span className="bg-accent px-1.5 text-accent-ink">free</span>
          </>
        }
        lead="LLMCostLens is free and open source. You bring your own keys, so there is nothing to buy and nothing to unlock. If it helps your work, a donation helps pay for hosting and keeps development going. Thank you, and no pressure."
      >
        <div className="mt-8 flex flex-wrap gap-3">
          {links.map((link) => {
            const Icon = ICONS[link.id];
            return (
              <a
                key={link.id}
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className={`${TONES[link.id]} btn-lg`}
              >
                <Icon aria-hidden className="size-5" />
                {link.label}
                <ExternalLink aria-hidden className="size-4" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            );
          })}
        </div>
      </PageHeader>

      <div className="container-page grid gap-10 py-14 [overflow-wrap:anywhere] lg:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <section aria-labelledby="crypto-title" className="space-y-4">
          <h2 id="crypto-title" className="text-2xl">
            Crypto
          </h2>
          <p
            role="note"
            className="flex items-start gap-2 rounded-sm border border-warn/40 bg-warn-soft p-4 text-sm text-ink"
          >
            <ShieldAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-warn" />
            <span>
              Only send to the addresses shown on the official site ({domain}) or the official
              GitHub repository ({SITE.repoUrl.replace("https://", "")}). Forks may change them.
            </span>
          </p>
          <Address
            name="Bitcoin (BTC)"
            value={SUPPORT.btc}
            note="Native SegWit (bc1) address. Send Bitcoin only."
          />
          <Address
            name="Ethereum (ETH)"
            value={SUPPORT.eth}
            note="Send on Ethereum mainnet only. Tokens sent on other networks may be lost."
          />
        </section>

        <section aria-labelledby="help-title" className="panel h-fit p-6">
          <h2 id="help-title" className="text-2xl">
            Other ways to help
          </h2>
          <ul className="mt-4 space-y-3 text-[15px]">
            <li>
              <a
                href={SITE.repoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 font-semibold"
              >
                <Star aria-hidden className="size-4 fill-accent text-accent-text" /> Star the
                repository
              </a>{" "}
              so others can find it.
            </li>
            <li>
              <a href={SITE.newIssueUrl} target="_blank" rel="noreferrer" className="font-semibold">
                Report a bug or suggest a feature
              </a>
              .
            </li>
            <li>Suggest company mappings and model-family rules for new releases.</li>
            <li>Share LLMCostLens with someone who tracks AI spend.</li>
          </ul>
          <p className="mt-6 flex items-center gap-2 border-t border-line/20 pt-4 text-sm text-muted">
            <HandHeart aria-hidden className="size-4 text-flare" /> Developed by {SITE.developer}.
          </p>
        </section>
      </div>
    </PageShell>
  );
}

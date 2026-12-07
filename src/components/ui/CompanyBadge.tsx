import { companyLabel, companyMonogram } from "@/lib/data/companies";
import { companyColor } from "@/lib/viz/palette";

/**
 * A company's monogram on its chart colour: our own lettering, not the company's logo. Decorative
 * (the company or model name always sits next to it), so it is hidden from assistive tech. Drawn
 * as SVG so it can also be embedded in chart SVGs and exports.
 */
export function CompanyBadge({
  companyId,
  size = 18,
  className,
}: {
  companyId: string;
  size?: number;
  className?: string;
}) {
  const text = companyMonogram(companyId);
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 20 20"
      className={`inline-block shrink-0 align-[-0.2em] ${className ?? ""}`}
      data-testid="company-badge"
      data-company={companyId}
    >
      <title>{companyLabel(companyId)}</title>
      <rect width="20" height="20" rx="3" fill={companyColor(companyId)} />
      <text
        x="10"
        y="14.2"
        textAnchor="middle"
        fontSize={text.length > 1 ? 9 : 12}
        fontWeight={700}
        fontFamily="var(--font-sans)"
        fill="#ffffff"
        stroke="#0b0d10"
        strokeWidth={0.6}
        paintOrder="stroke"
      >
        {text}
      </text>
    </svg>
  );
}

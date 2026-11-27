/**
 * The one figure a screen is about (grand total, amount due), set apart by size and weight only
 * (DESIGN.md: neutral, no highlight colour). Renders a <dt>/<dd> pair, so it goes inside a <dl>.
 */
export function KeyFigure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-border pt-2">
      <dt className="font-semibold">{label}</dt>
      <dd>
        <span className="tabular text-lg font-semibold">{value}</span>
      </dd>
    </div>
  );
}

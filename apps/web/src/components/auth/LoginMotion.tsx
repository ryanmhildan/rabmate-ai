import {
  Building2,
  Calculator,
  ClipboardList,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  HardHat,
  Receipt,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import {
  forwardRef,
  type CSSProperties,
  type InputHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Input } from "@/components/ui/Field";

/** A block that rises in while a grey bar slides off it, once on first paint. */
export function BoxReveal({
  children,
  full = false,
  className = "",
}: {
  children: ReactNode;
  /** Take the row's width (inputs, buttons) instead of the content's. */
  full?: boolean;
  className?: string;
}) {
  return (
    <div className={`login-reveal relative ${full ? "w-full" : "w-fit"} ${className}`}>
      <div className="login-reveal-content">{children}</div>
      <span
        aria-hidden
        className="login-reveal-box pointer-events-none absolute inset-x-0 top-1 bottom-1 z-20 rounded-sm bg-neutral-200 dark:bg-neutral-800"
      />
    </div>
  );
}

/** Hover line under the login buttons. */
export function BottomGradient() {
  return (
    <>
      <span className="absolute inset-x-0 -bottom-px block h-px w-full bg-gradient-to-r from-transparent via-foreground/60 to-transparent opacity-0 transition duration-500 group-hover/btn:opacity-100" />
      <span className="absolute inset-x-10 -bottom-px mx-auto block h-px w-1/2 bg-gradient-to-r from-transparent via-foreground to-transparent opacity-0 blur-sm transition duration-500 group-hover/btn:opacity-100" />
    </>
  );
}

/** Input whose 2px frame lights up around the pointer. `trailing` sits inside the right edge. */
export const GlowInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { trailing?: ReactNode }
>(function GlowInput({ trailing, className = "", ...props }, ref) {
  function follow(event: MouseEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--glow-x", `${event.clientX - box.left}px`);
    event.currentTarget.style.setProperty("--glow-y", `${event.clientY - box.top}px`);
  }
  return (
    <div onMouseMove={follow} className="login-glow group/input relative rounded-lg p-0.5">
      <Input
        ref={ref}
        className={`border-transparent! bg-neutral-50! shadow-[0_2px_3px_-1px_rgb(0_0_0/0.1),0_1px_0_0_rgb(25_28_33/0.02),0_0_0_1px_rgb(25_28_33/0.08)]! transition duration-300 group-hover/input:shadow-none! sm:h-10! dark:bg-zinc-800! dark:shadow-[0_0_1px_1px_#404040]! ${className}`}
        {...props}
      />
      {trailing}
    </div>
  );
});

type Orbiter = {
  label: string;
  icon: LucideIcon;
  /** Tailwind colour classes: a tile (bg + white glyph) for the big ones, a glyph colour for the small. */
  color: string;
  tile?: boolean;
  radius: number;
  delay: number;
  reverse?: boolean;
};

// Same rings, sizes and phases as the reference layout; the icons are what a RABmate project
// goes through. Big tiles are the five documents; small glyphs are the work behind them.
const ORBITERS: Orbiter[] = [
  { label: "Hitung RAB", icon: Calculator, color: "text-orange-500", radius: 100, delay: 20 },
  { label: "Pembayaran", icon: Wallet, color: "text-sky-500", radius: 100, delay: 10 },
  { label: "RAB", icon: FileSpreadsheet, color: "bg-emerald-600", tile: true, radius: 210, delay: 10 },
  { label: "Penawaran", icon: FileText, color: "bg-blue-600", tile: true, radius: 210, delay: 20 },
  { label: "Proyek", icon: HardHat, color: "text-amber-500", radius: 150, delay: 20, reverse: true },
  { label: "Klien", icon: Building2, color: "text-violet-500", radius: 150, delay: 10, reverse: true },
  { label: "SPK", icon: ClipboardList, color: "bg-amber-500", tile: true, radius: 270, delay: 10, reverse: true },
  { label: "BAST", icon: FileCheck2, color: "bg-teal-600", tile: true, radius: 270, delay: 60, reverse: true },
  { label: "Invoice", icon: Receipt, color: "bg-rose-600", tile: true, radius: 320, delay: 20 },
];

const RIPPLES = 11;

/** Brand panel: product name ringed by what a project goes through, over pulsing ripples. */
export function DocumentOrbit() {
  return (
    <div aria-hidden className="absolute inset-0">
      <div className="login-ripple absolute inset-0 flex items-center justify-center bg-neutral-50 dark:bg-white/5">
        {Array.from({ length: RIPPLES }, (_, i) => (
          <span
            key={i}
            className="login-ripple-ring absolute top-1/2 left-1/2 rounded-full border border-[#e0e4eb] dark:border-neutral-500"
            style={{
              width: 210 + i * 70,
              height: 210 + i * 70,
              opacity: 0.24 - i * 0.03,
              animationDelay: `${i * 0.06}s`,
              borderStyle: i === RIPPLES - 1 ? "dashed" : "solid",
            }}
          />
        ))}
      </div>

      <div className="relative flex size-full items-center justify-center overflow-hidden">
        <span className="pointer-events-none bg-gradient-to-b from-black to-gray-300/80 bg-clip-text text-center text-7xl leading-none font-semibold whitespace-pre-wrap text-transparent dark:from-white dark:to-slate-900/10">
          RABmate AI
        </span>

        {ORBITERS.map(({ label, icon: Icon, color, tile, radius, delay, reverse }) => {
          const size = tile ? 50 : 30;
          return (
            <span
              key={label}
              title={label}
              className="login-orbit absolute top-1/2 left-1/2 flex items-center justify-center rounded-full dark:bg-white/10"
              style={
                {
                  width: size,
                  height: size,
                  margin: -size / 2,
                  "--radius": `${radius}px`,
                  animationDelay: `-${delay}s`,
                  animationDirection: reverse ? "reverse" : "normal",
                } as CSSProperties
              }
            >
              {tile ? (
                <span className={`grid size-[42px] place-items-center rounded-lg text-white shadow-sm ${color}`}>
                  <Icon className="size-6" strokeWidth={2} />
                </span>
              ) : (
                <Icon className={`size-[26px] ${color}`} strokeWidth={2} />
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function Logo({ dark = false, size = "md" }: { dark?: boolean; size?: "md" | "lg" }) {
  const lg = size === "lg";
  return (
    <span className="inline-flex items-center gap-2">
      <svg viewBox="0 0 32 32" className={lg ? "h-11 w-11" : "h-7 w-7"} aria-hidden>
        <circle cx="14" cy="13" r="9.5" fill="none" stroke={dark ? "#5FA4F2" : "#1769D2"} strokeWidth="3.2" />
        <circle cx="14" cy="11" r="3" fill={dark ? "#fff" : "#1769D2"} />
        <path d="M8.5 18.5c1.2-2.6 3.3-3.8 5.5-3.8s4.3 1.2 5.5 3.8" fill={dark ? "#fff" : "#1769D2"} />
        <path d="m21 20 6.5 6.5" stroke={dark ? "#5FA4F2" : "#1769D2"} strokeWidth="3.4" strokeLinecap="round" />
      </svg>
      <span className={`${lg ? "text-3xl" : "text-xl"} font-bold tracking-tight ${dark ? "text-white" : "text-navy"}`}>FindIt</span>
    </span>
  );
}

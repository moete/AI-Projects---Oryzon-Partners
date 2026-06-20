const OryzonLogo: React.FC<{ size?: "sm" | "md" | "lg" }> = ({ size = "md" }) => {
  const sizes = {
    sm: { logoWidth: 34, wordmarkWidth: 108, gap: "gap-2.5" },
    md: { logoWidth: 48, wordmarkWidth: 146, gap: "gap-3.5" },
    lg: { logoWidth: 66, wordmarkWidth: 196, gap: "gap-5" },
  } as const;
  const s = sizes[size];

  return (
    <div className={`flex items-center ${s.gap}`}>
      <img
        src="/brand-logo.png"
        alt="Brand mark"
        width={s.logoWidth}
        height={s.logoWidth}
        className="h-auto w-auto max-h-16 rounded-lg bg-secondary/10 p-1 object-contain shadow-lg"
        loading="lazy"
      />
      <img
        src="/brand-wordmark.png"
        alt="Brand wordmark"
        width={s.wordmarkWidth}
        height={Math.round(s.wordmarkWidth * 0.32)}
        className="h-auto w-auto max-h-14 object-contain"
        loading="lazy"
      />
    </div>
  );
};

export default OryzonLogo;

export function BrandMark({ brand }: { brand: { name: string; logoUrl: string | null; logoName?: string } }) {
  if (brand.logoUrl) {
    return (
      <span className="rp-logo-box">
        {/* eslint-disable-next-line @next/next/no-img-element -- external agency logo */}
        <img className="rp-logo" src={brand.logoUrl} alt={brand.logoName ?? brand.name} />
      </span>
    );
  }
  return (
    <span className="rp-brand">
      <span className="rp-brand-dot" aria-hidden="true" />
      {brand.name}
    </span>
  );
}

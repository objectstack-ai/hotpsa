/** The mark of `assets/icon.svg` with the name beside it. */
export function Logo() {
  return (
    <>
      <svg viewBox="16 16 224 224" className="size-6 shrink-0" aria-hidden="true">
        <rect x="16" y="16" width="224" height="224" rx="56" fill="#0F766E" />
        <path fillRule="evenodd" d="M80 64h56a44 44 0 0 1 0 88h-16v40H80zM120 98v20h14a10 10 0 0 0 0-20z" fill="#fff" />
      </svg>
      <span className="font-bold tracking-tight">HotPSA</span>
      {/* Asked for by the product owner, 2027-01-02. */}
      <span className="rounded border border-brand px-1.5 py-px text-xs font-medium text-brand">Preview</span>
    </>
  );
}

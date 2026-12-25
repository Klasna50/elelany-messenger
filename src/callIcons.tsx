export function CallPhoneIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8.1 5.1 6.8 3.8a2 2 0 0 0-2.85.08L2.9 4.95c-.58.58-.78 1.43-.52 2.21 1.95 5.77 6.55 10.37 12.32 12.32.78.26 1.63.06 2.21-.52l1.07-1.05a2 2 0 0 0 .08-2.85l-1.3-1.3a2 2 0 0 0-2.63-.18l-1.1.8a.92.92 0 0 1-.95.08 12.1 12.1 0 0 1-4.53-4.53.92.92 0 0 1 .08-.95l.8-1.1a2 2 0 0 0-.33-2.78Z" />
    </svg>
  );
}

export function CallVideoIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="6.5" width="11" height="11" rx="3" />
      <path d="m15 10 4.5-2.45A1 1 0 0 1 21 8.43v7.14a1 1 0 0 1-1.5.87L15 14" />
    </svg>
  );
}

interface SynapseLogoProps {
  className?: string;
}

/** Minimal warm-paper bot mark for Synapse. */
export function SynapseLogo({ className = "h-6 w-6" }: SynapseLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" fill="#FAF7F1" stroke="#DCD5C7" />
      <path
        d="M16 5.5V8.5"
        stroke="#1C1A17"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="16" cy="4.2" r="1.8" fill="#1C1A17" />
      <rect x="2.8" y="14.5" width="2.2" height="6" rx="1.1" fill="#6B655A" />
      <rect x="27" y="14.5" width="2.2" height="6" rx="1.1" fill="#6B655A" />
      <rect x="5.5" y="8.5" width="21" height="17" rx="5.5" fill="#1C1A17" />
      <circle cx="12" cy="16" r="2" fill="#FAF7F1" />
      <circle cx="20" cy="16" r="2" fill="#FAF7F1" />
      <path
        d="M12.5 21.2H19.5"
        stroke="#FAF7F1"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

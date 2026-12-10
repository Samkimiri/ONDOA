export function Logo({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="4" width="56" height="56" rx="14" fill="#09090B" />
      <rect
        x="11"
        y="11"
        width="42"
        height="42"
        rx="9"
        fill="#18181B"
        stroke="#27272A"
        strokeWidth="1.5"
      />
      <path
        d="M16 20H24V28H16V20ZM32 20H40V28H32V20ZM24 28H32V36H24V28ZM40 28H48V36H40V28ZM16 36H24V44H16V36ZM32 36H40V44H32V36Z"
        fill="#27272A"
        opacity="0.7"
      />
      <rect
        x="19"
        y="17"
        width="26"
        height="30"
        rx="8"
        fill="url(#ondoa-logo-grad)"
        stroke="#FAFAFA"
        strokeWidth="2"
      />
      <circle cx="32" cy="27" r="4.5" fill="#FAFAFA" />
      <path
        d="M23.5 41C23.5 36.5 27.2 33.5 32 33.5C36.8 33.5 40.5 36.5 40.5 41"
        stroke="#FAFAFA"
        strokeWidth="2.75"
        strokeLinecap="round"
      />
      <defs>
        <linearGradient
          id="ondoa-logo-grad"
          x1="19"
          y1="17"
          x2="45"
          y2="47"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#2DD4BF" />
          <stop offset="0.55" stopColor="#0F766E" />
          <stop offset="1" stopColor="#115E59" />
        </linearGradient>
      </defs>
    </svg>
  );
}

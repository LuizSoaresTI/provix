type NocBrandLogoProps = {
  showVersion?: boolean;
  version?: string;
  year?: number;
};

export function NocBrandLogo({ showVersion = false, version, year }: NocBrandLogoProps) {
  const appVersion = version ?? process.env.NEXT_PUBLIC_APP_VERSION ?? '1.0.0-beta';
  const appYear = year ?? new Date().getFullYear();

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
      <svg width="36" height="36" viewBox="0 0 100 100" aria-hidden="true">
        <polygon points="50,2 95,26 95,74 50,98 5,74 5,26" fill="#DC2626" />
        <text
          x="50"
          y="62"
          textAnchor="middle"
          fontFamily="Arial, sans-serif"
          fontSize="42"
          fontWeight="500"
          fill="#ffffff"
        >
          N
        </text>
        <circle cx="50" cy="2" r="5" fill="#111111" />
        <circle cx="95" cy="26" r="5" fill="#111111" />
        <circle cx="95" cy="74" r="5" fill="#111111" />
        <circle cx="50" cy="98" r="5" fill="#111111" />
        <circle cx="5" cy="74" r="5" fill="#111111" />
        <circle cx="5" cy="26" r="5" fill="#111111" />
      </svg>

      <div>
        <div
          style={{
            fontSize: '15px',
            fontWeight: 500,
            color: '#111111',
            lineHeight: 1.2,
          }}
          className="dark:text-gray-100"
        >
          NOC
        </div>
        <div
          style={{
            fontSize: '9px',
            color: '#555555',
            letterSpacing: '2px',
            lineHeight: 1.4,
          }}
          className="dark:text-gray-400"
        >
          TECNOLOGIA INTELIGENTE
        </div>
        {showVersion && (
          <div
            style={{
              fontSize: '10px',
              color: '#aaaaaa',
              marginTop: '2px',
            }}
            className="dark:text-gray-500"
          >
            Provix · v{appVersion} · {appYear}
          </div>
        )}
      </div>
    </div>
  );
}

export function NocBrandVersionLine({ version, year }: { version?: string; year?: number }) {
  const appVersion = version ?? process.env.NEXT_PUBLIC_APP_VERSION ?? '1.0.0-beta';
  const appYear = year ?? new Date().getFullYear();

  return (
    <div
      style={{
        color: '#aaaaaa',
        fontSize: '12px',
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
      }}
      className="dark:text-gray-500"
    >
      <span>Provix</span>
      <span style={{ opacity: 0.4 }}>·</span>
      <span>v{appVersion}</span>
      <span style={{ opacity: 0.4 }}>·</span>
      <span>{appYear}</span>
    </div>
  );
}

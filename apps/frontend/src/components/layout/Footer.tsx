import { NocBrandLogo } from '@/components/layout/NocBrandLogo';

export function Footer() {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-end',
        paddingTop: '32px',
        paddingBottom: '8px',
        marginTop: 'auto',
      }}
    >
      <NocBrandLogo showVersion />
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';

export default function PortalSidebar() {
  const { slug } = useParams<{ slug: string }>();
  const pathname = usePathname();
  const base = `/${slug}/central`;

  const items = [
    { icon: 'ti-layout-dashboard', label: 'Dashboard', href: base },
    { icon: 'ti-file-text', label: 'Contratos', href: `${base}/contratos` },
    { icon: 'ti-file-invoice', label: 'Faturas', href: `${base}/faturas` },
    { icon: 'ti-headset', label: 'Chamados', href: `${base}/chamados` },
    { icon: 'ti-wifi', label: 'Meu WiFi', href: `${base}/wifi`, disabled: true },
  ];

  const isActive = (href: string) => {
    if (href === base) return pathname === base;
    return pathname.startsWith(href);
  };

  return (
    <aside className="portal-sidebar">
      {items.map((item) => {
        const active = !item.disabled && isActive(item.href);
        const style: React.CSSProperties = {
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: active ? '10px 13px' : '10px 16px',
          margin: '2px 8px',
          borderRadius: '8px',
          fontSize: '13px',
          textDecoration: 'none',
          ...(active
            ? {
                background: 'rgba(249,115,22,0.1)',
                color: '#F97316',
                borderLeft: '3px solid #F97316',
              }
            : {
                color: 'rgba(255,255,255,0.4)',
              }),
          ...(item.disabled ? { opacity: 0.4, cursor: 'not-allowed' } : {}),
        };

        if (item.disabled) {
          return (
            <span key={item.href} className="portal-sidebar-link" style={style}>
              <i className={`ti ${item.icon}`} style={{ fontSize: '16px' }} aria-hidden="true" />
              {item.label}
              <span
                className="portal-sidebar-badge"
                style={{
                  fontSize: '9px',
                  background: 'rgba(255,255,255,0.1)',
                  color: 'rgba(255,255,255,0.4)',
                  padding: '1px 6px',
                  borderRadius: '10px',
                  marginLeft: 'auto',
                }}
              >
                Em breve
              </span>
            </span>
          );
        }

        return (
          <Link key={item.href} href={item.href} className="portal-sidebar-link" style={style}>
            <i className={`ti ${item.icon}`} style={{ fontSize: '16px' }} aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </aside>
  );
}

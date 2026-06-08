'use client';

import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { ProviderAdminAccess } from '@/lib/providers-api';

interface ProviderAdminCredentialsProps {
  providerName: string;
  adminAccess: ProviderAdminAccess;
  onContinue: () => void;
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div>
      <p className="text-xs text-muted-foreground mb-1">{label}</p>
      <div className="flex items-center gap-2">
        <code className="flex-1 px-3 py-2 rounded-md bg-background border border-border text-sm font-mono break-all">
          {value}
        </code>
        <button
          type="button"
          onClick={handleCopy}
          className="shrink-0 px-3 py-2 border border-border rounded-md text-xs hover:bg-accent transition-colors flex items-center gap-1"
        >
          {copied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
    </div>
  );
}

export default function ProviderAdminCredentials({
  providerName,
  adminAccess,
  onContinue,
}: ProviderAdminCredentialsProps) {
  return (
    <div className="max-w-2xl border border-primary/30 rounded-lg p-6 bg-card">
      <h2 className="text-lg font-semibold mb-1">Provedor cadastrado com sucesso</h2>
      <p className="text-sm text-muted-foreground mb-5">
        {providerName} foi criado. Anote as credenciais de acesso do administrador — a senha
        nao sera exibida novamente.
      </p>

      <div className="space-y-4 mb-6">
        <CopyField label="Login" value={adminAccess.login} />
        <CopyField label="E-mail alternativo" value={adminAccess.email} />
        <CopyField label="Senha inicial" value={adminAccess.password} />
      </div>

      <p className="text-xs text-muted-foreground mb-5">
        O provedor deve acessar a tela de login como &quot;Provedor&quot; e trocar a senha no
        primeiro acesso em Configuracoes &gt; Usuarios.
      </p>

      <button
        type="button"
        onClick={onContinue}
        className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-md text-sm font-medium transition-colors"
      >
        Ir para detalhes do provedor
      </button>
    </div>
  );
}

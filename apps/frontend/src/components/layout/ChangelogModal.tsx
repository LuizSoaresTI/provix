'use client';

import { BrandLogo } from '@/components/layout/BrandLogo';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { IoCheckmarkOutline, IoCloseOutline, IoDocumentTextOutline } from 'react-icons/io5';

export const CHANGELOG = [
  {
    version: '1.2.0',
    date: '12/08/2026',
    features: [
      'OLT 2Flex — autofind, provisionamento, remocao e consulta de sinal via Telnet',
      'OLT multi-vendor — Parks e ZTE via Telnet (contexto de provisionamento e remocao idempotente)',
      'Alertas de sinal optico — Sinal Alto, Sinal Alterado e Retorno alterado (todas as OLTs)',
      'VPN por NAS — WireGuard/OpenVPN com scripts de provisionamento Mikrotik',
      'PPPoE IPv6 — prefix/PD em sessoes, logs de autenticacao e extrato de trafego',
      'Estoque e comodato — vinculo contrato, geolocalizacao e pendentes de recolhimento',
      'Portadores multi-conta — webhooks por conta, upload de certificado e gestao Sicoob',
      'Anatel DICI — classificacao no contrato, pendencias e geracao de CSV',
      'Dashboard por NAS — online, offline, suspensos e cancelados',
      'Financeiro — baixa com forma de pagamento, desfazer cancelamento e boleto avulso',
      'Promessa de pagamento libera contrato suspenso automaticamente',
      'Contrato — opcao Nao cobrar / Nao suspender (cortesia, funcionarios, parcerias)',
      'Planos por POP — disponibilidade regional (sem vinculo = todos os POPs)',
      'Ficha do contrato com as mesmas abas da ficha do cliente',
      'NAS — editar e excluir com protecao de contratos ativos',
      'Modal Alterar Contrato e busca global aprimorada (ID, contrato e endereco)',
      'Central do Cliente — boleto+PIX hibrido, sem faturas canceladas e sem senha PPPoE',
      'Deploy com healthcheck e build frontend atomico',
    ],
  },
  {
    version: '1.1.0',
    date: '16/06/2026',
    features: [
      'Integracao Sicoob completa — PIX, boleto, webhook e autenticacao mTLS',
      'Modulo 12 — Financeiro da Empresa (contas a pagar/receber, lancamentos, financiamentos e categorias)',
      'Faturas em aberto por NAS — dashboard e relatorio',
      'Titulos no padrao SGP — secoes Em Aberto, Pagos e Cancelados com cancelamento profissional',
      'Logs de acesso — login/logout, usuarios online, widget no dashboard e tela de configuracoes',
      'Carne respeitando gateway configurado no contrato',
      'Download de boleto Sicoob em PDF',
      'Correcao de suspensao PPPoE — perfil bloqueado aplicado corretamente',
    ],
  },
  {
    version: '1.0.0-beta',
    date: '08/06/2026',
    features: [
      'Gestao de clientes e contratos',
      'Autenticacao multi-nivel (Admin, Operador, Tecnico, Financeiro)',
      'Multi-tenant — schema isolado por provedor',
      'Integracao PPPoE com Mikrotik RouterOS',
      'Suspensao e reativacao automatica por inadimplencia',
      'Scheduler diario de bloqueio (09h)',
      'Gateway Gerencianet Efi (PIX + Boleto)',
      'Gateway Asaas (PIX + Boleto)',
      'Cobranca Interna — PIX proprio via payload EMV',
      'Boleto PIX Hibrido com QR Code',
      'Carne de pagamento com calculo proporcional',
      'Troca de plano com proporcional e atualizacao Mikrotik',
      'Contrato PDF com CKEditor e variaveis dinamicas',
      'Comprovante de pagamento imprimivel',
      'Ocorrencias e Ordens de Servico',
      'Integracao OLT Huawei GPON via SSH',
      'Templates de provisionamento com variaveis dinamicas',
      'ONUs autorizadas com historico',
      'Acesso remoto ao equipamento via NAT Mikrotik',
      'Relatorios com exportacao PDF e Excel',
      'Logs de autenticacao PPPoE para oficios policiais',
      'Central do Cliente — portal /{slug}/central/',
      'Pesquisa global em tempo real na sidebar',
      'Sistema de migrations versionadas (v001, v002, v003)',
      'Painel Super Admin com gestao de provedores',
      'Configuracoes da empresa — logo e dados',
      'Rodape NOC Tecnologia Inteligente',
    ],
  },
];

export function ChangelogDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open || typeof document === 'undefined') return null;
  const current = CHANGELOG[0];

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[80vh] w-full max-w-[540px] flex-col overflow-hidden rounded-2xl border border-black/10 bg-white shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
        <div className="flex items-center justify-between border-b border-black/[0.07] px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <IoDocumentTextOutline size={18} className="text-primary-ink" />
            <div>
              <div className="text-sm font-semibold text-gray-900 dark:text-white">Changelog</div>
              <div className="text-[11px] text-gray-500 dark:text-white/45">
                Histórico de versões do Provix
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-black/[0.08] text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:border-white/10 dark:text-white/55 dark:hover:bg-white/10 dark:hover:text-white"
            aria-label="Fechar changelog"
          >
            <IoCloseOutline size={16} />
          </button>
        </div>

        <div className="custom-scrollbar overflow-y-auto p-5">
          {CHANGELOG.map((entry, index) => (
            <div key={entry.version} className={index < CHANGELOG.length - 1 ? 'mb-6' : undefined}>
              <div className="mb-3.5 flex items-center gap-2.5">
                <span className="rounded-full bg-[#111215] px-2.5 py-0.5 text-xs font-medium text-white dark:bg-primary">
                  v{entry.version}
                </span>
                <span className="text-xs text-gray-400 dark:text-white/40">{entry.date}</span>
              </div>

              <div className="flex flex-col gap-1.5">
                {entry.features.map((feature, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2 rounded-xl border border-black/[0.05] bg-[#F9FAFB] px-3 py-2 dark:border-white/[0.06] dark:bg-white/[0.03]"
                  >
                    <IoCheckmarkOutline
                      size={14}
                      className="mt-0.5 flex-shrink-0 text-emerald-600 dark:text-emerald-400"
                    />
                    <span className="text-xs text-gray-700 dark:text-white/75">{feature}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-black/[0.07] px-5 py-3 dark:border-white/10">
          <BrandLogo className="h-auto w-16" />
          <span className="text-[11px] font-semibold text-primary-ink">
            {current.features.length} funcionalidades
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function ChangelogButton() {
  const [open, setOpen] = useState(false);
  const current = CHANGELOG[0];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative flex h-9 w-9 items-center justify-center rounded-full text-gray-600 transition-colors hover:bg-black/[0.05] hover:text-gray-900 dark:text-white/70 dark:hover:bg-white/[0.08] dark:hover:text-white"
        aria-label="Changelog de versão"
        title={`v${current.version}`}
      >
        <IoDocumentTextOutline size={17} />
      </button>
      <ChangelogDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

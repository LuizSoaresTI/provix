'use client';

import { useState } from 'react';
import { Check, FileText, X } from 'lucide-react';

const CHANGELOG = [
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

export function ChangelogButton() {
  const [open, setOpen] = useState(false);
  const current = CHANGELOG[0];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-neutral relative flex h-8 w-8 items-center justify-center p-0"
        aria-label="Changelog de versao"
        title={`v${current.version}`}
      >
        <FileText size={15} aria-hidden="true" />
        <span className="absolute -right-1 -top-1 rounded-full bg-[#DC2626] px-1 py-px text-[8px] font-medium leading-tight text-white">
          {current.version}
        </span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="flex max-h-[80vh] w-full max-w-[520px] flex-col overflow-hidden rounded-xl border border-gray-800 bg-[#111318]">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <FileText size={18} className="text-[#F97316]" aria-hidden="true" />
                <div>
                  <div className="text-sm font-medium text-white">Changelog</div>
                  <div className="text-[11px] text-white/40">Historico de versoes do Provix</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex items-center rounded-md border border-white/10 bg-white/5 p-1.5 text-white/50 hover:text-white/70"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto p-5">
              {CHANGELOG.map((entry, index) => (
                <div key={entry.version} className={index < CHANGELOG.length - 1 ? 'mb-6' : undefined}>
                  <div className="mb-3.5 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="rounded-full bg-[#DC2626] px-2.5 py-0.5 text-xs font-medium text-white">
                        v{entry.version}
                      </span>
                      <span className="text-xs text-white/40">{entry.date}</span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    {entry.features.map((feature, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-2 rounded-md border border-white/5 bg-white/[0.03] px-2.5 py-1.5"
                      >
                        <Check size={13} className="mt-0.5 flex-shrink-0 text-green-600" aria-hidden="true" />
                        <span className="text-xs text-white/70">{feature}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-white/10 px-5 py-3">
              <span className="text-[11px] text-white/30">Provix · NOC Tecnologia Inteligente</span>
              <span className="text-[11px] font-medium text-[#F97316]">
                {current.features.length} funcionalidades
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

import { useEffect, useState } from 'react';
import { Package, Pause, Play, Receipt, Router, Users, Wallet } from 'lucide-react';

const features = [
  ['Clientes e contratos', 'Veja os planos, contratos e atendimentos de cada cliente em um só lugar.', Users],
  ['Controle de estoque', 'Consulte o saldo de produtos e acompanhe as movimentações por local.', Package],
  ['Gestão de faturas', 'Confira os vencimentos e identifique quais faturas estão em aberto.', Receipt],
  ['Fluxo de caixa', 'Acompanhe as entradas, as saídas e as contas a pagar e a receber.', Wallet],
  ['Equipamentos de rede', 'Consulte os equipamentos vinculados ao contrato de cada cliente.', Router],
] as const;

function FeatureCard() {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % features.length), 6000);
    return () => window.clearTimeout(timer);
  }, [playing, index]);

  return (
    <div className="relative isolate flex min-h-[220px] flex-col justify-center px-[9%] py-8 lg:min-h-[clamp(220px,25vh,310px)]">
      <svg aria-hidden="true" className="absolute inset-0 -z-10 h-full w-full" viewBox="0 0 546 280" preserveAspectRatio="none">
        <path fill="#363636" d="M25 0H423Q456 0 456 33V55Q456 87 489 87H513Q546 87 546 120V247Q546 280 513 280H33Q0 280 0 247V25Q0 0 25 0Z" />
      </svg>
      <button
        type="button"
        className="absolute right-[1%] top-[2%] grid h-10 w-10 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
        aria-label={playing ? 'Pausar destaques' : 'Reproduzir destaques'}
        onClick={() => setPlaying(!playing)}
      >
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <div className="grid" aria-live={playing ? 'off' : 'polite'}>
        {/* As linhas ocupam a mesma célula para reservar a altura do maior texto. */}
        {features.map(([title, description], position) => (
          <div key={title} className="col-start-1 row-start-1" style={{ visibility: position === index ? 'visible' : 'hidden' }}>
            <h3 className="w-[78%] text-xl font-semibold leading-tight tracking-tight xl:text-2xl">{title}</h3>
            <p className="mt-5 text-sm leading-normal text-white/95 sm:w-[92%] xl:text-base">{description}</p>
          </div>
        ))}
      </div>
      <div role="group" aria-label="Escolher destaque" className="mt-5 flex justify-end gap-1.5 sm:gap-2">
        {features.map(([title, , Icon], position) => (
          <button
            key={title}
            type="button"
            aria-label={title}
            title={title}
            aria-pressed={position === index}
            onClick={() => setIndex(position)}
            className="grid aspect-square w-9 place-items-center rounded-full border border-white/25 text-white/80 hover:border-white focus-visible:outline-offset-2 aria-pressed:border-white aria-pressed:bg-white aria-pressed:text-neutral-900 sm:w-10"
          >
            <Icon size={18} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}

export function LoginShowcase() {
  return (
    <aside className="relative isolate mx-auto flex min-h-[600px] w-full max-w-[720px] flex-col overflow-hidden rounded-[32px] bg-[#090909] px-[6%] pb-[8%] pt-6 text-white lg:min-h-[max(660px,88vh)] lg:rounded-[42px] lg:px-[11.5%] lg:pb-[11.5%] lg:pt-[6%]">
      <svg aria-hidden="true" viewBox="0 0 720 990" preserveAspectRatio="none" className="absolute inset-0 -z-10 h-full w-full">
        <defs>
          <linearGradient id="provix-ray" x1="0" y1="1" x2="1" y2="0">
            <stop stopColor="#77678a" stopOpacity="0" />
            <stop offset=".65" stopColor="#adc1b9" stopOpacity=".54" />
          </linearGradient>
        </defs>
        <path fill="url(#provix-ray)" d="M480 260 720 20v40L500 280Z" />
        <path fill="url(#provix-ray)" d="M365 440 720 80v16L365 456Z" />
        <path stroke="#66658e" opacity=".6" d="m0 800 77-77m553 0 90-90" />
        <circle cx="630" cy="723" r="2" fill="#c3bcff" />
      </svg>
      <div className="relative ml-[6%] min-h-[204px] flex-1">
        <img src="/simbolo%20provix.svg" alt="" className="absolute left-[30%] top-1/2 h-full max-h-[38vh] w-[80%] -translate-x-1/2 -translate-y-1/2 object-contain opacity-20 brightness-150 grayscale" />
      </div>
      <div className="mx-[6%] mb-[10%] mt-6">
        <h2 className="text-2xl font-semibold tracking-tight xl:text-3xl">Boas-vindas ao Provix</h2>
        <p className="mt-2 max-w-md text-xs leading-relaxed text-gray-200">
          Gerencie os clientes, as finanças e a rede do seu provedor em um único painel.
        </p>
        <p className="mt-4 text-sm">Conheça os recursos do sistema</p>
      </div>
      <FeatureCard />
    </aside>
  );
}

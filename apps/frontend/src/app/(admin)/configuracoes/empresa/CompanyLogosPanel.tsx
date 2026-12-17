import { useState } from 'react';
import { ChevronDown, ImageIcon, Loader2, Upload } from 'lucide-react';
import { BrandLogo } from '@/components/layout/BrandLogo';
import { uploadCompanyLogo, type CompanyLogos } from '@/lib/api';
import { preRegistrationLogoUrl as imageUrl } from '@/lib/pre-registration-api';

const slots = [
  ['logo_url', 'Principal', '144 × 36 px'],
  ['logo_collapsed_url', 'Menu recolhido', '32 × 32 px'],
  ['logo_print_url', 'Impressão', 'Até 2048 × 2048 px'],
] as const;

async function checkLogo(file: File) {
  if (!file.size || file.size > 2 * 1024 * 1024) throw new Error('Selecione um arquivo de até 2 MB.');
  const valid = (/\.png$/i.test(file.name) && file.type === 'image/png') ||
    (/\.svg$/i.test(file.name) && file.type === 'image/svg+xml');
  if (!valid) throw new Error('Selecione um arquivo PNG ou SVG.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error('Não foi possível ler a imagem.'); });
    if (Math.max(image.naturalWidth, image.naturalHeight) > 4096) {
      throw new Error('A imagem deve ter até 4096 px por lado.');
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function CompanyLogosPanel({ initial }: { initial: CompanyLogos }) {
  const [logos, setLogos] = useState(initial);
  const [busy, setBusy] = useState<keyof CompanyLogos>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function upload(file: File, key: keyof CompanyLogos) {
    setBusy(key);
    setError('');
    setMessage('');
    try {
      await checkLogo(file);
      const { data } = await uploadCompanyLogo(file, key);
      if (!data[key]) throw new Error('O servidor não retornou a imagem.');
      const next = { ...logos, [key]: data[key] };
      setLogos(next);
      if (key !== 'logo_print_url') {
        window.dispatchEvent(new CustomEvent('provix:logo-updated', { detail: next }));
      }
      setMessage('Logo salva com sucesso.');
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Não foi possível enviar a logo.');
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <section className="provix-card">
      <h2><ImageIcon /> Identidade visual e logos</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {slots.map(([key, label, size]) => {
          const compact = key === 'logo_collapsed_url';
          const print = key === 'logo_print_url';
          return (
            <div key={key} className="flex min-w-0 flex-col gap-2">
              <h3 className="text-sm font-medium">{label}</h3>
              <div className="grid h-28 place-items-center rounded-xl border border-dashed border-gray-300 bg-gray-50 p-2 dark:bg-white">
                <BrandLogo
                  src={imageUrl((print && logos.logo_print_url) || logos.logo_url)}
                  compact={compact}
                  compactSrc={imageUrl(logos.logo_collapsed_url)}
                  className={compact ? 'h-8 w-8 object-contain' : 'h-9 w-36 max-w-full object-contain'}
                />
              </div>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-gray-300 px-2 py-2 text-sm shadow-sm hover:bg-black/5 focus-within:ring-2 has-[:disabled]:opacity-50 dark:border-gray-600">
                {busy === key ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                {busy === key ? 'Enviando…' : 'Enviar logo'}
                <input
                  type="file"
                  aria-label={`Enviar logo — ${label}`}
                  accept=".png,.svg,image/png,image/svg+xml"
                  className="sr-only"
                  disabled={!!busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void upload(file, key);
                  }}
                />
              </label>
              <span className="text-center text-xs text-gray-500 dark:text-gray-400">{size}</span>
            </div>
          );
        })}
      </div>
      <details className="group mt-4 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
        <summary className="flex cursor-pointer list-none items-center gap-2 font-medium">
          PNG ou SVG · Até 2 MB <span className="ml-auto">Ver medidas</span>
          <ChevronDown size={15} className="group-open:rotate-180" />
        </summary>
        <p className="mt-2">Envie imagens estáticas de até 4096 px por lado. Para maior nitidez, prefira 576 × 144 px na principal e 128 × 128 px no menu recolhido. As imagens são ajustadas sem cortes e salvas em PNG assim que você envia.</p>
        <p className="mt-1">Sem logo para o menu recolhido, a principal é reduzida. Sem marca própria, o menu usa a Provix. Para impressão, escolha uma imagem legível sobre fundo branco.</p>
      </details>
      {error && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-300">{error}</p>}
      {message && <p role="status" className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">{message}</p>}
    </section>
  );
}

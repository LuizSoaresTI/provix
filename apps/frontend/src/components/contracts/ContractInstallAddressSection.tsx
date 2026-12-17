'use client';

import { useState } from 'react';
import { IoLocationOutline } from 'react-icons/io5';
import { ADDRESS_ZONE_OPTIONS, formatCepInput } from '@/lib/client-dici';
import {
  lookupViaCep,
  type InstallAddressForm,
} from '@/lib/contract-install-address';
import MapLocationPicker from '@/components/common/MapLocationPicker';
import { buildMapAddressQuery, parseCoord } from '@/lib/map-address-query';

type Props = {
  value: InstallAddressForm;
  onChange: (next: InstallAddressForm) => void;
  inputClass: string;
};

export default function ContractInstallAddressSection({ value, onChange, inputClass }: Props) {
  const [cepLoading, setCepLoading] = useState(false);

  const set = (patch: Partial<InstallAddressForm>) => onChange({ ...value, ...patch });

  const handleCepSearch = async () => {
    setCepLoading(true);
    try {
      const found = await lookupViaCep(value.zip);
      if (found) set(found);
    } catch {
      /* busca de CEP é opcional */
    } finally {
      setCepLoading(false);
    }
  };

  const lbl = 'mb-1.5 block text-xs font-semibold text-gray-700 dark:text-white/80';

  return (
    <section className="provix-panel !p-6">
      <div className="mb-1 flex items-center gap-2 text-[15px] font-bold text-gray-900 dark:text-white">
        <IoLocationOutline size={18} className="text-gray-700 dark:text-white/80" />
        <h2>Endereço de instalação</h2>
      </div>
      <p className="mb-4 text-xs leading-relaxed text-gray-500 dark:text-white/50">
        Ponto de internet deste contrato. Desmarque para informar um endereço diferente do cadastro do cliente.
      </p>

      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={value.sameAsClient}
          onChange={(e) => set({ sameAsClient: e.target.checked })}
          className="mt-0.5 h-4 w-4 rounded border-gray-300 accent-emerald-600"
        />
        <span>
          <span className="block text-[13px] font-semibold text-gray-900 dark:text-white">
            Mesmo endereço do cliente
          </span>
          <span className="mt-0.5 block text-xs text-gray-500 dark:text-white/50">
            Usa o endereço cadastrado no cliente. Um cliente pode ter contratos em endereços diferentes.
          </span>
        </span>
      </label>

      {!value.sameAsClient && (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-4">
          <div>
            <label className={lbl}>CEP</label>
            <div className="relative flex items-center">
              <input
                value={value.zip}
                onChange={(e) => set({ zip: formatCepInput(e.target.value) })}
                inputMode="numeric"
                maxLength={9}
                placeholder="00000-000"
                className={`${inputClass} pr-20`}
              />
              <button
                type="button"
                onClick={handleCepSearch}
                disabled={cepLoading}
                className="absolute right-1.5 rounded-full bg-[#111215] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#272930] disabled:opacity-50 dark:bg-white dark:text-[#111215]"
              >
                {cepLoading ? '...' : 'Buscar'}
              </button>
            </div>
          </div>
          <div className="md:col-span-2">
            <label className={lbl}>Rua *</label>
            <input
              value={value.street}
              onChange={(e) => set({ street: e.target.value })}
              className={`${inputClass} uppercase`}
            />
          </div>
          <div>
            <label className={lbl}>Número</label>
            <input
              value={value.number}
              onChange={(e) => set({ number: e.target.value })}
              className={`${inputClass} uppercase`}
            />
          </div>
          <div>
            <label className={lbl}>Complemento</label>
            <input
              value={value.complement}
              onChange={(e) => set({ complement: e.target.value })}
              className={`${inputClass} uppercase`}
            />
          </div>
          <div>
            <label className={lbl}>Bairro</label>
            <input
              value={value.neighborhood}
              onChange={(e) => set({ neighborhood: e.target.value })}
              className={`${inputClass} uppercase`}
            />
          </div>
          <div>
            <label className={lbl}>Cidade</label>
            <input
              value={value.city}
              onChange={(e) => set({ city: e.target.value })}
              className={`${inputClass} uppercase`}
            />
          </div>
          <div>
            <label className={lbl}>UF</label>
            <input
              value={value.state}
              onChange={(e) => set({ state: e.target.value.toUpperCase() })}
              maxLength={2}
              className={`${inputClass} uppercase`}
            />
          </div>
          <div>
            <label className={lbl}>Código IBGE</label>
            <input
              value={value.ibgeCode}
              readOnly
              placeholder="Preenchido pela busca de CEP"
              className={`${inputClass} !bg-[#F5F6F8] text-gray-500 dark:!bg-white/[0.03] dark:text-white/50`}
            />
          </div>
          <div>
            <label className={lbl}>Zona</label>
            <select
              value={value.zone}
              onChange={(e) => set({ zone: e.target.value as InstallAddressForm['zone'] })}
              className={inputClass}
            >
              <option value="">Selecione...</option>
              {ADDRESS_ZONE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {!value.sameAsClient && (
        <div className="mt-4">
          <MapLocationPicker
            embedded
            addressQuery={buildMapAddressQuery({
              street: value.street,
              number: value.number,
              neighborhood: value.neighborhood,
              city: value.city,
              state: value.state,
            })}
            initialLat={parseCoord(value.lat)}
            initialLng={parseCoord(value.lng)}
            onChange={(lat, lng) => set({ lat: String(lat), lng: String(lng) })}
          />
        </div>
      )}
    </section>
  );
}

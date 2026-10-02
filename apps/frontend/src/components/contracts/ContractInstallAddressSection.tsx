'use client';

import { useState } from 'react';
import { ADDRESS_ZONE_OPTIONS } from '@/lib/client-dici';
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
      /* busca de CEP e opcional */
    } finally {
      setCepLoading(false);
    }
  };

  return (
    <section className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
      <h2 className="mb-1 text-sm font-semibold text-primary">Endereco de instalacao</h2>
      <p className="mb-3 text-xs text-gray-500">
        Ponto de internet deste contrato. Desmarque para informar um endereco diferente do cadastro do cliente.
      </p>
      <label className="mb-3 flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={value.sameAsClient}
          onChange={(e) => set({ sameAsClient: e.target.checked })}
          className="mt-1"
        />
        <span>
          <span className="block text-sm font-medium">Mesmo endereco do cliente</span>
          <span className="mt-0.5 block text-xs text-gray-500">
            Usa o endereco cadastrado no cliente. Um cliente pode ter contratos em enderecos diferentes.
          </span>
        </span>
      </label>

      {!value.sameAsClient && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-sm font-medium">CEP</label>
            <div className="flex gap-1">
              <input
                value={value.zip}
                onChange={(e) => set({ zip: e.target.value })}
                className={inputClass}
              />
              <button
                type="button"
                onClick={handleCepSearch}
                disabled={cepLoading}
                className="whitespace-nowrap rounded bg-gray-200 px-2 py-1 text-xs dark:bg-gray-700 disabled:opacity-50"
              >
                {cepLoading ? '...' : 'Buscar'}
              </button>
            </div>
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-sm font-medium">Rua *</label>
            <input
              value={value.street}
              onChange={(e) => set({ street: e.target.value })}
              className={`${inputClass} uppercase`}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Numero</label>
            <input
              value={value.number}
              onChange={(e) => set({ number: e.target.value })}
              className={`${inputClass} uppercase`}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Complemento</label>
            <input
              value={value.complement}
              onChange={(e) => set({ complement: e.target.value })}
              className={`${inputClass} uppercase`}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Bairro</label>
            <input
              value={value.neighborhood}
              onChange={(e) => set({ neighborhood: e.target.value })}
              className={`${inputClass} uppercase`}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Cidade</label>
            <input
              value={value.city}
              onChange={(e) => set({ city: e.target.value })}
              className={`${inputClass} uppercase`}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">UF</label>
            <input
              value={value.state}
              onChange={(e) => set({ state: e.target.value.toUpperCase() })}
              maxLength={2}
              className={`${inputClass} uppercase`}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Codigo IBGE</label>
            <input
              value={value.ibgeCode}
              readOnly
              placeholder="Preenchido pela busca de CEP"
              className={`${inputClass} bg-gray-50 dark:bg-gray-900`}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Zona</label>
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

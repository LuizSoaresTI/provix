/**
 * Valores oficiais SCM — Despacho Decisório nº 16/2020/SUE.
 * Fonte: Manual de Coleta dos Dados de Acessos - SCM (Anatel)
 * e https://www.gov.br/anatel/pt-br/regulado/universalizacao/coletas-de-dados-de-acessos#tabela_tecnologia
 */

export const ANATEL_DICI_ACCESS_MEDIA = [
  'cabo_coaxial',
  'cabo_metalico',
  'satelite',
  'radio',
  'fibra',
] as const;

export type AnatelDiciAccessMedium = (typeof ANATEL_DICI_ACCESS_MEDIA)[number];

/** Primeira coluna da tabela de tecnologias publicada pela Anatel (jun/2022+). */
export const ANATEL_DICI_ACCESS_TECHNOLOGIES = [
  'ADSL1',
  'ADSL2',
  'AMPS',
  'ATM',
  'Cable Modem',
  'CDMA IS 95',
  'CDMA2000',
  'DTH',
  'DWDM',
  'EDGE',
  'ETHERNET',
  'FR',
  'FTTB',
  'FTTH',
  'FWA',
  'GPRS',
  'GSM',
  'HDSL',
  'HFC',
  'HSDPA',
  'HSPA',
  'HSPA+',
  'HSPAP',
  'HSUPA',
  'LTE',
  'MMDS',
  'NR NSA',
  'NR SA',
  'OFDMA/TDD',
  'PDH',
  'PLC',
  'satelite livre',
  'SDH',
  'SONET',
  'TDMA',
  'VDSL',
  'VSAT',
  'WCDMA',
  'Wi-Fi',
  'WIMAX',
] as const;

export type AnatelDiciAccessTechnology = (typeof ANATEL_DICI_ACCESS_TECHNOLOGIES)[number];

/** Exemplo oficial do manual SCM: fibra + FTTH (GPON/EPON não constam na lista Anatel). */
export const ANATEL_DICI_FIBER_DEFAULT_MEDIUM: AnatelDiciAccessMedium = 'fibra';
export const ANATEL_DICI_FIBER_DEFAULT_TECHNOLOGY: AnatelDiciAccessTechnology = 'FTTH';

/**
 * Tecnologias coerentes com cada TIPO_MEIO, conforme definições do manual SCM (item 7)
 * e exemplos da página Anatel (rádio terrestre: Wi-Fi, LTE, WIMAX).
 */
export const ANATEL_DICI_TECHNOLOGIES_BY_MEDIUM: Record<
  AnatelDiciAccessMedium,
  readonly AnatelDiciAccessTechnology[]
> = {
  fibra: ['FTTH', 'FTTB', 'ETHERNET', 'DWDM'],
  cabo_coaxial: ['Cable Modem', 'HFC'],
  cabo_metalico: [
    'ADSL1',
    'ADSL2',
    'VDSL',
    'HDSL',
    'ATM',
    'FR',
    'PDH',
    'SDH',
    'SONET',
    'ETHERNET',
    'PLC',
  ],
  radio: [
    'Wi-Fi',
    'WIMAX',
    'LTE',
    'FWA',
    'OFDMA/TDD',
    'NR NSA',
    'NR SA',
    'GSM',
    'GPRS',
    'EDGE',
    'CDMA IS 95',
    'CDMA2000',
    'WCDMA',
    'HSDPA',
    'HSPA',
    'HSPA+',
    'HSPAP',
    'HSUPA',
    'TDMA',
    'AMPS',
    'MMDS',
  ],
  satelite: ['VSAT', 'DTH', 'satelite livre'],
};

export function isValidAnatelDiciAccessMedium(value: string): value is AnatelDiciAccessMedium {
  return (ANATEL_DICI_ACCESS_MEDIA as readonly string[]).includes(value);
}

export function isValidAnatelDiciAccessTechnology(value: string): value is AnatelDiciAccessTechnology {
  return (ANATEL_DICI_ACCESS_TECHNOLOGIES as readonly string[]).includes(value);
}

export function isTechnologyAllowedForMedium(
  medium: AnatelDiciAccessMedium,
  technology: AnatelDiciAccessTechnology,
): boolean {
  return ANATEL_DICI_TECHNOLOGIES_BY_MEDIUM[medium].includes(technology);
}

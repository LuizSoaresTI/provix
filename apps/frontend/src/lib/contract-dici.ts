/**
 * Campos DICI SCM (meio de transmissao e tecnologia) — valores oficiais Anatel.
 * Fonte: Manual SCM Despacho 16/2020/SUE + tabela de tecnologias em
 * https://www.gov.br/anatel/pt-br/regulado/universalizacao/coletas-de-dados-de-acessos#tabela_tecnologia
 */

export type AccessMedium = '' | 'cabo_coaxial' | 'cabo_metalico' | 'satelite' | 'radio' | 'fibra';
export type AccessTechnology = string;

export const ACCESS_MEDIUM_OPTIONS = [
  { value: 'cabo_coaxial', label: 'Cabo coaxial' },
  { value: 'cabo_metalico', label: 'Cabo metalico' },
  { value: 'satelite', label: 'Satelite' },
  { value: 'radio', label: 'Radio' },
  { value: 'fibra', label: 'Fibra' },
] as const;

export const ACCESS_TECHNOLOGY_LABELS: Record<string, string> = {
  ADSL1: 'ADSL1 (ADSL)',
  ADSL2: 'ADSL2 (ADSL)',
  AMPS: 'AMPS (Celular analogico)',
  ATM: 'ATM',
  'Cable Modem': 'Cable Modem',
  'CDMA IS 95': 'CDMA IS 95 (2G)',
  CDMA2000: 'CDMA2000 (2,5G)',
  DTH: 'DTH (TV via satelite)',
  DWDM: 'DWDM',
  EDGE: 'EDGE (2G)',
  ETHERNET: 'Ethernet',
  FR: 'Frame Relay',
  FTTB: 'FTTB (Fibra no predio)',
  FTTH: 'FTTH (Fibra em casa)',
  FWA: 'FWA',
  GPRS: 'GPRS (2G)',
  GSM: 'GSM (2G)',
  HDSL: 'HDSL (Link dedicado)',
  HFC: 'HFC (Rede hibrida fibra e cabo)',
  HSDPA: 'HSDPA (3G)',
  HSPA: 'HSPA (3G)',
  'HSPA+': 'HSPA+ (3G)',
  HSPAP: 'HSPAP (3G)',
  HSUPA: 'HSUPA (3G)',
  LTE: 'LTE (4G)',
  MMDS: 'MMDS',
  'NR NSA': 'NR NSA (5G Non Stand Alone)',
  'NR SA': 'NR SA (5G Stand Alone)',
  'OFDMA/TDD': 'OFDMA/TDD',
  PDH: 'PDH',
  PLC: 'PLC (Via rede eletrica)',
  'satelite livre': 'Satelite livre (Acordao 7/2019)',
  SDH: 'SDH',
  SONET: 'SONET',
  TDMA: 'TDMA (2G)',
  VDSL: 'VDSL (ADSL)',
  VSAT: 'VSAT (Internet via satelite)',
  WCDMA: 'WCDMA (3G)',
  'Wi-Fi': 'Wi-Fi',
  WIMAX: 'WIMAX',
};

/** Todas as tecnologias oficiais (primeira coluna da tabela Anatel). */
export const ALL_ACCESS_TECHNOLOGIES = Object.keys(ACCESS_TECHNOLOGY_LABELS);

export const TECHNOLOGIES_BY_MEDIUM: Record<Exclude<AccessMedium, ''>, string[]> = {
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

export const FIBER_DEFAULT_MEDIUM: Exclude<AccessMedium, ''> = 'fibra';
export const FIBER_DEFAULT_TECHNOLOGY = 'FTTH';

export function technologiesForMedium(medium: AccessMedium): string[] {
  if (!medium) return ALL_ACCESS_TECHNOLOGIES;
  return TECHNOLOGIES_BY_MEDIUM[medium] || ALL_ACCESS_TECHNOLOGIES;
}

export function fiberDiciDefaults(): { accessMedium: Exclude<AccessMedium, ''>; accessTechnology: string } {
  return {
    accessMedium: FIBER_DEFAULT_MEDIUM,
    accessTechnology: FIBER_DEFAULT_TECHNOLOGY,
  };
}

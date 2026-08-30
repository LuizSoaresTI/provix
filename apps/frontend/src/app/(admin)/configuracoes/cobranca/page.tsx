import { redirect } from 'next/navigation';

/** URL legada — Multa e Juros ficou em Contas Portadoras */
export default function CobrancaRedirectPage() {
  redirect('/configuracoes/portadores');
}

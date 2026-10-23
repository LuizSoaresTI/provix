import { redirect } from 'next/navigation';

type SearchParams = { olt_id?: string | string[] };

export default function AuthorizedOnusRedirectPage({ searchParams }: { searchParams: SearchParams }) {
  const params = new URLSearchParams();
  params.set('tab', 'onus');
  const oltId = Array.isArray(searchParams.olt_id) ? searchParams.olt_id[0] : searchParams.olt_id;
  if (oltId) params.set('olt_id', oltId);
  redirect(`/rede/olts?${params.toString()}`);
}

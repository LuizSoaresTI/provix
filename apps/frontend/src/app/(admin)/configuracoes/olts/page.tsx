import { redirect } from 'next/navigation';

type SearchParams = Record<string, string | string[] | undefined>;

export default function OltsRedirectPage({ searchParams }: { searchParams: SearchParams }) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (Array.isArray(value)) {
      value.forEach((item) => params.append(key, item));
    } else if (value) {
      params.set(key, value);
    }
  }
  const query = params.toString();
  redirect(query ? `/rede/olts?${query}` : '/rede/olts');
}

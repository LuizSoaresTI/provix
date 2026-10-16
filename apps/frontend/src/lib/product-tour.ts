import { canAccessModule, type UserPermissions } from '@/lib/permissions';

export const PRODUCT_TOUR_START = 'provix-product-tour-start';

export type ProductTourStep = {
  id: string;
  title: string;
  body: string;
  target?: string;
  module?: string;
};

const STEPS: ProductTourStep[] = [
  {
    id: 'welcome',
    title: 'Bem-vindo ao Provix',
    body: 'Este tour mostra onde fica cada parte do sistema. Leva menos de um minuto. Da para pular e refazer depois, pelo botao Tour no topo.',
  },
  {
    id: 'dashboard',
    title: 'Dashboard',
    body: 'Aqui entram os numeros do dia: clientes ativos, faturas em aberto, inadimplencia e o que entrou no mes.',
    target: 'dashboard',
    module: 'dashboard',
  },
  {
    id: 'busca',
    title: 'Busca de cliente',
    body: 'Procure por nome, CPF, telefone, codigo ou login PPPoE. O resultado abre a ficha do cliente.',
    target: 'busca',
    module: 'clients',
  },
  {
    id: 'clientes',
    title: 'Clientes e contratos',
    body: 'O cadastro do assinante fica aqui. No contrato entram plano, vencimento, POP e o usuario PPPoE.',
    target: 'clientes',
    module: 'clients',
  },
  {
    id: 'os',
    title: 'Ordens de servico',
    body: 'Instalacao, manutencao, troca de equipamento e retirada. A ordem pode ser impressa para o tecnico.',
    target: 'os',
    module: 'service_orders',
  },
  {
    id: 'financeiro',
    title: 'Financeiro',
    body: 'Faturas do assinante, baixa, carne e o caixa da empresa. A cobranca segue o gateway definido no contrato.',
    target: 'financeiro',
    module: 'financial',
  },
  {
    id: 'rede',
    title: 'Rede',
    body: 'POPs e concentradores. O dashboard usa essa rede para mostrar quem esta online e quem esta offline.',
    target: 'rede',
    module: 'network',
  },
  {
    id: 'relatorios',
    title: 'Relatorios',
    body: 'Consultas de clientes, faturas e conexoes, com exportacao. O arquivo DICI da Anatel fica no menu ao lado.',
    target: 'relatorios',
    module: 'reports',
  },
  {
    id: 'configuracoes',
    title: 'Configuracoes do provedor',
    body: 'Dados da empresa, planos, gateway de pagamento, usuarios e OLTs. Um provedor novo comeca pelos planos e pelos usuarios da equipe.',
    target: 'configuracoes',
    module: 'settings',
  },
  {
    id: 'minha-conta',
    title: 'Sua conta',
    body: 'Senha e dados do seu usuario ficam em Minha Conta, no topo. Cada pessoa da equipe entra com o proprio login.',
    target: 'minha-conta',
  },
  {
    id: 'fim',
    title: 'Pronto para comecar',
    body: 'O tour fica salvo neste navegador e nao abre de novo sozinho. Quando entrar um usuario novo, o tour aparece para ele no primeiro acesso.',
  },
];

const ROLE_INTRO: Record<string, string> = {
  admin:
    'Vamos percorrer o caminho de quem esta comecando: clientes, faturas, rede e as configuracoes do provedor.',
  attendant:
    'Vamos mostrar o que a atendente usa no dia a dia: achar o cliente, abrir o cadastro e acompanhar a ordem de servico.',
  technician:
    'Vamos mostrar as ordens de servico, a ficha do cliente e onde fica a rede.',
  financial:
    'Vamos mostrar faturas, recebimentos e relatorios.',
};

export function productTourSteps(
  role: string | undefined,
  permissions: UserPermissions | undefined,
): ProductTourStep[] {
  const intro = ROLE_INTRO[role || ''] || ROLE_INTRO.attendant;
  return STEPS.filter((step) => !step.module || canAccessModule(permissions, step.module)).map(
    (step) => (step.id === 'welcome' ? { ...step, body: `${step.body} ${intro}` } : step),
  );
}

function storageKey(slug: string, userId: string) {
  return `provix.tour.v1.${slug}.${userId}`;
}

export function isProductTourDone(slug: string, userId: string) {
  if (typeof window === 'undefined') return true;
  return window.localStorage.getItem(storageKey(slug, userId)) === '1';
}

export function markProductTourDone(slug: string, userId: string) {
  window.localStorage.setItem(storageKey(slug, userId), '1');
}

export function requestProductTour() {
  window.dispatchEvent(new Event(PRODUCT_TOUR_START));
}

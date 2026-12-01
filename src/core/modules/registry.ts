import type { FeaturesConfig } from '../../config/features';
import type { ModuleDefinition, ModuleDiagnostic, ModuleId } from '../../types/modules';

export const MODULE_CATALOG: Record<ModuleId, ModuleDefinition> = {
  storefront: {
    id: 'storefront',
    name: 'Vitrine Pública',
    description: 'Página inicial, apresentação da marca, horários e contato.',
    required: true,
    dependencies: ['products', 'categories'],
    routes: ['/'],
    permissions: ['public'],
  },
  categories: {
    id: 'categories',
    name: 'Categorias',
    description: 'Organização de categorias do cardápio.',
    required: true,
    dependencies: [],
    routes: ['/admin/produtos'],
    permissions: ['public', 'admin'],
  },
  products: {
    id: 'products',
    name: 'Cardápio e Produtos',
    description: 'Catálogo de pizzas, tamanhos, adicionais e disponibilidade.',
    required: true,
    dependencies: ['categories'],
    routes: ['/admin/produtos'],
    permissions: ['public', 'admin'],
  },
  cart: {
    id: 'cart',
    name: 'Carrinho',
    description: 'Sacola persistente com cálculo de opções e quantidades.',
    featureFlag: 'cart',
    dependencies: ['products'],
    routes: [],
    permissions: ['public'],
  },
  checkout: {
    id: 'checkout',
    name: 'Checkout em Etapas',
    description: 'Fluxo de 6 etapas com validação, idempotência e recálculo no servidor.',
    featureFlag: 'checkout',
    dependencies: ['cart', 'orders', 'deliveryManagement', 'payments'],
    routes: ['/checkout'],
    permissions: ['public', 'customer'],
  },
  orders: {
    id: 'orders',
    name: 'Gestão de Pedidos',
    description: 'Ciclo de estados, histórico e fila operacional.',
    required: true,
    dependencies: ['products'],
    routes: ['/meus-pedidos', '/admin/pedidos'],
    permissions: ['customer', 'admin'],
  },
  orderTracking: {
    id: 'orderTracking',
    name: 'Rastreamento Público',
    description: 'Linha do tempo em tempo real via token seguro sem exposição de PII.',
    featureFlag: 'orderTracking',
    dependencies: ['orders'],
    routes: ['/rastrear', '/rastrear/:token'],
    permissions: ['public'],
  },
  customers: {
    id: 'customers',
    name: 'Clientes',
    description: 'Base de clientes, perfis privados e histórico de pedidos.',
    required: true,
    dependencies: [],
    routes: ['/admin/clientes'],
    permissions: ['customer', 'admin'],
  },
  coupons: {
    id: 'coupons',
    name: 'Cupons e Promoções',
    description: 'Descontos percentuais ou fixos com limites de uso e validade.',
    featureFlag: 'coupons',
    dependencies: ['cart', 'checkout'],
    routes: ['/admin/cupons'],
    permissions: ['public', 'admin'],
  },
  loyalty: {
    id: 'loyalty',
    name: 'Fidelidade',
    description: 'Acúmulo de pontos por pedido e histórico de recompensas.',
    featureFlag: 'loyalty',
    dependencies: ['customers', 'orders'],
    routes: ['/meus-pedidos'],
    permissions: ['customer', 'admin'],
  },
  reviews: {
    id: 'reviews',
    name: 'Avaliações',
    description: 'Notas, comentários de pedidos entregues e respostas da loja.',
    featureFlag: 'reviews',
    dependencies: ['products', 'orders', 'customers'],
    routes: ['/'],
    permissions: ['public', 'customer', 'admin'],
  },
  customerChat: {
    id: 'customerChat',
    name: 'Chat por Pedido',
    description: 'Mensagens em tempo real entre cliente e cozinha/atendimento.',
    featureFlag: 'customerChat',
    dependencies: ['orders', 'customers'],
    routes: ['/meus-pedidos', '/admin/pedidos'],
    permissions: ['customer', 'admin'],
  },
  scheduling: {
    id: 'scheduling',
    name: 'Agendamento',
    description: 'Escolha de data e janela de horário para entrega programada.',
    featureFlag: 'scheduling',
    dependencies: ['checkout', 'settings'],
    routes: ['/checkout'],
    permissions: ['public', 'customer'],
  },
  deliveryManagement: {
    id: 'deliveryManagement',
    name: 'Entregadores e Zonas',
    description: 'Cadastro de entregadores, atribuição em pedidos e taxas por bairro.',
    featureFlag: 'deliveryManagement',
    dependencies: ['orders'],
    routes: ['/admin/entregadores'],
    permissions: ['admin'],
  },
  payments: {
    id: 'payments',
    name: 'Pagamentos',
    description: 'Pix, cartão na entrega e dinheiro com cálculo de troco.',
    required: true,
    dependencies: ['settings'],
    routes: ['/checkout'],
    permissions: ['public', 'admin'],
  },
  promotions: {
    id: 'promotions',
    name: 'Promoções e Combos',
    description: 'Destaques promocionais configuráveis no cardápio.',
    featureFlag: 'promotions',
    dependencies: ['products'],
    routes: ['/'],
    permissions: ['public', 'admin'],
  },
  advancedReports: {
    id: 'advancedReports',
    name: 'Relatórios Avançados',
    description: 'Análise de faturamento, ticket médio, cancelamentos e exportação CSV.',
    featureFlag: 'advancedReports',
    dependencies: ['orders', 'products', 'customers'],
    routes: ['/admin/relatorios'],
    permissions: ['admin'],
  },
  settings: {
    id: 'settings',
    name: 'Configurações Comerciais',
    description: 'Horários, taxas, pedido mínimo e identidade da loja.',
    required: true,
    dependencies: [],
    routes: ['/admin/configuracoes'],
    permissions: ['admin'],
  },
};

export function isFeatureFlagEnabled(moduleId: ModuleId, features: FeaturesConfig): boolean {
  const def = MODULE_CATALOG[moduleId];
  if (!def) return false;
  if (def.required) return true;
  if (!def.featureFlag) return true;
  return Boolean(features[def.featureFlag]);
}

export function evaluateModuleRegistry(features: FeaturesConfig): Record<ModuleId, ModuleDiagnostic> {
  const result = {} as Record<ModuleId, ModuleDiagnostic>;
  const memo = new Map<ModuleId, boolean>();

  const resolveActive = (id: ModuleId, stack = new Set<ModuleId>()): { active: boolean; missing: ModuleId[] } => {
    if (stack.has(id)) return { active: false, missing: [] };
    const def = MODULE_CATALOG[id];
    const enabled = isFeatureFlagEnabled(id, features);
    if (!enabled) {
      memo.set(id, false);
      return { active: false, missing: [] };
    }

    stack.add(id);
    const missing: ModuleId[] = [];
    for (const dep of def.dependencies) {
      // Allow checkout even if deliveryManagement optional flag is off by checking featureFlag only when dep is required or enabled
      const depEnabled = isFeatureFlagEnabled(dep, features);
      if (!depEnabled) {
        // deliveryManagement is optional for pickup-only setups; treat as hard missing only for strict dependents
        if (id === 'checkout' && dep === 'deliveryManagement') continue;
        missing.push(dep);
      } else {
        const depRes = resolveActive(dep, new Set(stack));
        if (!depRes.active) {
          missing.push(dep);
        }
      }
    }

    const active = enabled && missing.length === 0;
    memo.set(id, active);
    return { active, missing };
  };

  (Object.keys(MODULE_CATALOG) as ModuleId[]).forEach((id) => {
    const enabled = isFeatureFlagEnabled(id, features);
    const { active, missing } = resolveActive(id);
    result[id] = {
      moduleId: id,
      enabled,
      active,
      missingDependencies: missing,
      reason: !enabled
        ? 'Desativado em features.ts'
        : missing.length > 0
          ? `Dependências desativadas: ${missing.join(', ')}`
          : undefined,
    };
  });

  return result;
}

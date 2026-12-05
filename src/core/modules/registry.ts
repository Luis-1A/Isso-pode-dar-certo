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
  kitchen: {
    id: 'kitchen',
    name: 'Painel de Cozinha (KDS)',
    description: 'Quadro operacional por colunas para preparo sem exposição financeira.',
    featureFlag: 'kitchen',
    dependencies: ['orders'],
    routes: ['/admin/cozinha'],
    permissions: ['admin'],
  },
  inventory: {
    id: 'inventory',
    name: 'Controle de Estoque',
    description: 'Ingredientes, receitas por pizza, movimentações e baixa automática.',
    featureFlag: 'inventory',
    dependencies: ['products', 'orders'],
    routes: ['/admin/estoque'],
    permissions: ['admin'],
  },
  cashRegister: {
    id: 'cashRegister',
    name: 'Controle de Caixa',
    description: 'Abertura, fechamento, sangria, reforço e conferência por forma de pagamento.',
    featureFlag: 'cashRegister',
    dependencies: ['orders', 'payments'],
    routes: ['/admin/caixa'],
    permissions: ['admin'],
  },
  coupons: {
    id: 'coupons',
    name: 'Cupons de Desconto',
    description: 'Descontos percentuais ou fixos com limites de uso e validade.',
    featureFlag: 'coupons',
    dependencies: ['cart', 'checkout'],
    routes: ['/admin/cupons', '/admin/promocoes'],
    permissions: ['public', 'admin'],
  },
  promotions: {
    id: 'promotions',
    name: 'Combos e Promoções',
    description: 'Combos completos e descontos automáticos por categoria, produto ou horário.',
    featureFlag: 'promotions',
    dependencies: ['products', 'cart'],
    routes: ['/', '/admin/promocoes'],
    permissions: ['public', 'admin'],
  },
  loyalty: {
    id: 'loyalty',
    name: 'Programa de Fidelidade',
    description: 'Acúmulo de pontos, catálogo de recompensas e histórico transparente.',
    featureFlag: 'loyalty',
    dependencies: ['customers', 'orders'],
    routes: ['/meus-pedidos', '/admin/fidelidade'],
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
    name: 'Agendamento de Pedidos',
    description: 'Escolha de janela futura respeitando horários, antecedência mínima e capacidade.',
    featureFlag: 'scheduling',
    dependencies: ['checkout', 'settings'],
    routes: ['/checkout', '/admin/pedidos'],
    permissions: ['public', 'customer', 'admin'],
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
  advancedReports: {
    id: 'advancedReports',
    name: 'Relatórios Inteligentes',
    description: 'Lucro líquido estimado, combos, promoções, custos, insights e exportação.',
    featureFlag: 'advancedReports',
    dependencies: ['orders', 'products', 'customers'],
    routes: ['/admin/relatorios'],
    permissions: ['admin'],
  },
  printing: {
    id: 'printing',
    name: 'Impressão Automática',
    description: 'Comandas 58mm/80mm para cliente, cozinha e caixa com controle de fila.',
    featureFlag: 'printing',
    dependencies: ['orders'],
    routes: ['/admin/pedidos', '/admin/cozinha'],
    permissions: ['admin'],
  },
  assistant: {
    id: 'assistant',
    name: 'Assistente Inteligente',
    description: 'Atendimento virtual guiado pelo cardápio, combos, promoções e horários reais.',
    featureFlag: 'assistant',
    dependencies: ['storefront', 'products'],
    routes: ['/'],
    permissions: ['public'],
  },
  notifications: {
    id: 'notifications',
    name: 'Centro de Notificações',
    description: 'Alertas operacionais de atrasos, estoque baixo, agendamentos e pagamentos.',
    featureFlag: 'notifications',
    dependencies: ['orders'],
    routes: ['/admin/notificacoes'],
    permissions: ['admin'],
  },
  staffPermissions: {
    id: 'staffPermissions',
    name: 'Permissões da Equipe',
    description: 'Cargos e acessos individuais para proprietário, gerente, cozinha, atendente e caixa.',
    required: true,
    dependencies: ['settings'],
    routes: ['/admin/funcionarios'],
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

  const resolveActive = (
    id: ModuleId,
    stack = new Set<ModuleId>()
  ): { active: boolean; missing: ModuleId[] } => {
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
      const depEnabled = isFeatureFlagEnabled(dep, features);
      if (!depEnabled) {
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
        ? 'Desativado nas configurações da loja'
        : missing.length > 0
          ? `Dependências desativadas: ${missing.join(', ')}`
          : undefined,
    };
  });

  return result;
}

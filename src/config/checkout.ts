export const checkoutConfig = {
  steps: [
    { id: 1, key: 'identification', label: 'Identificação' },
    { id: 2, key: 'delivery', label: 'Entrega ou retirada' },
    { id: 3, key: 'address', label: 'Endereço' },
    { id: 4, key: 'payment', label: 'Pagamento' },
    { id: 5, key: 'review', label: 'Revisão' },
    { id: 6, key: 'confirmation', label: 'Confirmação' },
  ],
  draftStorageKey: 'pizza_suas_checkout_draft_v1',
  cartStorageKey: 'pizza_suas_cart_v1',
  idempotencyStorageKey: 'pizza_suas_pending_idem_v1',
} as const;

export const integrationsConfig = {
  apiBaseUrl: '/api',
  enableServerQuoteValidation: true,
  loyaltyPointsPerReal: 1,
} as const;

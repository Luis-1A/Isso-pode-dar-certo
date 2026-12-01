# Guia de Personalização por Cliente

## 1. Alterar Cores, Fontes e Logotipo
- Edite `src/config/brand.ts` para alterar nome, descrição, contato e caminhos de logotipo.
- Edite `src/config/appearance.ts` para ajustar tokens (`primary`, `secondary`, `background`, `surface`), fontes e variante de layout (`productCardVariant`: `'vertical'` ou `'horizontal'`).
- O painel administrativo (`/admin/configuracoes`) também permite ajustar cores e dados comerciais em tempo real no Firestore (`storeSettings/public`).

## 2. Habilitar ou Desabilitar Módulos
- Edite `src/config/features.ts`:
  - Módulos opcionais: `coupons`, `loyalty`, `reviews`, `customerChat`, `scheduling`, `deliveryManagement`, `advancedReports`, `promotions`, `multiFlavor`.
  - Ao definir um módulo como `false`, o `ModuleRegistry` oculta links na navegação, bloqueia acesso por URL via `ModuleRouteGuard` e evita carregamento de código e consultas desnecessárias, preservando os dados históricos no Firestore.

## 3. Substituir Componentes Visuais
- Crie seu componente em `src/customization/components/` implementando o contrato correspondente de `src/customization/components/ComponentRegistry.tsx` (ex.: `ProductCardContractProps`).
- Registre o componente no `CustomizationProvider` em `src/app/App.tsx`.

## 4. Criar Módulos Exclusivos
- Adicione a nova pasta em `src/modules/<nome-do-modulo>/`.
- Registre o módulo em `src/core/modules/registry.ts` declarando dependências e permissões, sem modificar regras centrais em `src/core/` ou `src/utils/pricing.ts`.

## 5. Regras Comerciais
- Edite valores iniciais em `src/config/business.ts` e gerencie alterações contínuas pelo painel em `/admin/configuracoes`.

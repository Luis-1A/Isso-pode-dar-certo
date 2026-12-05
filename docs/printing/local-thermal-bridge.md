# Integração com Impressora Térmica Local (Bridge 58mm / 80mm)

## Como funciona no navegador

Por segurança, navegadores web não têm acesso direto à porta USB/Serial ou à rede TCP local de impressoras térmicas ESC/POS sem intervenção do usuário ou de um agente local rodando na máquina do balcão/cozinha.

Por isso, o sistema oferece **dois modos transparentes de impressão**:

1. **Impressão nativa via navegador (`58mm` e `80mm`)**:
   - Funciona imediatamente em qualquer impressora instalada no Windows, macOS ou Linux usando `@media print` otimizado para bobina térmica.
   - Suporta via de **Cozinha** (sem preços), **Cliente** (completa com itens e pagamento) e **Caixa/Entregador**.

2. **Bridge Térmica Local (Impressão Direta ESC/POS via Webhook HTTP)**:
   - Caso queira envio direto e silencioso para uma impressora USB/Rede sem abrir o diálogo do navegador, rode um pequeno servidor HTTP local na porta `9100` (ou `4000`) do computador do caixa e configure a URL no painel (`Configurações -> Agendamento e Impressão -> URL da Bridge Térmica Local`), por exemplo: `http://localhost:4123/print`.

## Contrato JSON enviado para a Bridge Local

Quando configurada, a loja envia um `POST` com `Content-Type: application/json`:

```json
{
  "paperWidth": "80mm",
  "copies": 1,
  "slip": {
    "template": "kitchen",
    "templateTitle": "COMANDA DE COZINHA",
    "storeName": "PIZZA SUAS",
    "trackingCode": "PS-4821",
    "createdAtLabel": "03/12/2026 19:42",
    "modalityLabel": "ENTREGA",
    "customerName": "Maria Souza",
    "items": [
      {
        "qty": 1,
        "name": "Margherita Clássica",
        "sizeLabel": "Grande (8 fatias)",
        "flavors": ["Margherita Clássica", "Calabresa"],
        "addons": ["1x Borda de Catupiry"],
        "removed": ["Cebola"],
        "notes": "Bem assada"
      }
    ],
    "notes": "Interfone 12",
    "footerText": "CONFERIR SABORES E OBSERVAÇÕES ANTES DE EMBALAR"
  }
}
```

## Registro e Reimpressão

Todas as impressões automáticas ou manuais ficam registradas na coleção `printJobs`, com chave idempotente para impressões automáticas (`auto_{orderId}_{template}`), evitando duplicidade ao atualizar ou trocar de aba no painel.

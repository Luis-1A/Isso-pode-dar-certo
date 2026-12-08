# Instalação e Clonagem Independente para Novo Cliente

Cada estabelecimento deve operar de forma **100% isolada**, sem compartilhar repositório, Firebase ou credenciais.

## Checklist de Nova Instalação

1. **Clonar o produto-base** para um novo repositório GitHub exclusivo do cliente:
   ```bash
   git clone <url-do-produto-base> pizzaria-cliente-x
   cd pizzaria-cliente-x
   git remote set-url origin <url-do-novo-repositorio>
   ```
2. **Criar projeto Firebase exclusivo** no Console do Firebase:
   - Habilitar **Authentication** (provedor Google).
   - Criar banco **Cloud Firestore**.
   - Configurar as credenciais da nova instalação nas variáveis de ambiente (ver `.env.example`).
   - Criar o registro do administrador inicial na coleção `admins` do Firestore (documento com o UID do usuário no Authentication, `role: "owner"`, `active: true`). A autorização do painel vem sempre desse registro — nenhum e-mail é embutido no código nem nas regras.
   - Publicar `firestore.rules` no novo projeto Firebase.
3. **Configurar ambiente e versão**:
   - Criar `.env` a partir de `.env.example` definindo `VITE_BASE_VERSION=1.0.0` e `VITE_CLIENT_VERSION=1.0.0`.
4. **Personalizar cliente**:
   - Ajustar `src/config/brand.ts`, `src/config/appearance.ts`, `src/config/features.ts` e `src/config/business.ts`.
   - Substituir imagens em `public/images/` e `src/assets/images/`.
5. **Instalar, validar e publicar**:
   ```bash
   npm install
   npm run lint
   npm test
   npm run build
   ```
6. **Deploy**:
   - Publicar o build (`npm run build` + `npm start`) ou hospedar frontend na Vercel apontando as rotas `/api/*` para o backend Node/Functions da instalação.

# NEURÓTIC — E-Commerce Streetwear Full-Stack

Plataforma completa de comércio eletrônico para a marca **NEURÓTIC**, construída com estética monocromática preta e branca, backend seguro em Express + TypeScript, banco de dados SQLite relacional persistente (`better-sqlite3` em modo WAL com backups automáticos), programa de fidelidade **NEURÓTIC Black Club**, checkout com Mercado Pago (PIX/Cartão + Modo Sandbox explícito), cálculo de frete via ViaCEP/Correios/Melhor Envio, assistente de IA Gemini no servidor, PWA instalável e painel administrativo exclusivo.

---

## 1. Arquitetura do Projeto

- **Frontend (`src/`)**: React 19, TypeScript, Tailwind CSS v4, Vite, `vite-plugin-pwa` (Service Worker + Web App Manifest).
- **Backend (`server.ts` + `src/server/`)**:
  - `src/server/db.ts`: Schema SQLite relacional (`users`, `products`, `product_variants`, `carts`, `orders`, `payment_transactions`, `coupons`, `loyalty_ledger`, `reviews`, `security_logs`, `backups`), seed inicial e backups automáticos.
  - `src/server/security.ts`: Hash de senhas (`bcryptjs`), sessões assinadas HMAC-SHA256 em cookies `HttpOnly` + `SameSite=Lax`, proteção CSRF (`X-CSRF-Token`), criptografia AES-256-GCM para CPF, validação de uploads por assinatura binária (magic bytes) e bloqueio contra força bruta.
  - `src/server/payments.ts`: Integração real com **Mercado Pago** (PIX QR Code e cartão tokenizado), modo **Sandbox de Testes** quando credenciais não estão configuradas, validação HMAC-SHA256 de webhooks e reembolsos.
  - `src/server/shipping.ts`: Consulta ViaCEP, integração com **Melhor Envio** e cálculo regional Correios PAC/SEDEX + retirada gratuita no Atelier.
  - `src/server/ai.ts`: Concierge virtual com **Gemini (`@google/genai`)** executado exclusivamente no servidor consultando estoque, preços, cupons e pedidos reais no banco.

---

## 2. Variáveis de Ambiente

Copie `.env.example` para `.env` e preencha os valores em produção:

| Variável | Descrição |
| --- | --- |
| `GEMINI_API_KEY` | Chave da API Gemini usada exclusivamente no backend (`/api/ai/chat`). |
| `APP_URL` | URL pública da loja (ex: `https://neurotic.com.br`) usada em `sitemap.xml` e `robots.txt`. |
| `SESSION_SECRET` | Segredo aleatório (32+ bytes) para assinatura HMAC dos cookies de sessão. |
| `ENCRYPTION_KEY` | Chave de 32+ caracteres para criptografia AES-256-GCM de dados sensíveis. |
| `ADMIN_BOOTSTRAP_EMAIL` | E-mail inicial da conta administradora (padrão dev: `admin@neurotic.com.br`). |
| `ADMIN_BOOTSTRAP_PASSWORD` | Senha inicial da conta administradora (altere imediatamente em produção). |
| `MERCADO_PAGO_ACCESS_TOKEN` | Token de acesso Mercado Pago. Se vazio, a loja opera em **Modo Sandbox** explícito. |
| `MERCADO_PAGO_WEBHOOK_SECRET` | Segredo de assinatura `x-signature` para validar webhooks do Mercado Pago. |
| `MELHOR_ENVIO_TOKEN` | Token Bearer da API Melhor Envio. Se vazio, utiliza tabela regional Correios PAC/SEDEX. |
| `CORREIOS_CEP_ORIGEM` | CEP de origem dos envios (padrão `01310100`). |
| `GA4_MEASUREMENT_ID` | ID do Google Analytics 4 (disparado apenas após consentimento LGPD). |
| `GTM_CONTAINER_ID` | ID do Google Tag Manager (disparado apenas após consentimento LGPD). |
| `META_PIXEL_ID` | ID do Meta Pixel (disparado apenas após consentimento LGPD). |

---

## 3. Banco de Dados & Backups

- O banco relacional é criado automaticamente em `data/neurotic.db` na inicialização do servidor (`initDatabase()`).
- Backups automáticos íntegros são gerados a cada 12 horas em `data/backups/` usando `db.backup()`, mantendo os 14 arquivos mais recentes.
- Pelo **Painel Administrativo → Segurança & Backups**, é possível criar novos snapshots sob demanda e baixar arquivos `.db` para armazenamento externo.

---

## 4. Gateway de Pagamento (Mercado Pago)

1. Crie sua aplicação no painel **Mercado Pago Developers**.
2. Configure `MERCADO_PAGO_ACCESS_TOKEN` e `MERCADO_PAGO_WEBHOOK_SECRET` nas variáveis de ambiente do servidor.
3. No painel do Mercado Pago, aponte a URL de notificações (Webhook) para:
   `https://SEU-DOMINIO.com.br/api/webhooks/mercadopago`
4. A loja **nunca** coleta ou armazena números completos de cartão ou CVV no banco de dados.
5. Enquanto `MERCADO_PAGO_ACCESS_TOKEN` estiver vazio, o checkout exibe o aviso de **Ambiente de Testes (Sandbox)** com QR Code PIX de teste e botão para simular a confirmação via webhook HMAC assinado.

---

## 5. Programa de Fidelidade (NEURÓTIC Black Club)

- **Acúmulo automático**: Ao confirmar o pagamento (via webhook ou confirmação administrativa), o cliente recebe pontos proporcionais ao valor do pedido (padrão 1 ponto por R$ 1,00, ajustável no painel admin).
- **Níveis**:
  - `Member` (0 – 999 pts): multiplicador `1x`.
  - `Obsidian` (1.000 – 2.999 pts): multiplicador `1.25x` + frete grátis acima de R$ 299.
  - `Monolith` (3.000+ pts): multiplicador `1.5x` + frete grátis nacional ilimitado.
- **Resgate de Cupons**: Na Área do Cliente (`Fidelidade`), os pontos podem ser convertidos em cupons pessoais únicos (`10% OFF`, `Frete Grátis`, `R$ 50 OFF`, `20% OFF`) vinculados ao usuário.

---

## 6. Instalação, Desenvolvimento e Publicação

```bash
# 1. Instalar dependências
npm install

# 2. Iniciar servidor full-stack em desenvolvimento (porta 3000)
npm run dev

# 3. Validar TypeScript e gerar build de produção do frontend
npm run lint
npm run build

# 4. Executar em produção
NODE_ENV=production npm start
```

### Domínio, HTTPS e Hospedagem
- Recomenda-se hospedar em **Cloud Run**, **Railway**, **Fly.io** ou **VPS Linux (Ubuntu + Nginx + Certbot SSL)** com disco persistente montado em `/app/data` e `/app/uploads`.
- Configure seu domínio (`A` / `CNAME`) apontando para o servidor com **HTTPS obrigatório** (TLS 1.3), pois cookies `Secure` e instalação PWA exigem origem segura.

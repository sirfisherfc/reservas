# Sir Fisher Praia — Portal de Reservas

Site de reservas para o restaurante Sir Fisher Praia. HTML/CSS/JS puro (sem build step, sem framework), Supabase como backend e Cloudflare Pages para a publicação pública.

- Reserva automática, com confirmação imediata (sem aprovação manual).
- Cancelamento público via link seguro (token).
- Painel administrativo com login Google e dois perfis (admin/operador).
- Toda regra operacional (capacidade, horários, corte de mesmo dia, bloqueios) é configurável pelo painel — nada fixo no código.

Atendimento Instagram em nuvem: piloto restrito a uma conta controlada,
sem respostas do agente a remetentes fora da lista. Horário, reserva por link, informação ausente,
WhatsApp humano, pausa por resposta manual e recuperação em nuvem passaram
no caminho real. A correção de mensagens canceladas passou em testes locais,
foi publicada em OFF e o mesmo piloto foi retomado com recuperação em nuvem.
O callback real de cancelamento passou em ensaio específico sob pausa global,
com zero nova resposta ou IA. Races permanecem nos testes locais.
A fila com perfis verificados está publicada no painel e exige login de
administrador. Detalhes e estado operacional em
[`docs/instagram-support.md`](docs/instagram-support.md).
Indicar o WhatsApp mantém a próxima FAQ elegível e registra o caso sem
pausa automática. Intervenções manuais e envios incertos preservam sua
pausa. Consentimento e entrega públicos têm gates separados, fechados.
O proprietário escolheu preparar OpenAI com teto de R$45/mês. O adaptador
foi escrito e testado localmente; a nuvem continua no Gemini restrito ao
proprietário adulto. OpenAI não recebeu mensagens nem chamadas de teste.
O adaptador envia somente temas de um vocabulário público fixo, com
encaminhamento local quando a frase não puder ser reduzida com segurança.
Chave, cobrança, tratamento de dados e teste real continuam pendentes.

## Documentação

- [`docs/setup.md`](docs/setup.md) — instalação e configuração geral.
- [`docs/supabase.md`](docs/supabase.md) — banco de dados, RLS, Google OAuth, primeiro admin.
- [`docs/cloudflare-pages.md`](docs/cloudflare-pages.md) — publicação e validação do portal.
- [`docs/admin-guide.md`](docs/admin-guide.md) — manual do painel.
- [`docs/supabase.md#vouchers-de-benefício`](docs/supabase.md#vouchers-de-benefício) — consulta e utilização dos vouchers emitidos pelos sócios.
- [`docs/email.md`](docs/email.md) — e-mail de confirmação automático (Resend + Edge Function).
- [`docs/openai-ads.md`](docs/openai-ads.md) — medição de reservas e comparecimentos do ChatGPT Ads.
- [`docs/medicao-google.md`](docs/medicao-google.md) — origem, reservas e comparecimentos no Google Analytics.
- [`docs/marketing-links.md`](docs/marketing-links.md) — links identificados por conteúdo/campanha e limites da relação com reservas.
- [`docs/privacidade-dados.md`](docs/privacidade-dados.md) — quais dados são salvos e por quê.
- [`docs/security-checklist.md`](docs/security-checklist.md) — checklist de testes manuais.
- [`docs/instagram-support.md`](docs/instagram-support.md) — backend do atendimento Instagram, fila humana e gates de ativação.
- [`docs/reveillon.md`](docs/reveillon.md) — módulo de Réveillon (mesas numeradas, pré-reserva, sinal, portaria).
- [`docs/future-roadmap.md`](docs/future-roadmap.md) — fase 2 (não implementada).

## Estrutura

```
index.html, cancelar.html   — site público
reveillon.html              — Réveillon, com mapa durante a edição e agradecimento após a festa
admin/                      — painel administrativo
assets/css/, assets/js/     — estilos e módulos JS
supabase/                   — schema.sql, functions.sql, rls.sql, seed.sql; reveillon-*.sql (módulo de Réveillon)
supabase/functions/         — Edge Functions (send-notifications: e-mail de confirmação)
docs/                       — documentação
```

## Idioma (português e inglês)

O site público (`index.html` e `cancelar.html`) funciona em português e em
inglês. Na página de reserva, a raiz é em português e `?lang=en` abre em
inglês, independentemente da língua do navegador ou de uma escolha anterior.
O seletor conserva os parâmetros da visita. No cancelamento, o idioma vem de
`?lang=en|pt`, da última escolha salva e do idioma do navegador. As páginas em
inglês do site institucional abrem o portal com `?lang=en`. Os textos ficam em
`assets/js/i18n.js`: no HTML, cada elemento traduzido tem `data-i18n`.

- Telefone: número com `+` é internacional e mantém o código do país (até 15
  dígitos). Sem `+`, vale a máscara do Brasil.
- Datas aparecem por extenso ("sábado, 10 de outubro de 2026" ou "Saturday,
  October 10, 2026"); em inglês, horários em 12h com o aviso de fuso de
  Fortaleza. "Hoje" é sempre a data de Fortaleza, não a do aparelho.
- O idioma vai na atribuição (`lang`) e fica em `reservations.customer_language`
  (migration `20261007000000` no repositório gestao). A Edge Function
  `send-notifications` envia confirmação e lembrete em inglês quando o payload
  traz `lang = 'en'`; sem o campo, em português.
- O módulo de Réveillon continua só em português.

# Réveillon — venda de mesas numeradas

Módulo separado da reserva comum para vender as mesas da noite de 31/12. Ele substitui a planilha em que as mesas eram pintadas. A reserva comum dos outros dias continua igual: sem mesa atribuída e com confirmação automática.

- **Página pública:** `reveillon.html` (ex.: `https://reservas.sirfisher.com.br/reveillon.html`)
- **Painel:** `admin/reveillon.html`, no item **Réveillon** durante a edição. Depois do encerramento, use **Eventos anteriores**.
- **Banco:** tabelas `rv_*` (arquivos `supabase/reveillon-*.sql`)

## Histórico e próxima edição

O Réveillon 2027 terminou em 01/01/2027 às 2h de Fortaleza. O portal público
mostra o agradecimento e encaminha para as fotos no site, o cardápio ou a
reserva comum. Isso vale para o endereço antigo com `?evento=reveillon-2027#mapa`.
A visita a uma edição encerrada dispensa a consulta ao mapa e ao Supabase.

Em **Eventos anteriores**, o administrador entra pelo resumo e pode consultar
todas as reservas, inclusive canceladas e expiradas. O mapa mostra a posição
das mesas. A portaria mostra as marcações de recebimento. Elas não comprovam
presença nem lançam pagamentos. A aba **Configuração** conserva os dados para
consulta. O painel mantém a exportação e oculta os controles de edição.

O menu e o acesso direto ao histórico no painel ficam restritos ao administrador
pela interface. Os papéis e permissões do banco continuam os mesmos. As consultas
do painel mantêm a rotina existente de expiração das pré-reservas vencidas.
Conserve `rv_events.active = true` na edição anterior, pois `rv_resolve_event`
só localiza edições ativas. O início da festa fecha as pré-reservas públicas
no banco. A equipe não precisa excluir dados nem reutilizar mesas de outro ano.

Para preparar uma próxima edição confirmada, cadastre um novo evento com
identificador próprio, termos, mapa, preços e vendas fechadas. Mantenha
os registros anteriores. Acrescente o identificador e as datas de Fortaleza
em `assets/js/reveillonEditions.js`, em ordem cronológica, com o fim igual
a `rv_events.ends_at`. O portal admite uma edição em preparação ou em curso.
A equipe pode configurar a festa antes de preencher `mapFrom`. Quando a casa
definir a abertura, ajuste `mapFrom` para liberar o mapa na data combinada
e confira as vendas no painel. O aviso da reserva comum usa a mesma data e
o mesmo identificador. Revise o bloqueio da data no calendário, a página
no site oficial, a foto e os textos de compartilhamento antes de publicar.
A edição sai da navegação dos operadores ao terminar.

Teste com `python -B tools/reveillon_archive_browser_test.py` e
`python -B tools/reveillon_availability_browser_test.py`. Os testes simulam
o portal com dados fictícios, inclusive na passagem de ano.

## Como funciona durante as vendas

1. O cliente escolhe uma mesa livre no mapa, informa quantas pessoas vão e vê o valor calculado na hora.
2. Ao enviar, vira uma **pré-reserva**: a mesa fica "em negociação" por 48h (configurável) e o cliente recebe a chave Pix e o botão para mandar o comprovante pelo WhatsApp.
3. Quando você registra um pagamento de **R$ 0,01 ou mais**, a reserva vira **sinal pago**. O formulário sugere 30% (configurável) e aceita o valor que você combinou com o cliente. Quando o total positivo é pago, a reserva vira **quitada**.
4. Se nenhum pagamento for registrado no prazo, a pré-reserva **expira sozinha** e a mesa volta a ficar livre. Se o cliente pagar depois, toque em **Reativar reserva** na ficha e registre o pagamento.

```
pré-reserva ──(pagamento ≥ R$ 0,01)──▶ sinal pago ──(pago ≥ total positivo, ou "marcar quitada")──▶ quitada
     │
     ├── prazo vencido e nenhum pagamento ──▶ expirada  (automático, a cada 15 min)
     │                                          └──(admin: "Reativar reserva")──▶ pré-reserva
     └── qualquer status ativo ──▶ cancelada  (admin, com motivo)
```

## Antes de abrir as vendas (uma vez)

No celular, abra **Painel → Réveillon → Configurar**:

1. **Evento, Pix e WhatsApp:** confira a data, o endereço, a chave Pix (já está o CNPJ 37.889.047/0001-68) e o WhatsApp. O titular do Pix é opcional.
2. **Limite de cadeiras:** as 7 laterais (8 cadeiras cada) e as 9 centrais (4 cada) somam 92 cadeiras-base, mas o limite do evento é **96 pessoas nessas mesas** (campo "Limite de cadeiras (sem bistrô)" em Regras). A folga serve para cadeiras extras: a lateral aceita até 16 e a central até 8, desde que a soma geral não passe de 96. Os bistrôs ficam fora dessa conta. O banco confere o limite em toda criação, edição e troca de mesa, inclusive com duas reservas chegando ao mesmo tempo.
3. **Regras de pagamento e prazos:** sinal (30%), desconto no Pix (5%), validade da pré-reserva (48h), aviso antes de expirar (12h), data do saldo (20/12/2026), desconto por criança (R$ 100) e idade (11 anos).
4. **Lotes e preços:** o **Lote 1** vem com os preços combinados. Para criar o lote seguinte, toque em **+ Novo lote**. Ele copia os preços e nasce inativo; ajuste valores e vigência, ative-o e **só depois** desative o lote anterior. Vale o primeiro lote ativo, pela ordem, dentro da vigência: enquanto o anterior estiver ativo e sem fim, ele continua valendo. **Reservas já feitas mantêm o preço do lote em que foram criadas.** Desde 17/11/2026 vale o **Lote 2** (lateral R$ 3.200, central R$ 1.700, bistrô R$ 900, cadeira extra R$ 400, mesma consumação). O portal lê os preços do lote no banco. Confira também os valores divulgados no site oficial.
5. **Termos:** o texto integral está lá. Editar cria uma nova versão, e cada reserva guarda a versão que o cliente aceitou, com data e hora.
6. **Mesas e mapa:** o mapa inicial foi desenhado a partir da foto aérea e do croqui do Réveillon 2026 (mureta em diagonal, quiosque oval, DJ, árvore, cerca verde e calçadão), com as cadeiras de cada mesa. Para ajustar, toque em **Editar mapa**: arraste as mesas, o quiosque, o DJ e a árvore; gire a mesa selecionada com ⟲/⟳; depois toque em **Salvar posições**. Tamanho e forma de cada mesa ficam na lista logo abaixo, e o contorno da área, a mureta e a cerca ficam em "Mapa avançado" (JSON). No celular, o mapa rola para o lado para as mesas terem tamanho de toque.
7. **Vendas e integrações:** marque **Vendas abertas no site** e toque em **Salvar**. Enquanto estiver desmarcado, o site mostra o mapa, mas não aceita pré-reservas.

O painel define preços, prazos, textos da festa e mensagens de WhatsApp. A página escolhe as chamadas de acordo com o mapa. A estrutura do mapa e do formulário fica em `assets/js/reveillonSale.js`. A página carrega esse módulo somente no período de divulgação do mapa.

### A página pública (estrutura de venda)

Topo com foto → **A noite** (4 fotos com legenda) → **Incluso** → **As mesas** (preço do lote atual e quantas estão livres, por tipo) → mapa e formulário → **Perguntas frequentes** → chamada final. No celular, um botão fixo "Escolher minha mesa" aparece enquanto o mapa não está na tela.

- Em **Textos da página**: título de "A noite", legendas das fotos (`Título | texto`, uma por linha, na ordem das fotos), linha de prova (vazia = não aparece), perguntas extras (`Pergunta | Resposta`) e a chamada final. As demais perguntas frequentes (horário, pagamento, crianças, grupo, regras) são montadas dos textos que já existem, para a regra não ficar escrita em dois lugares.
- Com vendas abertas e mesas livres, o topo informa quantas restam quando 40% ou mais das mesas já saíram.
- A faixa **ESGOTADO** aparece no mapa até o fim da festa quando há pelo menos uma mesa à venda e todas as mesas oferecidas pela casa estão reservadas. A função pública `rv_public_event` mostra os bloqueios como reservas. Por isso, `assets/js/reveillonAvailability.js` confere os estados em `rv_table_state`, descarta os bloqueios e exige confirmação de cada mesa ativa. Um mapa vazio, inteiramente bloqueado, com negociação pendente ou sem confirmação mantém a faixa oculta.
- Para ver os números, toque na faixa ou em **Ver os números das mesas**. A faixa passa para a área de areia. O mesmo acontece ao usar o zoom ou navegar pelas mesas com o teclado. Toque na faixa outra vez para trazê-la de volta ao centro.
- Quando a casa libera ou reserva uma mesa, o mapa recebe a alteração em tempo real. O cliente também pode tocar em **Atualizar mapa**. A página consulta novamente ao recuperar a conexão ou voltar para a aba. Se a conexão cair, o mapa oferece a atualização manual e aguarda a reconexão. A página só consulta as mesas em resposta a essas ações e aos eventos de reserva, sem consultas periódicas.
- As prévias de compartilhamento destacam a virada. A página só anuncia disponibilidade depois da consulta. Se a consulta falhar, ela retira os avisos anteriores e orienta o cliente a atualizar o mapa. Para marcar um tipo de mesa como esgotado nos cartões ou nas ofertas do evento, a página confere se a casa ofereceu pelo menos uma mesa daquele tipo e se todas as oferecidas estão reservadas.
- Se o prazo original do saldo já passou, a simulação e a pergunta sobre pagamento mostram a data anterior e orientam a confirmar o pagamento pelo WhatsApp antes de fazer nova pré-reserva. A equipe continua responsável pelos prazos. Quem já reservou pode consultar os detalhes da festa e a pré-reserva salva no aparelho durante o prazo do sinal.
- Com GA4 ativo na edição, `reveillon_sold_out_view` registra uma visualização do aviso por carregamento da página do evento. Uma mesma pessoa pode gerar várias visitas. A medição não transmite dados da reserva.
- Rode `python -B tools/reveillon_availability_browser_test.py` para simular mudanças de disponibilidade e falhas locais, sem criar reservas.
- As fotos são as do site principal (`www.sirfisher.com.br/assets/img`), exceto duas, que ficam em `assets/img`. A do cartão "DJ e cantor ao vivo" (`festa-reveillon-sir-fisher-*`) é um quadro sem legenda do reel do Réveillon 2025 (Instagram, dez/2025), com a pista cheia; o letreiro do hotel ao fundo foi apagado e a imagem foi restaurada com IA (Gemini: nitidez e borrão de movimento), mantendo cena e pessoas. A do cartão "Os fogos de toda a orla" (`fogos-orla-reveillon-sir-fisher-*`) é uma montagem: a foto do pôr do sol do site levada para a noite, sem o toldo, com janelas e fogos desenhados e finalizada com IA (Gemini) para parecer foto real, porque o Instagram não tem foto boa da queima. O original e o script estão em `site/_materiais/midia/output/reveillon/`. Trocar por foto real da virada quando houver.

## Uso no dia a dia (celular)

### Ver a situação

**Mapa**, com as cores por status:

| Cor | Significado |
|---|---|
| Branca com borda | livre |
| Amarela tracejada | em negociação (marcada à mão, sem cliente e sem prazo) |
| Laranja | pré-reserva (mostra quanto falta do prazo) |
| Vermelha | prazo vencido com pagamento parcial (decida: estender, cobrar ou cancelar) |
| Azul | sinal pago |
| Verde | quitada |
| Cinza tracejada | bloqueada |

O mapa se atualiza sozinho quando alguém reserva, inclusive pelo site.

### Registrar um pagamento (2 toques)

1. Toque na mesa.
2. Toque em **Registrar pagamento**. O valor já vem preenchido com o que falta para o sinal (ou o saldo), no Pix. Trocar para Débito/Crédito ajusta o valor sem o desconto do Pix. A data, o pagador e a observação podem ficar como estão.
3. Confira o valor recebido e toque em **Salvar pagamento**. Qualquer valor a partir de R$ 0,01 confirma o sinal, inclusive abaixo do percentual sugerido.

O status muda sozinho e o cliente recebe o e-mail de "sinal recebido" ou de "quitada".
Depois da confirmação, a ficha mostra **Sinal: Pago** e o saldo restante.
Se todos os pagamentos forem estornados, a reserva volta para pré-reserva;
um estorno parcial mantém o sinal pago enquanto restar pagamento ativo.

### PDF único para encaminhar ao cliente

Após registrar o sinal, abra a ficha e toque em **Baixar PDF completo**, na
seção **Confirmação para o cliente**. Encaminhe esse arquivo pelo WhatsApp.
O botão também atende reservas já confirmadas, inclusive as anteriores à
publicação do recurso. Disponível somente para administradores, em reservas
com status sinal pago/quitada e pelo menos um pagamento ativo. Cortesia sem
pagamento não habilita a emissão.

O nome do arquivo e o título do PDF identificam o evento, o responsável e o
código da reserva, por exemplo `Réveillon 2027 - João D'Ávila - RV-EXEMPLO.pdf`.
O download usa o nome atualizado na ficha e preserva os acentos.

O PDF reúne responsável, código, tipo e número da mesa, pessoas, data, horários,
endereço, itens incluídos, programação e crédito de consumação incluído na reserva.

- **Reserva quitada** mostra o valor antes dos descontos, cada desconto aplicado
  e o total pago. Por exemplo, uma mesa de R$ 2.800,00 com 8% de desconto no Pix
  tem R$ 224,00 de desconto e R$ 2.576,00 pagos. O documento informa que não há
  saldo a pagar e omite a cobrança. A quitação manual identifica o ajuste em
  separado do dinheiro pago.
- **Pagamento parcial** mostra quanto o cliente já pagou e quanto falta no
  cartão **ou** no Pix, com prazo, chave Pix cadastrada e orientações de pagamento.
- O desconto do Pix considera só a parte já paga por esse meio, conforme os
  valores da reserva (`paid_gross` menos `paid_net`). Se houver mais de uma
  forma de pagamento, o PDF também detalha o valor pago em cada uma.

O documento traz o contato oficial e as condições integrais da versão vinculada
à reserva. Sem versão vinculada, usa a mais recente do evento e informa a ausência
de aceite quando não registrado. Os preços e o percentual de desconto são os da
própria reserva, mesmo que o desconto atual do evento tenha mudado.

É um documento para enviar após o sinal. Não há envio automático, anexos a
e-mails ou nova emissão no pagamento do saldo. O botão permite baixar novamente
se necessário, sempre consultando a situação e os valores atuais. O documento
informa a data de emissão. Reserva cancelada/expirada ou com todos os pagamentos
estornados não pode gerar confirmação, mesmo que a ficha tenha ficado aberta.

O arquivo é criado localmente no navegador com a biblioteca `pdf-lib` 1.17.1
(mesma versão dos eventos, cópia local com licença MIT). Não cria link público,
não armazena PDFs no Supabase e não envia dados a serviços de PDF. Usa a RPC
administrativa `rv_booking_detail` e as leituras já autorizadas de `rv_events`
e `rv_terms`; sem migration, novas permissões ou alterações no envio de e-mails.
Observações internas, contatos do cliente, motivos de desconto, nomes de
pagadores/funcionários e notas dos pagamentos ficam fora do documento.

Verificação com dados fictícios e rede externa bloqueada:

```text
deno test --allow-read tools/reveillon_confirmation_test.mjs
python tools/reveillon_confirmation_browser_test.py
```

O teste de navegador gera PDFs reais, confere conteúdo e limites das páginas,
salva renderizações em `output/pdf/reveillon-confirmation/` (ignorado pelo Git)
e exercita 390px/1366px, clique repetido, cancelamento após abrir a ficha e falha
na leitura das regras. O teste de pagamentos existente continua independente.

> **Pix com desconto:** cada Pix de R$ X abate X ÷ 0,95 do valor cheio. Exemplo: mesa de R$ 2.800 com sinal de R$ 798 no Pix. Abate R$ 840 e o saldo fica R$ 1.960 no cartão, ou R$ 1.862 se também for pago no Pix.

**Como ler os valores na ficha e na lista:** o número em destaque é sempre o valor cheio (cartão). Embaixo, "ou R$ X no Pix" mostra quanto fica pagando no Pix. Em **Recebido**, "abateu R$ Y do total" aparece quando houve pagamento no Pix: o dinheiro recebido é menor que o valor que ele quitou. A conta é sempre **total − abateu = saldo**. Exemplo: total R$ 4.000,00, recebido R$ 3.680,00 no Pix, que abateu R$ 4.000,00, e saldo R$ 0,00.

### Outras ações (na folha da mesa)

- **WhatsApp:** quatro botões com mensagem pronta para o cliente: cobrar sinal, sinal recebido, lembrar saldo e confirmação final. Os textos são editáveis em Configurar → Mensagens de WhatsApp.
- **Desconto:** em % ou R$, com motivo obrigatório. Fica registrado quem aplicou.
- **Marcar quitada:** se ainda houver saldo, pede uma justificativa.
- **Alterar prazo:** qualquer data e hora até o início do evento; os botões +12h, +24h e +48h só preenchem o campo (só em pré-reserva). RPC `rv_admin_set_hold`.
- **Reativar reserva** (só em reserva expirada): para o cliente que pagou depois do prazo. A reserva volta a ser pré-reserva na **mesma mesa**, com o **valor original** e um prazo novo (atalhos +12h/+24h/+48h). Em seguida, toque em **Registrar pagamento**. Se você bloqueou a mesa para segurá-la, a ficha avisa e o bloqueio é retirado ao reativar; a marcação "em negociação" também sai. Se outra reserva já ocupa a mesa, ou se o limite de cadeiras não comportar o grupo, o painel recusa: crie uma reserva manual em outra mesa. Fica no histórico como "Reativada". RPC `rv_admin_reactivate` (migration `20261122180000` no `gestao`).
- **Marcar em negociação** (mesa livre): tira a mesa do site sem cliente e sem prazo, com uma observação opcional. Some com **Liberar mesa** ou ao **Criar reserva manual** nela. RPC `rv_admin_set_table_negotiating`.
- **Mover de mesa:** mostra o valor novo antes de confirmar se o tipo de mesa mudar.
- **Editar dados:** nome, WhatsApp, e-mail, pessoas e observações. O valor é recalculado.
- **Cancelar:** com motivo. Os pagamentos continuam registrados; a devolução, se houver, é feita por fora.
- **Estornar pagamento:** pelo link "estornar" na lista de pagamentos. Nada é apagado.

### Cliente que fechou pelo WhatsApp

Toque numa mesa livre → **Criar reserva manual**. E-mail é opcional. Dá para liberar abaixo do mínimo e marcar que o cliente aceitou os termos (mande o link de `reveillon.html`). A reserva nasce como pré-reserva, e você já pode registrar o pagamento em seguida.

### Bloquear uma mesa

Toque numa mesa livre → **Bloquear mesa** (ex.: patrocinador). No site ela aparece como reservada.

### Portaria

A aba **Portaria** mostra o responsável, a quantidade de pessoas, as observações e o saldo a receber. Use **Imprimir** para levar as observações e a coluna "Chegou" ou **CSV** para baixar a planilha.

### Lista da recepção (só admin)

Em **Resumo → Reservas** ou **Portaria**, toque em **Imprimir para recepção**. O painel consulta todas as reservas ativas, mesmo com filtros na tela, e abre a impressão em A4. Marque a chegada no quadrinho ao lado da mesa. A folha mostra o responsável, a quantidade de pessoas e a consumação total da reserva, com o crédito das cadeiras extras. Crianças de colo aparecem à parte.

A coluna **A receber** mostra o saldo no cartão e a opção no Pix quando há desconto. Fica vazia para reservas quitadas, sem saldo ou já marcadas como **Recebido** na portaria.

### Resumo e exportação (só admin)

A lista **Reservas**, no fim da aba **Resumo**, mostra a data e a hora em que cada reserva foi feita. Toque no título de qualquer coluna para ordenar; toque de novo para inverter. **Data** começa pelas mais recentes. A ordem escolhida fica salva no navegador.

A aba **Resumo** mostra: mesas vendidas por tipo, pessoas, cadeiras usadas contra o limite de 96 (laterais + centrais) e a ocupação dos bistrôs, total vendido, recebido (por forma), a receber, consumação comprometida e descontos (crianças, manuais e Pix). **Exportar CSV** gera a planilha completa para o Excel (separador `;`, vírgula decimal).

## Perfis

| | Admin | Operador | Site (público) |
|---|:---:|:---:|:---:|
| Mapa com status das mesas | ✅ | ✅ | livre / em negociação / reservada |
| Nome, pessoas e observações | ✅ | ✅ | ❌ |
| Telefone e e-mail do cliente | ✅ | ❌ | ❌ |
| Preços, valores, pagamentos e descontos | ✅ | ❌ | só a tabela de preços e a própria simulação |
| Portaria (só o saldo a receber, no Pix e no cartão) | ✅ | ✅ | ❌ |
| Resumo financeiro / CSV com valores | ✅ | ❌ | ❌ |
| Registrar pagamento e demais ações | ✅ | ❌ | ❌ |
| Configurações | ✅ | ❌ | ❌ |

Essas restrições são garantidas **no banco**, não só na tela:
- O operador não tem leitura das tabelas com valor (`rv_bookings`, `rv_payments`, `rv_lot_prices`, `rv_events`).
- `rv_staff_board` só inclui campos financeiros quando quem chama é admin. `rv_door_list` mostra a toda a equipe apenas o saldo a receber na entrada (`to_receive`, cheio, para crédito/débito, e `to_receive_pix`, com o desconto do Pix), desde 07/12/2026 a pedido do Rogério; total, sinal e pagamentos seguem só para o admin.
- Na portaria, a caixa **Recebido** (admin e operador) é só apoio para quem está na entrada: grava em `rv_door_checks` pela função `rv_door_mark`, com quem marcou e a hora. Não registra pagamento, não muda saldo nem status; desmarcar apaga a marca. Depois da festa, lançar os pagamentos de verdade em cada reserva.
- O público (chave anon) só lê `rv_table_state`, que tem id da mesa e estado, e usa as funções `rv_public_event`, `rv_simulate` e `rv_create_prebooking`.

## E-mails automáticos

Pela fila `notification_queue` e pela Edge Function `send-notifications` (a mesma da reserva comum):

| Tipo | Quando |
|---|---|
| `rv_prebooking` | ao criar a pré-reserva: chave Pix, valor do sinal e prazo |
| `rv_expiry_warning` | 12h antes de expirar, se ainda não houver pagamento |
| `rv_deposit_received` | ao registrar o primeiro pagamento positivo |
| `rv_paid_in_full` | quando fica quitada |

Liga e desliga em Configurar → Vendas e integrações ("Enviar e-mails automáticos").

## Conversões de Ads

Estão preparadas no site (GA4 `reveillon_prebooking`, Meta `Lead` com `eventID sf-rv-<id>`, ChatGPT Ads `lead_submitted`). Desde 13/11/2026 só o **GA4 está ligado**, para contar as pré-reservas por origem da visita. O evento leva o valor da mesa e o código da pré-reserva; esse valor é estimado e não é faturamento. Meta e ChatGPT Ads seguem **desligados**. Para mudar, use Configurar → Vendas e integrações. A parte servidor (CAPI) não foi ligada à fila `ad_conversion_events`; veja `future-roadmap.md`.

## Reserva comum em 31/12

A data 31/12/2026 está em `blocked_dates`. Quem escolher esse dia na reserva comum vê um aviso fixo em português ou inglês com o botão **Ver o mapa de mesas**. O texto e o link ficam em `assets/js/reservations.js`. Só a página do mapa consulta a disponibilidade do Réveillon. As demais datas especiais continuam usando `restaurant_settings.special_date_notices`.

## Parte técnica

### Arquivos SQL (ordem de aplicação)

Todos já foram aplicados no projeto `lucpxoynpvogkvzepagi`. Para um projeto novo, rode depois dos arquivos da reserva comum:

1. `supabase/reveillon-schema.sql`: tabelas, o índice único de 1 reserva ativa por mesa e a coluna `rv_booking_id` em `notification_queue`.
2. `supabase/reveillon-functions.sql`: `rv_calc_price` (função única de preço), RPCs, triggers e o job pg_cron `rv-reveillon-tick` (a cada 15 min).
3. `supabase/reveillon-rls.sql`: RLS, grants e a publicação Realtime de `rv_table_state`.
4. `supabase/reveillon-seed.sql`: evento Réveillon 2027, termos, tipos, 21 mesas (7 laterais, 9 centrais, 5 bistrôs; numeradas pela posição, bistrô com "B" e sem número repetido) e Lote 1.
5. `supabase/reveillon-integration.sql`: bloqueio de 31/12 e aviso na reserva comum.

`supabase/reveillon-tests.sql` roda todos os testes dentro de uma transação com ROLLBACK (nada fica gravado): preços, anti-colisão, expiração e permissões de anon e operador. O resultado esperado é `TODOS OS TESTES PASSARAM`.

### Reativar reserva expirada (22/11/2026)

A migration `20261122180000_reveillon_reativar_expirada.sql`, no repositório
`gestao`, cria `rv_admin_reactivate(p_booking_id, p_until, p_unblock)`, só para
administradores (`authenticated`, sem `anon`). Foi aplicada no `portal` em
22/11/2026, com a versão registrada na mesma transação. Ela não altera dados existentes.

- Aceita só reservas `expirada`. O prazo tem de ficar entre 5 minutos a partir
  de agora e o início do evento.
- Mantém mesa, lote e preços gravados na reserva (`snap_*`). Volta para
  `pre_reserva`, limpa `expired_at` e apaga o aviso de expiração já enviado,
  para o cron poder avisar de novo.
- Trava mesa, reserva e evento nessa ordem. Recusa se outra reserva ativa ocupa a
  mesa (`TABLE_TAKEN`), se a mesa está desativada ou se passa do limite de
  cadeiras (`SEAT_LIMIT`).
- Mesa bloqueada só é liberada com `p_unblock = true` (`TABLE_BLOCKED` sem ele).
  O painel envia `true` apenas quando mostrou o aviso do bloqueio. A marcação
  "em negociação" sai sem confirmação, como na reserva manual.
- Registra `reativada` no histórico, com prazo, mesa, data da expiração e
  bloqueio retirado. Não envia e-mail; o pagamento segue o fluxo normal.

`supabase/reveillon-reactivate-tests.sql` usa um evento fictício e termina em
ROLLBACK. O resultado esperado é `TESTES DA REATIVACAO PASSARAM`. O teste de
navegador simula as RPCs, bloqueia a rede externa e confere em 390px e 1366px
a reativação e a ordenação da lista:

```text
python tools/reveillon_reactivate_browser_test.py
```

### Sinal aceito abaixo do percentual sugerido (07/11/2026)

A migration `20261107175623_reveillon_any_positive_deposit.sql`, no repositório
`gestao`, foi aplicada no `portal` em 07/11/2026 e atualiza `rv_recalc_booking`
e `rv_admin_register_payment`. A regra
aceita pagamentos finitos a partir de R$ 0,01. Os cálculos de 30%, desconto Pix
e saldo continuam usando `rv_calc_price`. A quitação do total positivo e as
permissões administrativas mantêm suas regras.

A migration ajusta pré-reservas que já têm pagamento ativo, preserva os
lançamentos e registra a mudança de status no histórico. Essa correção de
registros antigos não enfileira e-mail retroativo. Em instalações sem o módulo
de Réveillon, a migration encerra sem criar objetos. Os arquivos SQL de
instalação deste repositório já contêm a regra atualizada.

`supabase/reveillon-deposit-tests.sql` testa as três formas de pagamento,
R$ 0,01, sugestão de 30%, estornos, desconto, total zero, quitação e permissões
em transação com ROLLBACK. O resultado esperado é `TESTES DO SINAL PASSARAM`.
O teste local do formulário simula as RPCs, bloqueia a rede externa e confere
390px e 1366px, incluindo o retorno de um pagamento de R$ 0,01:

```text
python tools/reveillon_payment_browser_test.py
```

### Garantias

- **Nunca 2 reservas ativas na mesma mesa:** índice único parcial `uq_rv_bookings_one_active_per_table` e trava da linha da mesa em `rv_create_prebooking`. Testado com 20 chamadas HTTP simultâneas à mesma mesa: 1 sucesso e 19 recusas "mesa acabou de ser reservada".
- **Mesmo valor em todo lugar:** simulação pública, reserva gravada e painel usam `rv_calc_price`. A reserva guarda uma cópia dos preços do lote (colunas `snap_*`).
- **Expiração:** a mesa aparece livre no segundo exato do vencimento (`rv_table_live_state`). O cron só grava o status `expirada` e manda o aviso de 12h.
- **Limite de 96 cadeiras (sem bistrô):** `rv_seat_limit_error`, com trava do evento. Testado com 7 pré-reservas simultâneas de 8 pessoas e limite em 16: 2 passaram e 5 foram recusadas.
- **Anti-abuso no site:** honeypot, 3 pedidos a cada 10 min por contato e até 3 pré-reservas abertas por telefone ou e-mail (configurável).

### Teste de concorrência (para repetir)

Com as vendas abertas, dispare 20 chamadas simultâneas a `/rest/v1/rpc/rv_create_prebooking` na mesma mesa, com a chave anon e telefones diferentes. Deve haver exatamente 1 sucesso. Depois apague as reservas de teste.

### Lugares de mesas bloqueadas

Ao bloquear uma mesa, informe a quantidade de lugares indisponíveis (sugestão: capacidade padrão). Ela pode ser alterada na ficha da mesa. Os bloqueios anteriores usam a capacidade padrão até serem ajustados. Nas mesas laterais e centrais, esses lugares contam no limite e aparecem no resumo, sem alterar o número de pessoas vendidas. Bistrôs permanecem fora do limite de cadeiras. Desbloquear libera os lugares; reativar uma reserva na própria mesa substitui o bloqueio pela quantidade da reserva.

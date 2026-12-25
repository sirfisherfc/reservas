# Guia do painel administrativo

## Acesso

`admin/index.html` — login com Google. Só entra quem tiver uma linha ativa em `app_users`. Ver "Cadastrando o primeiro administrador" em `docs/supabase.md` para o primeiro acesso.

Depois disso, o próprio admin cadastra os demais em **Usuários**: basta o e-mail do Google que a pessoa vai usar. O acesso é liberado automaticamente no primeiro login com esse e-mail — não é preciso nenhum ID técnico.

### Solicitação de acesso (autoatendimento)

Se alguém fizer login com Google sem estar cadastrado, em vez de um simples "acesso negado" o sistema registra um **pedido de acesso pendente** e mostra uma tela de "Aguardando aprovação" para a pessoa (com opção de verificar novamente depois). Esse pedido aparece na página **Usuários**, numa seção própria acima do cadastro manual, com um contador visível no menu lateral. O admin escolhe o papel (admin/operador) e aprova ou recusa ali mesmo — sem precisar que a pessoa passe o e-mail por fora.

Uma conta que já existiu e foi **desativada** por um admin não entra nesse fluxo de solicitação — continua mostrando "conta desativada", já que isso foi uma decisão deliberada, não uma pessoa nova pedindo acesso.

## Perfis

| Ação | Admin | Operador |
|---|:---:|:---:|
| Ver reservas, filtrar, criar reserva manual | ✅ | ✅ |
| Alterar status (compareceu, no-show, desistiu, cancelar) | ✅ | ✅ |
| Editar observação interna | ✅ | ✅ |
| Editar dados da reserva (nome, data, horário, pessoas...) | ✅ | ❌ |
| Exportar CSV | ✅ | ❌ |
| Configurações (parâmetros, grade de horários) | ✅ | ❌ |
| Bloqueios (dias/horários) | ✅ | ❌ |
| Gerenciar usuários | ✅ | ❌ |
| Deletar reserva | ❌ (ninguém pode) | ❌ (ninguém pode) |

Reservas nunca são apagadas fisicamente — apenas mudam de status. O histórico de todas as mudanças de status fica registrado automaticamente (data/hora e quem alterou: cliente, operador, admin ou sistema).

## Páginas

- **Dashboard** — indicadores do dia (reservas, confirmadas, canceladas, no-show, compareceu, pessoas previstas por horário) e lista rápida das próximas reservas de hoje.
- **Reservas** — lista com filtros (hoje / amanhã / próximos 7 dias / todas, status, busca por nome/telefone/código), criação manual, detalhe com histórico e ações de status.
- **Configurações** (admin) — parâmetros gerais do site e a grade de horários recorrente por dia da semana.
- **Bloqueios** (admin) — bloqueio pontual de um dia inteiro ou de uma faixa de horário (inicial/final) numa data específica (eventos, manutenção, datas comemorativas). A faixa bloqueia de uma vez todos os horários já configurados na grade daquele dia da semana dentro do intervalo escolhido.
- **Usuários** (admin) — cadastro e gestão de administradores/operadores.
- **Réveillon** — venda das mesas numeradas da noite de 31/12: mapa com status, pagamentos, portaria, resumo financeiro e configurações do evento. Admin vê e faz tudo; operador vê só o mapa (status, nome, pessoas, observações) e a portaria, **sem valores**. Manual completo em [`reveillon.md`](reveillon.md).

## Ordenação e páginas em Reservas

A página abre em **Hoje**, ordenada por data e horário da reserva. **Todas** começa pelos cadastros mais recentes. Clique no cabeçalho de uma coluna para ordenar e clique de novo para inverter o sentido. A seta indica a ordem atual.

**Anterior** e **Próxima** navegam pelos resultados de 20 em 20. O total junto à busca e à paginação considera todos os resultados do filtro. Alterar a classificação ou um filtro volta para a primeira página.

## Configurações disponíveis

Tudo em **Configurações > Parâmetros gerais** é editável sem mexer em código:

- Capacidade total da casa e percentual reservável (informativo/marketing).
- Mínimo e máximo de pessoas por reserva feita pelo site.
- Horário de corte para reserva no mesmo dia.
- Dias de antecedência permitidos para reserva.
- Tolerância de chegada (minutos) e tempo de liberação da mesa sem check-in.
- Duração média da mesa após a reserva e margem de segurança antes da reserva (ver "Janela de ocupação" abaixo).
- Número de WhatsApp e mensagem padrão usada nos links.

**Grade de horários**: escolha o dia da semana e edite, por horário, se está habilitado, o máximo de pessoas e o máximo de reservas simultâneas. Para fechar um dia da semana inteiro (ex.: às segundas), desabilite todos os horários daquele dia. Para bloquear um horário recorrente só em alguns dias (ex.: sábado e domingo às 17h30), desabilite apenas essa linha nesses dias. Bloqueios pontuais (uma data específica) ficam em **Bloqueios**, não aqui.

### Janela de ocupação (duração + margem de segurança)

Cada reserva ocupa uma janela de tempo, não só o horário exato: **margem de segurança antes** + **duração da mesa depois**. Com os padrões (60 min / 120 min), uma reserva às 18h ocupa a casa das 17h às 20h — ou seja, reservas em horários vizinhos (17h30, 19h, 19h30...) competem pelo mesmo limite de pessoas/reservas configurado na grade para esses horários, porque as janelas se sobrepõem. Isso evita que o sistema aceite reservas demais em horários próximos, mesmo que cada um individualmente pareça ter vaga. Ajuste os dois valores em Configurações conforme a realidade da casa (mesas que giram mais rápido podem reduzir a duração, por exemplo).

### Regra importante sobre reservas manuais (painel)

Selecione a data no calendário ou digite em **DD/MM/AAAA**. O painel mostra a
data por extenso e pede um ano de quatro dígitos na criação e na edição.

Quando o **admin ou operador** cria uma reserva manual, os limites pensados para o público (mínimo/máximo de pessoas, corte de mesmo dia, antecedência) **não se aplicam** — pressupõe-se que um humano já conversou com o cliente (por telefone/WhatsApp) e está registrando algo já combinado, incluindo grupos grandes. Os limites físicos continuam valendo sempre para todo mundo: dia bloqueado, horário bloqueado, e o limite de pessoas/reservas por horário da grade.

## Status de uma reserva

Ao abrir o **Dashboard** ou **Reservas**, administradores e operadores devem
registrar **Compareceu** ou **Não compareceu** para cada reserva ainda
confirmada cujo horário passou há pelo menos uma hora. A fila inclui reservas
com data a partir de sete dias atrás e segue o horário de Fortaleza. O painel
registra quem respondeu. Para acessar a tela antes de concluir a fila, use
**Responder depois**. O total em aberto fica no topo com o botão
**Revisar comparecimentos**. O card reaparece na próxima abertura enquanto
houver pendências.

O card mostra uma reserva por vez, com nome, data, horário e quantidade de
pessoas. O histórico registra o desfecho, quem respondeu e quando.

Reservas confirmadas anteriores a esse período aparecem como **Sem registro
de presença**. O status gravado permanece disponível para revisão quando a
equipe consegue verificar o que ocorreu.

Após sete dias da data da reserva, operadores veem código, data, horário,
pessoas, status e origem. Nome, telefone, e-mail e observações ficam
disponíveis a administradores. A busca do operador localiza reservas antigas
pelo código.

`confirmada` → (automático ao criar) · `cancelada_cliente` (via link público) · `cancelada_restaurante` · `compareceu` · `no_show` · `desistiu` · `recusada`.

Só reservas com status `confirmada` ocupam a disponibilidade dos horários.

## Réveillon

O réveillon tem módulo próprio (tabelas `rv_*`, página `reveillon.html`, painel `admin/reveillon.html`) e **não altera** a reserva comum: lá continua sem mesa e com confirmação automática. A noite de 31/12/2026 está bloqueada em **Bloqueios**, e quem escolhe essa data no site vê o link para a página do réveillon (configuração `special_date_notices`). Passo a passo de uso no celular: [`reveillon.md`](reveillon.md).

## Mensagem em uma data bloqueada

Uma data em **Bloqueios** mostra ao cliente "Nenhum horário disponível". A configuração `special_date_notices` troca essa frase por uma mensagem própria da data. Em 1º e 2/01/2027, ela informa que a casa abre e atende só por ordem de chegada. O painel não tem tela para essa lista; o SQL aplicado está em [`supabase/avisos-datas.sql`](../supabase/avisos-datas.sql).

## Exportação CSV

O botão **Exportar CSV** em Reservas (só admin) exporta as linhas da página atual, com os filtros e a classificação escolhidos.

# Publicação do portal de reservas no Cloudflare Pages

Desde 11/12/2026, `reservas.sirfisher.com.br` está associado ao projeto
`sirfisher-reservas`, com CNAME para `sirfisher-reservas.pages.dev`, proxy ativo
e TLS Full (strict). O domínio, as URLs de OAuth e o backend Supabase são os
mesmos. A migração recuperou o portal após o certificado da origem GitHub
Pages vencer e o GitHub informar `bad_authz`. O GitHub Pages permanece
configurado como origem histórica. A publicação que atende o domínio público
é a do Cloudflare Pages.

## Publicar uma revisão

1. Na raiz do workspace, confirme a revisão e sincronize `reservas/main`.
2. Execute `python -B reservas/tools/publicar_cloudflare.py` para enviar a
   revisão local à branch Cloudflare `validar-portal`. Confira a URL de prévia
   retornada. O script usa a credencial gerenciada do workspace e empacota a
   revisão Git, com páginas públicas, painel estático e assets. O pacote exclui
   documentação interna, SQL, ferramentas e arquivos locais.
3. Quando a revisão aprovada já estiver em `origin/main`, execute
   `python -B reservas/tools/publicar_cloudflare.py --producao`. O script
   confere o projeto, a revisão remota e o domínio ativo. O push sozinho
   atualiza o código no GitHub. A publicação do portal usa este comando até
   haver uma integração de deploy com credencial própria e restrita no CI.
4. Confira o deploy e os fluxos abaixo no domínio oficial. Para reverter
   publicações defeituosas, selecione a publicação anterior no Cloudflare
   Pages e use **Rollback to this deployment**. A origem GitHub Pages tinha
   certificado vencido durante a migração e voltar o DNS para ela não é uma
   reversão válida sem antes verificar o certificado e HTTP.

## Verificar prévia e produção

- Confira HTTP 200 na raiz, em `/?lang=en`, em `robots.txt`, em `sitemap.xml`,
  em `reveillon.html` e nos módulos JS do formulário. O idioma inglês usa
  `?lang=en`. Um caminho inexistente deve responder 404.
- Confira a integridade dos arquivos diante do pacote e a preservação de UTMs
  ao trocar o idioma. A prévia e o host técnico têm `X-Robots-Tag: noindex`.
  O domínio oficial pode ser indexado nas páginas públicas.
- Abra `/admin/` e `/admin/dashboard.html`. Confira o login em sessão
  autorizada no domínio oficial. A autenticação permanece no Supabase e as
  regras de acesso permanecem no banco. A extensão `.html` pode ser removida
  pelo redirecionamento do Pages, preservando os parâmetros.
- Use somente um token sintético para a checagem de URL de cancelamento.
  `cancelar.html?t=synthetic-preview-only&lang=en` deve manter a query ao
  redirecionar para `/cancelar`. As rotas de cancelamento e administração têm
  `noindex`. O teste do fluxo completo usa a fixture local.
- Escolha uma data e quantidade de pessoas para conferir o carregamento de
  horários, sem criar uma reserva real. A suíte Python
  `tools/reservation_funnel_browser_test.py` testa confirmação e cancelamento
  com RPCs simulados.
- Confira que `/.env.local`, `/docs/setup.md`, `/tools/preparar_cloudflare.py`
  e `/supabase/config.toml` devolvem 404.

Em 11/12, a validação da associação do domínio ficou pendente por alguns
instantes após a mudança de CNAME. O retry de validação do próprio domínio no
Pages ativou o vínculo sem alterar o modo TLS da zona.

[Domínios personalizados](https://developers.cloudflare.com/pages/configuration/custom-domains/) · [Repetir validação](https://developers.cloudflare.com/api/pages/domains/validation/methods/retry/) · [Rollback](https://developers.cloudflare.com/pages/configuration/rollbacks/)

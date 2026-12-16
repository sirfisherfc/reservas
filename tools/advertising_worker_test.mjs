import { importConversionWorker } from './conversion_worker_fixture.mjs';
Deno.test('worker exige consentimento atualizado para Meta/OpenAI e envia GA4 sem personalizacao', async () => {
  const original = { serve: Deno.serve, envGet: Deno.env.get, fetch: globalThis.fetch };
  let handler;
  const sent=[], finalized=[];
  const bookingId = '11111111-1111-4111-8111-111111111111';
  const staffId = '22222222-2222-4222-8222-222222222222';
  const recent = Math.floor(Date.now() / 1000) - 30;
  let lookups = 0;
  const row={event_name:'schedule',event_id:'fixture',email:'fixture@example.invalid',phone:null,
    oppref:null,external_id:'fixture',party_size:2,landing_url:'https://example.invalid/',
    occurred_at:new Date(Date.now()-1000).toISOString()};
  globalThis.__consentWorker={client:{
    from(table) {
      return { select(columns) { return { async in(key, ids) {
        if (table !== 'reservations' || columns !== 'id,source,utm_source,utm_medium,utm_campaign'
          || key !== 'id' || ids.join() !== [bookingId, staffId].join()) throw new Error('Consulta indevida');
        lookups++;
        return { data: [
          { id: bookingId, source: 'public_site', utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'sf_beira_mar_202612' },
          { id: staffId, source: 'admin', utm_source: 'instagram', utm_medium: 'paid_social', utm_campaign: 'sf_criativos_jan27' },
        ] };
      } }; } };
    },
    async rpc(name,args){
    if(name==='fn_advertising_event_allowed') return {data:args.p_queue_id.endsWith('-ok'),error:null};
    if(name==='fn_finalize_openai_ads_conversion'){finalized.push(args);return {error:null};}
    if(name==='fn_claim_pending_openai_ads_conversions')return {data:[{...row,queue_id:'openai-ok'},{...row,queue_id:'openai-denied'}]};
    if(name==='fn_claim_pending_meta_conversions')return {data:[{...row,queue_id:'meta-ok'},{...row,queue_id:'meta-denied'}]};
    if(name==='fn_claim_pending_ga4_conversions')return {data:[
      {...row,queue_id:'ga',event_id:'sf-ga4-vr-'+bookingId,client_id:'123.456',session_id:String(recent-86400)},
      {...row,queue_id:'staff',event_id:'sf-ga4-vr-'+staffId,client_id:'123.457',session_id:String(recent)},
      {...row,queue_id:'legacy',client_id:'123.458',session_id:String(recent+3600)},
    ]};
    throw new Error('Unexpected RPC '+name);
  }}};
  try {
    Deno.env.get=(key)=>key==='OPENAI_ADS_TRIGGER_SECRET'?'fixture-trigger':'fixture-config';
    Deno.serve=(callback)=>{handler=callback;};
    globalThis.fetch=async(url,options)=>{sent.push({url,body:JSON.parse(options.body)});return new Response('{}',{status:200});};
    await importConversionWorker('__consentWorker');
    const response=await handler(new Request('https://example.invalid',{method:'POST',headers:{'x-openai-ads-secret':'fixture-trigger'},body:'{}'}));
    const result=await response.json();
    if(result.sent!==5||result.failed!==2||sent.length!==5)throw new Error('Enviou publicidade sem consentimento');
    const [ga, staff, unknown] = sent.filter(x=>x.url.includes('google-analytics.com')).map(x=>x.body);
    const params = ga.events[0].params;
    if (lookups !== 1 || ga.events[0].name !== 'visit_realized' || params.sf_booking_channel !== 'google_ads'
      || params.sf_booking_campaign !== 'sf_beira_mar_202612' || 'session_id' in params
      || ga.timestamp_micros !== Date.parse(row.occurred_at) * 1000) throw new Error('Origem ou data da visita incorreta');
    if (staff.events[0].params.sf_booking_channel !== 'staff' || 'sf_booking_campaign' in staff.events[0].params
      || staff.events[0].params.session_id !== recent) throw new Error('Atribuiu à mídia uma reserva da equipe');
    if (unknown.events[0].params.sf_booking_channel !== 'unknown' || 'session_id' in unknown.events[0].params)
      throw new Error('Inventou sessão ou canal');
    if (JSON.stringify(ga).includes(bookingId) || JSON.stringify(ga).includes('fixture')) throw new Error('Dados da reserva no GA4');
    if(ga.non_personalized_ads!==true||ga.consent.ad_user_data!=='DENIED'||ga.consent.ad_personalization!=='DENIED')throw new Error('GA4 sem restricao publicitaria');
    const meta=sent.find(x=>x.url.includes('facebook.com')).body.data[0];
    if('value' in meta.custom_data||'currency' in meta.custom_data)throw new Error('Receita presumida');
    if(finalized.filter(x=>x.p_status==='failed').length!==2)throw new Error('Recusa ignorada');
  } finally {
    Deno.serve=original.serve;Deno.env.get=original.envGet;globalThis.fetch=original.fetch;
    delete globalThis.__consentWorker;
  }
});

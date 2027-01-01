"""Mapa e aviso de 31/12. Usa RPC local simulado e bloqueia a rede externa."""
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from reservation_funnel_browser_test import QuietHandler, ROOT

STUB = """
const params = new URLSearchParams(location.search);
window.states = params.has('offline') ? null : ['reservada', 'reservada', 'bloqueada'];
window.calls = 0;
window.stateCalls = 0;
window.due = params.get('due') || '2026-12-20';
window.salesOpen = true;
window.endsAt = '2027-01-01T05:00:00Z';
window.ga4 = true;
export const supabase = {
  from(table) { return {select(){return {async eq(){
    if (table !== 'rv_table_state') return {data:[]};
    window.stateCalls++;
    if (window.failState) throw Error('Sem confirmação');
    return {data:window.states.map((state,i)=>({table_id:i+1,state}))};
  }}}} },
  channel(){return {on(_,__,cb){window.notify=cb;return this},subscribe(cb){window.statusChange=cb;cb('SUBSCRIBED')}}},
  async rpc(name){
    if (name === 'rv_simulate') return {data:{valid:true,price:{},after_deposit:{},
      hold_expires_at_preview:'2026-12-30T15:00:00Z',balance_due_date:window.due,deposit_pct:30}};
    if (name !== 'rv_public_event') throw Error(name);
    window.calls++;
    if (!window.states) throw Error('Sem rede');
    return {data:{
      event:{id:1, slug:'reveillon-2027', name:'Réveillon 2027', timezone:'America/Fortaleza', sales_open:window.salesOpen,
        starts_at:'2026-12-31T23:00:00Z', ends_at:window.endsAt, tracking:{ga4:window.ga4},
        balance_due_date:window.due, whatsapp_number:'5585988544274',
        texts:{balance_note:'O saldo pode ser pago até {balance_due_date}.',hero_title:'Festa',group_note:'Mesas vizinhas',
        final_title:'Escolha sua mesa',final_subtitle:'Faça a pré-reserva'}},
      types:[{id:1,name:'Central',table_price:100,included_people:4,max_people:8,min_people:1}],
      tables:window.states.map((state,i)=>({id:i+1,label:String(i+1),type_id:1,
        state:state==='bloqueada'?'reservada':state,
        shape:'rect',x:200+i*180,y:400,w:90,h:60}))
    }};
  }
};
"""


def run():
    html = (ROOT / 'reveillon.html').read_text(encoding='utf-8').lower()
    assert 'esgotad' not in html and 'schema.org/soldout' not in html and 'schema.org/instock' not in html
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(ROOT)))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_port}'

    def route(r):
        if r.request.url.startswith(base + '/assets/js/supabaseClient.js'):
            r.fulfill(content_type='application/javascript', body=STUB)
        elif r.request.url.startswith(base + '/'):
            r.continue_()
        else:
            r.abort()

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            context = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True,
                                          has_touch=True, timezone_id='America/Fortaleza')
            context.route('**/*', route)
            context.add_init_script("document.cookie='sf_advertising_v2=denied; Path=/'")
            page = context.new_page()
            page.clock.install(time=datetime(2026, 12, 28, 15, tzinfo=timezone.utc))
            errors = []
            page.on('pageerror', lambda error: errors.append(error))
            banner = page.locator('#map-sold-out')
            title = page.locator('#hero-title')
            event = page.locator('#event-jsonld')
            refresh = page.get_by_role('button', name='Atualizar mapa')

            def check_idle():
                before = page.evaluate('[calls,stateCalls]')
                page.clock.fast_forward(65000)
                assert page.evaluate('[calls,stateCalls]') == before, 'Consulta periódica inesperada'

            page.goto(base + '/reveillon.html?offline')
            expect(page.locator('#load-error')).to_be_visible()
            expect(title).to_have_text('Mapa das mesas')
            expect(banner).to_be_hidden()
            page.evaluate("states=['livre']")
            check_idle()
            expect(page.locator('#load-error')).to_be_visible()
            refresh.click()
            expect(title).to_have_text('Festa')
            expect(page.locator('.rv-table--livre')).to_have_count(1)
            check_idle()

            # A perda da conexão em tempo real não cria uma sequência de consultas.
            page.evaluate("statusChange('CHANNEL_ERROR'); states=['reservada']")
            expect(page.locator('#map-status')).to_contain_text('tempo real parou')
            check_idle()
            expect(banner).to_be_hidden()
            before = page.evaluate('calls')
            refresh.click()
            expect(banner).to_be_visible()
            assert page.evaluate('calls') == before + 1
            for status in ('CLOSED', 'TIMED_OUT'):
                page.evaluate(f"statusChange('{status}')")
                check_idle()
            page.evaluate("states=['livre']; statusChange('SUBSCRIBED')")
            expect(banner).to_be_hidden()
            expect(page.locator('#map-status')).to_be_empty()

            # A própria data de vencimento ainda vale, inclusive no fim do dia em Fortaleza.
            page.goto(base + '/reveillon.html?due=2026-12-28')
            page.wait_for_function("typeof window.notify === 'function'")
            page.evaluate("states=['livre']; notify()")
            page.locator('.rv-table--livre').click()
            expect(page.locator('#sim-plan')).to_contain_text('Saldo até 28/12/2026')
            expect(page.locator('#balance-notice')).to_be_hidden()
            expect(page.locator('#faq-list')).to_contain_text('O saldo pode ser pago até 28/12/2026.')

            page.goto(base + '/reveillon.html')
            expect(banner).to_have_count(1)
            expect(banner).to_be_visible()
            expect(banner).to_have_text('ESGOTADO')
            expect(title).to_have_text('Mesas esgotadas')
            assert 'Mesas esgotadas' in page.title()
            assert 'esgotadas' not in page.locator('meta[property="og:title"]').get_attribute('content')
            assert 'SoldOut' in page.locator('#event-jsonld').text_content()
            expect(page.locator('#group-note')).to_be_hidden()
            expect(page.locator('#final-cta')).to_have_attribute('href', '#evento')
            expect(page.locator('#final-whatsapp')).to_have_attribute(
                'href', page.locator('#footer-whatsapp').get_attribute('href'))
            assert 'wa.me/5585988544274' in page.locator('#footer-whatsapp').get_attribute('href')
            toggle = page.locator('#map-toggle')
            expect(toggle).to_have_attribute('aria-expanded', 'true')
            banner.tap()
            expect(toggle).to_have_attribute('aria-expanded', 'false')
            page.evaluate("notify()")
            page.clock.run_for(600)
            expect(toggle).to_have_attribute('aria-expanded', 'false')
            toggle.press('Enter')
            expect(toggle).to_have_attribute('aria-expanded', 'true')
            page.locator('.rv-table').first.focus()
            expect(toggle).to_have_attribute('aria-expanded', 'false')
            toggle.tap()
            width = page.locator('#rv-map').bounding_box()['width']
            page.locator('[data-zoom=in]').click()
            expect(toggle).to_have_attribute('aria-expanded', 'false')
            assert page.locator('#rv-map').bounding_box()['width'] > width
            page.locator('[data-zoom=out]').click()
            page.evaluate("states[0]='livre'; notify()")
            expect(banner).to_be_hidden()
            expect(toggle).to_be_hidden()
            expect(title).to_have_text('Festa')
            assert 'esgotadas' not in page.title()
            assert 'InStock' in page.locator('#event-jsonld').text_content()
            expect(page.locator('#sticky-cta')).to_have_text('Escolher minha mesa')
            page.locator('.rv-table--livre').click()
            expect(page.locator('#mesa')).to_be_visible()
            expect(page.locator('#balance-notice')).to_contain_text('terminou em 20/12/2026')
            expect(page.locator('#faq-list')).to_contain_text('terminou em 20/12/2026')
            for link in ('#balance-notice a', '#faq-list a'):
                expect(page.locator(link)).to_have_attribute('href', 'https://www.sirfisher.com.br/whatsapp/')
            expect(page.locator('#sim-plan')).not_to_contain_text('Saldo até')
            expect(page.locator('#sim-plan')).to_contain_text('Sinal de 30% até 30/12 às 12:00')
            expect(page.locator('#submit-btn')).to_be_enabled()
            page.evaluate("states=null; notify()")
            expect(page.locator('#load-error')).to_be_visible()
            expect(page.locator('#mesa')).to_be_hidden()
            expect(page.locator('#hero-availability')).to_be_hidden()
            assert 'InStock' not in event.text_content()
            check_idle()
            page.evaluate("states=['livre']")
            refresh.click()
            expect(page.locator('#mesa')).to_be_visible()
            page.evaluate("states[0]='reservada'; notify()")
            expect(banner).to_be_visible()
            expect(toggle).to_have_attribute('aria-expanded', 'true')
            expect(page.locator('#mesa')).to_be_hidden()
            assert page.evaluate("dataLayer.filter(e=>e[1]==='reveillon_sold_out_view').length") == 1
            page.evaluate("failState=true; notify()")
            expect(banner).to_be_hidden()
            assert 'SoldOut' not in event.text_content()
            expect(page.locator('#types-cards')).not_to_contain_text('Esgotadas')
            page.evaluate("failState=false")
            check_idle()
            expect(page.locator('#map-status')).to_contain_text('Atualize o mapa')
            refresh.click()
            expect(banner).to_be_visible()
            for state in ("['negociacao','reservada']", "['bloqueada','bloqueada']", '[]', 'null'):
                page.evaluate(f'window.states={state}; notify()')
                expect(banner).to_be_hidden()
                assert 'esgotadas' not in page.title()
                assert 'SoldOut' not in event.text_content()
                expect(page.locator('#types-cards')).not_to_contain_text('Esgotadas')
                page.evaluate("states=['reservada']; notify()")
                expect(banner).to_be_visible()
            page.evaluate("salesOpen=false; states=['livre']; notify()")
            expect(title).to_have_text('Vendas encerradas')
            expect(banner).to_be_hidden()
            page.evaluate("states=['reservada']; endsAt=new Date(Date.now()+4000).toISOString(); notify()")
            expect(banner).to_be_visible()
            page.clock.fast_forward(5000)
            expect(banner).to_be_hidden()
            expect(page.locator('#archive-message')).to_contain_text('A festa terminou')
            expect(page.locator('#rv-sale')).to_be_hidden()
            expect(event).to_have_count(0)
            page.evaluate("""localStorage.setItem('sf_rv_last_booking',JSON.stringify({
              public_code:'TESTE',hold_expires_at:'2026-12-30T12:00:00Z',price:{},table_label:'1'
            }))""")
            page.reload()
            expect(page.locator('#my-booking-link')).to_contain_text('TESTE')
            expect(page.locator('#sucesso')).to_be_visible()
            expect(banner).to_be_visible()
            for lang, neutral in [('pt', 'Consulte o mapa de mesas do Réveillon.'),
                                  ('en', "Check the New Year's Eve table map for availability.")]:
                page.goto(base + '/?lang=' + lang)
                page.locator('#date[min]').wait_for()
                page.locator('#party_size').fill('12')
                page.locator('#date').fill('2026-12-31')
                slots = page.locator('#slots-container')
                expect(slots.locator('p')).to_have_text(neutral)
                expect(slots.locator('a')).to_have_attribute('href', './reveillon.html?evento=reveillon-2027#mapa')
                expect(page.locator('#submit-btn')).to_be_disabled()
                slots.locator('a').focus()
                page.evaluate("states=['livre']; document.dispatchEvent(new Event('visibilitychange'))")
                page.evaluate("window.dispatchEvent(new Event('online'))")
                check_idle()
                expect(slots.locator('p')).to_have_text(neutral)
                expect(slots.locator('a')).to_be_focused()
                page.evaluate("states=null")
                page.locator('#party_size').fill('2')
                expect(slots.locator('p')).to_have_text(neutral)
                check_idle()
                page.locator('#date').fill('')
                expect(slots).not_to_contain_text(neutral)
                assert page.evaluate('[calls,stateCalls]') == [0, 0]
            page.clock.set_system_time('2027-01-01T04:59:55Z')
            page.goto(base + '/reveillon.html?offline')
            expect(page.locator('#load-error')).to_be_visible()
            page.clock.fast_forward(6000)
            expect(page.locator('#rv-archive')).to_be_visible()
            expect(page.locator('#rv-sale')).to_be_hidden()
            page.clock.set_fixed_time('2027-01-01T05:00:00Z')
            for path in ['/reveillon.html', '/reveillon.html?evento=reveillon-2027#mapa']:
                page.goto(base + path)
                expect(page.locator('#rv-archive')).to_be_visible()
                expect(page.locator('#rv-map, #rv-form, #event-jsonld')).to_have_count(0)
                assert page.evaluate("typeof window.calls === 'undefined'")
                assert 'pré-reserva' not in page.locator('body').inner_text()
            assert not errors, errors
            browser.close()
            print('REVEILLON_MAPA_DISPONIBILIDADE_E_AVISOS_OK')
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    run()

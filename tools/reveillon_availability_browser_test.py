"""Mapa e aviso de 31/12. Usa RPC local simulado e bloqueia a rede externa."""
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from reservation_funnel_browser_test import QuietHandler, ROOT

STUB = """
window.states = ['reservada', 'reservada', 'bloqueada'];
window.salesOpen = true;
window.endsAt = '2027-01-01T05:00:00Z';
window.ga4 = true;
export const supabase = {
  from(table) { return {select(){return {async eq(){
    if (table !== 'rv_table_state') return {data:[]};
    if (window.failState) throw Error('Sem confirmação');
    return {data:window.states.map((state,i)=>({table_id:i+1,state}))};
  }}}} },
  channel(){return {on(_,__,cb){window.notify=cb;return this},subscribe(){}}},
  async rpc(name){
    if (name === 'rv_simulate') return {error: {message:'Simulação local'}};
    if (name !== 'rv_public_event') throw Error(name);
    if (!window.states) throw Error('Sem rede');
    return {data:{
      event:{id:1, name:'Réveillon 2027', timezone:'America/Fortaleza', sales_open:window.salesOpen,
        starts_at:'2026-12-31T23:00:00Z', ends_at:window.endsAt, tracking:{ga4:window.ga4},
        whatsapp_number:'5585988544274', texts:{hero_title:'Festa',group_note:'Mesas vizinhas',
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
            page.goto(base + '/reveillon.html')
            banner = page.locator('#map-sold-out')
            title = page.locator('#hero-title')
            expect(banner).to_have_count(1)
            expect(banner).to_be_visible()
            expect(banner).to_have_text('ESGOTADO')
            expect(title).to_have_text('Mesas esgotadas')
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
            assert 'InStock' in page.locator('#event-jsonld').text_content()
            expect(page.locator('#sticky-cta')).to_have_text('Escolher minha mesa')
            page.locator('.rv-table--livre').click()
            expect(page.locator('#mesa')).to_be_visible()
            page.evaluate("states[0]='reservada'; notify()")
            expect(banner).to_be_visible()
            expect(toggle).to_have_attribute('aria-expanded', 'true')
            expect(page.locator('#mesa')).to_be_hidden()
            assert page.evaluate("dataLayer.filter(e=>e[1]==='reveillon_sold_out_view').length") == 1
            page.evaluate("failState=true; notify()")
            expect(banner).to_be_hidden()
            page.evaluate("failState=false; notify()")
            expect(banner).to_be_visible()
            for state in ("['negociacao','reservada']", "['bloqueada','bloqueada']", '[]', 'null'):
                page.evaluate(f'window.states={state}; notify()')
                expect(banner).to_be_hidden()
                page.evaluate("states=['reservada']; notify()")
                expect(banner).to_be_visible()
            page.evaluate("salesOpen=false; states=['livre']; notify()")
            expect(title).to_have_text('Vendas encerradas')
            expect(banner).to_be_hidden()
            page.evaluate("states=['reservada']; endsAt=new Date(Date.now()+4000).toISOString(); notify()")
            expect(banner).to_be_visible()
            page.clock.fast_forward(5000)
            expect(banner).to_be_hidden()
            expect(title).to_have_text('Evento encerrado')
            page.evaluate("""localStorage.setItem('sf_rv_last_booking',JSON.stringify({
              public_code:'TESTE',hold_expires_at:'2026-12-30T12:00:00Z',price:{},table_label:'1'
            }))""")
            page.reload()
            expect(page.locator('#my-booking-link')).to_contain_text('TESTE')
            expect(page.locator('#sucesso')).to_be_visible()
            expect(banner).to_be_visible()
            for lang, sold, free in [('pt', 'esgotadas', 'mesas livres'), ('en', 'sold out', 'available tables')]:
                page.goto(base + '/?lang=' + lang)
                page.locator('#party_size').fill('12')
                page.locator('#date').fill('2026-12-31')
                expect(page.locator('#slots-container')).to_contain_text(sold)
                expect(page.locator('#submit-btn')).to_be_disabled()
                page.evaluate("states[0]='livre'")
                page.locator('#party_size').fill('2')
                expect(page.locator('#slots-container')).to_contain_text(free)
            assert not errors, errors
            browser.close()
            print('REVEILLON_MAPA_DISPONIBILIDADE_E_AVISOS_OK')
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    run()

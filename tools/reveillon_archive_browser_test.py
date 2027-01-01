"""Passagem da venda ao histórico. Dados fictícios e rede local."""
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from reveillon_reception_browser_test import ROOT, BASE

CLIENT = """
const role = new URLSearchParams(location.search).get('role') || 'admin';
window.calls = [];
const event = {id:1, name:'Réveillon 2027', slug:'reveillon-2027', timezone:'America/Fortaleza',
  starts_at:'2026-12-31T23:00:00Z', ends_at:'2027-01-01T05:00:00Z'};
export const supabase = {
  auth:{async getSession(){return {data:{session:{user:{id:1}}}}}},
  from(name){
    const q = {
      data:[], select(){return this}, eq(){return this}, order(){return this}, limit(){return this},
      async maybeSingle(){return {data:{role, active:true, name:'Teste'}}},
      async single(){return {data:event}}
    };
    return q;
  },
  async rpc(name, opts){
    window.calls.push(name);
    if (name === 'fn_claim_app_user') return {};
    if (name !== 'rv_booking_detail' && opts.p_slug !== event.slug) throw Error('Edição incorreta');
    const data = {
      rv_staff_board: {event, types:[],tables:[], now:new Date().toISOString()},
      rv_admin_summary: {totals:{bookings_sold:1, bookings_paid_in_full:1},by_type:[]},
      rv_admin_export: [{id:1,mesa:'B13',codigo:'EXEMPLO',responsavel:'Teste',status:'quitada'},
        {id:2,mesa:'B14',codigo:'INATIVA',responsavel:'Encerrada',status:'cancelada'}],
      rv_door_list: [{table_label:'B13',public_code:'EXEMPLO',status:'quitada',customer_name:'Teste',
        people:2, adults:2, children:0, to_receive:0, door_received_at:'2026-12-31T23:30:00Z'}],
      rv_booking_detail: {id:1, table_label:'B13', public_code:'EXEMPLO', status:'quitada',
        customer_name:'Teste',price:{},payments:[{amount:1,paid_at:'2026-12-31T23:30:00Z'}],history:[]}
    };
    if (!(name in data)) throw Error(name);
    return {data:data[name]};
  }
};
"""


def route(req):
    url = req.request.url
    path = urlsplit(url).path
    if not url.startswith(BASE + '/'):
        req.fulfill(status=204)
    elif path == '/assets/js/supabaseClient.js':
        req.fulfill(content_type='application/javascript', body=CLIENT)
    else:
        req.fulfill(path=ROOT / path.lstrip('/'))


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge', headless=True)
        for width in (390, 1366):
            page = browser.new_page(viewport={'width':width, 'height':850})
            errors = []
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            page.route('**/*', route)
            page.clock.set_fixed_time('2027-01-01T05:00:00Z')
            page.goto(BASE + '/admin/reveillon.html?historico')
            expect(page.locator('#sidebar a.is-active')).to_have_text('Eventos anteriores')
            expect(page.locator('#sidebar')).not_to_contain_text('Réveillon')
            expect(page.locator('#archive-notice')).to_be_visible()
            expect(page.locator('#list-tbody tr')).to_have_count(2)
            page.locator('#list-tbody tr').first.click()
            expect(page.locator('#sheet-mount')).to_contain_text('Pagamentos')
            expect(page.locator('#pay-btn,[data-act],[data-void],#reactivate-btn')).to_have_count(0)
            page.locator('.js-sheet-close').click()
            page.locator('[data-tab="portaria"]').click()
            expect(page.locator('#door-tbody')).to_contain_text('Recebido')
            expect(page.locator('#door-tbody input,[data-print-reception]')).to_have_count(0)
            page.locator('[data-tab="config"]').click()
            expect(page.locator('#config-root')).to_contain_text('Vendas encerradas')
            expect(page.locator('#c-name')).to_be_disabled()
            expect(page.locator('#config-root button')).to_have_count(0)
            page.locator('[data-tab="mapa"]').click()
            expect(page.locator('#rv-map')).to_be_visible()
            assert not errors, errors
            page.goto(BASE + '/admin/reveillon.html?role=operador')
            expect(page.locator('body')).to_contain_text('exclusiva para administradores')
            assert page.evaluate('calls') == ['fn_claim_app_user']
            links = page.evaluate("""async () => {
                const { mountLayout } = await import('/assets/js/adminGuard.js');
                document.body.innerHTML = '<nav id="sidebar"></nav>';
                await mountLayout({role:'operador',name:'Teste'},'reservas');
                return document.querySelector('#sidebar').innerText;
            }""")
            assert 'Reservas' in links and 'Eventos anteriores' not in links and 'Réveillon' not in links
            assert not errors, errors
            page.close()
        browser.close()
        print('Arquivo em 390px e 1366px aprovado. Operador sem acesso pela interface.')


if __name__ == '__main__':
    run()

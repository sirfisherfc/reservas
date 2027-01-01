"""Testa a folha A4 do painel com reservas fictícias, sem rede externa."""
import json
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = 'http://localhost'
CLIENT = """
export const supabase = {
  channel() { return this; }, on() { return this; }, subscribe(fn) { fn('SUBSCRIBED'); },
  async rpc(name) {
    const data = {
      rv_staff_board: {event:{slug:'reveillon-2027', name:window.eventName, timezone:'America/Fortaleza'}, types:[], tables:[]},
      rv_admin_summary: {totals:{}, by_type:[]},
      rv_admin_export: window.bookings,
      rv_door_list: window.door,
    };
    if (!(name in data)) throw Error(name);
    return {data:structuredClone(data[name]), error:null};
  }
};
"""


def open_panel(page, event, door, bookings, role='admin'):
    def route(req):
        url = req.request.url
        path = urlsplit(url).path
        if not url.startswith(BASE + '/'):
            req.fulfill(status=204)
        elif path == '/assets/js/supabaseClient.js':
            req.fulfill(content_type='application/javascript', body=CLIENT)
        elif path == '/assets/js/adminGuard.js':
            req.fulfill(content_type='application/javascript', body="""
                export const requireStaff = () => ({role:window.role}), mountLayout = () => {};
            """)
        else:
            req.fulfill(path=ROOT / path.lstrip('/'))

    page.route('**/*', route)
    fixture = dict(eventName=event, door=door, bookings=bookings, role=role)
    page.add_init_script("""
        window.print = () => { window.printCalls++; };
        window.printCalls = 0;
        Object.assign(window, """ + json.dumps(fixture) + ');')
    page.clock.set_fixed_time('2026-12-31T20:00:00Z')
    page.goto(BASE + '/admin/reveillon.html')
    expect(page.locator('#page-title')).to_have_text(event)


def run():
    rows = [dict(table_label=label, public_code='cod' + label, customer_name='Cliente ' + label,
                 people=4, adults=3, children=1, infants=0, status='quitada',
                 internal_notes='Privado', to_receive=0, to_receive_pix=0)
            for label in ['10', '02', '01', 'B09', '05', '06', '08', '12', '13', '14', '17',
                          '19', '20', 'B10', 'B15', 'B16', 'B21']]
    rows[0].update(status='sinal_pago', to_receive=350, to_receive_pix=322, infants=1)
    rows[1].update(status='sinal_pago', to_receive=350, to_receive_pix=322,
                   door_received_at='2026-12-31T20:00:00Z')
    rows[2].update(to_receive=100, customer_name='Nome <Teste> de Oliveira e Silva')
    rows[3].update(status='pre_reserva', to_receive=900, to_receive_pix=900)
    bookings = [dict(codigo=r['public_code'], status=r['status'], consumacao=100 + i)
                for i, r in enumerate(rows)]
    bookings.append(dict(codigo='inativa', status='cancelada', consumacao=500))
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge')
        for width, tab in [(1366, 'resumo'), (390, 'portaria')]:
            page = browser.new_page(viewport={'width': width, 'height': 850})
            errors = []
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            open_panel(page, 'Réveillon 2027', rows, bookings)
            page.locator(f'[data-tab="{tab}"]').click()
            page.locator(f'#tab-{tab} input[type=search]').fill('inexistente')
            button = page.locator(f'#tab-{tab} [data-print-reception]')
            button.click()
            page.wait_for_function('window.printCalls === 1')
            page.emulate_media(media='print')
            sheet = page.locator('#reception-sheet')
            expect(page.locator('.app-shell')).to_be_hidden()
            expect(sheet.locator('th')).to_have_text(['Mesa', 'Responsável', 'Pessoas', 'A receber', 'Consumação'])
            lines = sheet.locator('tbody tr')
            expect(lines).to_have_count(17)
            expect(lines.first.locator('td')).to_have_text(['01', 'Nome <Teste> de Oliveira e Silva', '4', '', 'R$ 102,00'])
            expect(lines.nth(1).locator('td').nth(3)).to_be_empty()
            expect(lines.nth(5).locator('td')).to_have_text(['10', 'Cliente 10', '4+ 1 colo',
                                                           'Cartão R$ 350,00ou R$ 322,00 no Pix', 'R$ 100,00'])
            expect(lines.nth(12).locator('td').nth(3)).to_have_text('R$ 900,00')
            expect(sheet).to_contain_text('2 pendências')
            for text in ['Privado', 'cod01', 'quitada', 'Recebido', 'Data']:
                expect(sheet).not_to_contain_text(text)
            output = ROOT / 'output/playwright' / f'recepcao-teste-{width}.pdf'
            output.parent.mkdir(parents=True, exist_ok=True)
            page.pdf(path=output, prefer_css_page_size=True)
            page.emulate_media(media='screen')
            expect(sheet).to_be_empty()
            page.evaluate('window.bookings[0].consumacao = null')
            button.click()
            expect(page.locator('#js-toast')).to_contain_text('Faltam dados')
            assert page.evaluate('window.printCalls') == 1
            assert not errors, errors
            page.close()
        page = browser.new_page()
        open_panel(page, 'Evento', rows, [], 'operador')
        expect(page.locator('[data-print-reception]')).to_have_count(0)
        page.locator('[data-tab="portaria"]').click()
        expect(page.locator('#door-print')).to_be_visible()
        browser.close()
    print('Recepção em 390px e 1366px, dados incompletos e perfil de operador passaram.')


if __name__ == '__main__':
    run()

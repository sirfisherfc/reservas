"""Ficha real, RPCs simuladas e PDF real; nenhum acesso a dados de clientes."""
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import fitz
from pypdf import PdfReader
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
STUB = """
export const supabase = {
  async rpc(name,args) {
    if(name !== 'rv_booking_detail') throw new Error('RPC inesperada: '+name);
    window.fixtureCalls.push({name,args});
    const data=structuredClone(window.fixtureBooking);
    if(window.fixtureFreshStatus) data.status=window.fixtureFreshStatus;
    return {data,error:null};
  },
  from(table) {
    if(!['rv_events','rv_terms'].includes(table)) throw new Error('Tabela inesperada');
    const q={select(){return q},eq(){return q},order(){return q},limit(){return q},
      async single(){return window.fixtureReadError ? {error:{message:'fixture failure'}} :
        {data:structuredClone(table==='rv_events'?window.fixtureEvent:window.fixtureTerms)};}};
    return q;
  }
};
"""


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def verify_pdf(path, filename):
    reader = PdfReader(path)
    assert reader.metadata.title + '.pdf' == filename
    assert len(reader.pages) == 2, 'O resumo e as regras devem caber em duas páginas no exemplo'
    first, terms = [page.extract_text() for page in reader.pages]
    for required in ['Cliente de Exemplo', 'RV-EXEMPLO', '31/12/2026', '01/01/2027']:
        assert required in first, f'Conteúdo ausente: {required}'
    assert 'CONSUMAÇÃO' in terms and 'FORO' in terms
    assert 'PRIVAD' not in first + terms, 'Campo interno vazou para o PDF'
    assert '{child_' not in first + terms
    for outdated in ['Valor contratado', 'Recebido', 'Pagamento quitado', 'Total no Pix', 'Pagamento registrado']:
        assert outdated not in first
    with fitz.open(path) as doc:
        for i, pdf_page in enumerate(doc):
            pdf_page.get_pixmap(matrix=fitz.Matrix(1.5, 1.5)).save(path.with_name(f'{path.stem}-{i+1}.png'))
            for block in pdf_page.get_text('dict')['blocks']:
                for line in block.get('lines', []):
                    for span in line['spans']:
                        x0, y0, x1, y1 = span['bbox']
                        assert x0 >= 35 and x1 < 565, f'Texto fora da largura: {span["text"]}'
                        assert y0 > 8 and y1 < 823, f'Texto fora da página: {span["text"]}'
    return ' '.join(first.split())


def run():
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(ROOT)))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_port}'
    controller = (ROOT / 'assets/js/adminReveillon.js').read_text(encoding='utf-8')
    controller = controller.replace('\ninit();', """
      isAdmin=true;
      board={event:{timezone:'America/Fortaleza',whatsapp_templates:{}}};
      drawMap=()=>{};
      loadBoard=async()=>{};
      window.fixtureCalls=[];
      window.fixtureRender=renderBookingSheet;
    """)
    # Mesmas regras públicas de instalação, sem consultar o banco nem clientes.
    seed = (ROOT / 'supabase/reveillon-seed.sql').read_text(encoding='utf-8')
    terms_body = re.search(r'\$terms\$(.*?)\$terms\$', seed, re.S).group(1)
    output = ROOT / 'output/pdf/reveillon-confirmation'
    output.mkdir(parents=True, exist_ok=True)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel='msedge', headless=True)
            for width, height in [(390, 844), (1366, 900)]:
                context = browser.new_context(viewport={'width': width, 'height': height},
                                              timezone_id='America/Fortaleza', accept_downloads=True)
                def route(request):
                    url = request.request.url
                    if url.startswith(base + '/assets/js/supabaseClient.js'):
                        request.fulfill(content_type='application/javascript', body=STUB)
                    elif url.startswith(base + '/assets/js/adminGuard.js'):
                        request.fulfill(content_type='application/javascript', body='export const requireStaff=()=>{},mountLayout=()=>{};')
                    elif url.startswith(base + '/assets/js/adminReveillon.js'):
                        request.fulfill(content_type='application/javascript', body=controller)
                    elif url.startswith(base + '/'):
                        request.continue_()
                    else:
                        request.fulfill(status=204)
                context.route('**/*', route)
                page = context.new_page()
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
                page.goto(base + '/admin/reveillon.html', wait_until='networkidle')
                page.wait_for_function('typeof fixtureRender === "function"')
                page.evaluate('''async (body)=>{
                  const f=await import('../tools/reveillon_confirmation_fixture.mjs');
                  window.fixtureBooking=structuredClone(f.booking);
                  window.fixturePaid=structuredClone(f.paidPix);
                  window.fixtureEvent={...f.event,pix_key:'chave-de-teste'};
                  window.fixtureTerms={...f.terms,body};
                  fixtureRender({...fixtureBooking,status:'pre_reserva'});
                }''', terms_body)
                expect(page.locator('#confirmation-pdf-btn')).to_have_count(0)
                page.evaluate('fixtureRender(fixtureBooking)')
                button = page.get_by_role('button', name='Baixar PDF completo', exact=True)
                expect(button).to_be_visible()
                page.screenshot(path=str(output / f'button-{width}.png'))
                downloads = []
                page.on('download', lambda download: downloads.append(download))
                with page.expect_download() as download_info:
                    button.click()
                    # Repetir clique no botão desabilitado não reconsulta nem baixa outro PDF.
                    page.locator('#confirmation-pdf-btn').evaluate('(b)=>b.click()')
                download = download_info.value
                assert download.suggested_filename == 'Réveillon 2027 - Cliente de Exemplo - RV-EXEMPLO.pdf'
                pdf_path = output / f'reveillon-example-{width}.pdf'
                download.save_as(str(pdf_path))
                expect(button).to_be_enabled()
                assert len(downloads) == 1
                assert page.evaluate('fixtureCalls.length') == 1
                text = verify_pdf(pdf_path, download.suggested_filename)
                for required in ['B09', 'Pagamento parcial', '20/12/2026', 'chave-de-teste', 'maquininha',
                                 'Desconto na parte paga via Pix (8%) - R$ 19,20', 'Valor já pago via Pix - R$ 220,80',
                                 'Falta pagar no cartão R$ 560,00 ou no Pix com 8% de desconto R$ 515,20']:
                    assert required in text, f'Conteúdo ausente: {required}'
                assert 'Reserva quitada' not in text and '736,00' not in text

                # Reserva cancelada desde a abertura: nenhum segundo download.
                page.evaluate("window.fixtureFreshStatus='cancelada'")
                button.click()
                expect(page.locator('.toast').last).to_contain_text('depois que o sinal')
                expect(button).to_be_enabled()
                assert len(downloads) == 1
                page.evaluate("window.fixtureFreshStatus=null; window.fixtureReadError=true")
                button.click()
                expect(page.locator('.toast').last).to_contain_text('Não foi possível carregar')
                expect(button).to_be_enabled()
                assert len(downloads) == 1
                assert page.locator('.rv-sheet').evaluate('(el)=>el.scrollWidth<=el.clientWidth')

                # A mesma ficha aberta agora recebe uma reserva quitada na reconsulta.
                def paid_pdf(case, booking):
                    page.evaluate(f'''window.fixtureReadError=false; window.fixtureBooking={booking};
                        window.fixtureBooking.customer_name="Cliente de Exemplo / João D'Ávila"''')
                    with page.expect_download() as paid_download:
                        button.click()
                    paid_path = output / f'reveillon-{case}-{width}.pdf'
                    filename = paid_download.value.suggested_filename
                    assert filename == "Réveillon 2027 - Cliente de Exemplo João D'Ávila - RV-EXEMPLO.pdf"
                    paid_download.value.save_as(str(paid_path))
                    expect(button).to_be_enabled()
                    paid = verify_pdf(paid_path, filename)
                    assert 'Reserva quitada' in paid and 'Não há saldo a pagar.' in paid
                    for hidden in ['R$ 0,00', 'maquininha', 'comprovante', 'chave-de-teste',
                                   'Pague o saldo', '20/12/2026', 'Falta pagar']:
                        assert hidden not in paid, f'Cobrança indevida: {hidden}'
                    return paid

                page.evaluate('window.fixturePartial=fixtureBooking')
                paid = paid_pdf('quitada', 'fixturePaid')
                assert 'Valor da reserva R$ 2.800,00 Desconto no Pix (8%) - R$ 224,00 Total pago via Pix R$ 2.576,00' in paid
                assert 'Sua reserva inclui R$ 800,00 em consumação' in paid
                assert paid.count('2.576,00') == 1 and 'cartão' not in paid
                if width == 1366:
                    card = paid_pdf('cartao', '''{...fixturePaid, payments:[{amount:2800,method:'credito'}],
                        price:{...fixturePaid.price,paid_net:2800}}''')
                    assert 'Total pago no crédito R$ 2.800,00' in card and 'Pix' not in card
                    mixed = paid_pdf('mista', '''{...fixturePaid, adults:7,children:1,
                        payments:[{amount:368,method:'pix'},{amount:2250,method:'debito'}],
                        price:{...fixturePaid.price,total:2650,total_pix:2438,paid_gross:2650,paid_net:2618,
                               children_discount:100,manual_discount:50}}''')
                    assert 'Valor da reserva R$ 2.800,00 Desconto para crianças - R$ 100,00 Desconto na reserva - R$ 50,00' in mixed
                    assert 'Desconto na parte paga via Pix (8%) - R$ 32,00 Total pago R$ 2.618,00' in mixed
                    assert 'R$ 368,00 via Pix + R$ 2.250,00 no débito' in mixed
                    manual = paid_pdf('manual', "{...fixturePartial,status:'quitada'}")
                    assert 'Ajuste na quitação - R$ 560,00 Total pago via Pix R$ 220,80' in manual
                assert not errors, errors
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    print('PDF real e fluxo passaram em 390px e 1366px; regras, valores, privacidade e recusas conferidos.')


if __name__ == '__main__':
    run()

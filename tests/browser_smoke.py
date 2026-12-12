"""Optional browser check: requires Python Playwright and Chromium."""
import functools
import http.server
import os
from pathlib import Path
import socketserver
import struct
import threading
import zlib
from playwright.sync_api import sync_playwright, expect

ROOT = Path(os.environ.get("FIT_FRONTEND_DIR", Path(__file__).resolve().parent.parent))

def checksum_blob(kind, data):
    return struct.pack("!I",len(data)) + kind + data + struct.pack("!I",zlib.crc32(kind+data))

def make_tiny_png():
    return (b"\x89PNG\r\n\x1a\n" + checksum_blob(b'IHDR', struct.pack('!IIBBBBB',2,2,8,2,0,0,0))
            + checksum_blob(b'IDAT', zlib.compress((b'\x00'+b'\xff\x55\x77'*2)*2))
            + checksum_blob(b'IEND', b''))

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

def run():
    handler = functools.partial(Quiet, directory=str(ROOT))
    with socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        url = f'http://127.0.0.1:{server.server_address[1]}/'
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
            context = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, device_scale_factor=2, has_touch=True)
            page = context.new_page()
            errors, bad_responses, network = [], [], []
            page.on('pageerror', lambda msg: errors.append(str(msg)))
            page.on('response', lambda res: bad_responses.append(res.url) if res.status >= 400 else None)
            page.on('request', lambda req: network.append(req.url))
            page.goto(url, wait_until='networkidle')
            page.evaluate("navigator.serviceWorker.ready.then(() => true)")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert page.evaluate("document.documentElement.dir") == 'rtl'
            if os.environ.get('FIT_SCREENSHOT_DIR'):
                page.screenshot(path=str(Path(os.environ['FIT_SCREENSHOT_DIR'])/'fit-mobile.png'), full_page=True)
            for key, val in [('age','30'),('height','175'),('weight','76')]:
                page.locator(f'#{key}').fill(val)
            page.locator('#level').select_option('regular')
            page.locator('#gear').select_option('gym')
            page.locator('#days').select_option('4')
            page.locator('#goal').select_option('auto')
            page.locator('#priority').select_option('less')
            page.locator('#submit-plan').click()
            expect(page.locator('#suggestion-title')).to_contain_text('تنحيف')
            expect(page.locator('#plan-output')).to_be_hidden()
            page.locator('#accept').click()
            expect(page.locator('#week .day')).to_have_count(7)
            expect(page.locator('#week input[type=checkbox]')).to_have_count(4)
            page.locator('#week summary').first.click()
            expect(page.locator('#week .day').first.get_by_text('ضغط الأرجل على الجهاز')).to_be_visible()
            page.locator('[data-day="0"]').check()
            expect(page.locator('#progress')).to_contain_text('1 من 4')
            page.locator('[data-tab="nutrition"]').click()
            expect(page.get_by_text('مثال يوم واحد')).to_be_visible()
            page.locator('[data-tab="photos"]').click()
            for angle in ('front', 'back'):
                page.locator(f'[data-angle="{angle}"]').set_input_files({'name': 'fixture.png','mimeType': 'image/png','buffer': make_tiny_png()})
                expect(page.locator('#photo-status')).to_contain_text('الصورة ما انحفظت')
            expect(page.locator('#gallery img')).to_have_count(2)
            assert page.locator('#gallery img').first.get_attribute('src').startswith('blob:')
            page.locator('[data-tab="workout"]').click()
            page.locator('#submit-plan').click()
            page.locator('#accept').click()
            expect(page.locator('#photo-summary')).to_contain_text('2 من 4 صور')
            expect(page.locator('#photo-summary')).to_contain_text('التباين ضعيف')
            page.locator('#clear-keep-course').click()
            expect(page.locator('#photo-summary')).to_be_hidden()
            expect(page.locator('#plan-output')).to_be_visible()
            expect(page.locator('#progress')).to_contain_text('1 من 4')
            page.locator('[data-tab="photos"]').click()
            expect(page.locator('#gallery img')).to_have_count(0)
            for angle in ('front', 'back'):
                page.locator(f'[data-angle="{angle}"]').set_input_files({'name': 'fixture.png','mimeType': 'image/png','buffer': make_tiny_png()})
                expect(page.locator('#photo-status')).to_contain_text('الصورة ما انحفظت')
            page.locator('[data-remove]').first.click()
            expect(page.locator('#gallery img')).to_have_count(1)
            page.evaluate("dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true}))")
            page.evaluate("dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}))")
            expect(page.locator('#gallery img')).to_have_count(0)
            page.locator('[data-angle="left"]').set_input_files({'name': 'fixture.png','mimeType': 'image/png','buffer': make_tiny_png()})
            expect(page.locator('#gallery img')).to_have_count(1)
            context.set_offline(True)
            page.reload(wait_until='networkidle')
            expect(page.locator('#progress')).to_contain_text('1 من 4')
            page.locator('[data-tab="photos"]').click()
            expect(page.locator('#gallery img')).to_have_count(0)
            assert page.evaluate("!localStorage.getItem('ibra-fit-coach-v01').includes('blob:')")
            assert page.evaluate("async () => !(await indexedDB.databases()).length")
            assert page.evaluate("async () => (await (await caches.open((await caches.keys())[0])).keys()).every(request => !request.url.startsWith('blob:'))")
            page.locator('#reset').click()
            expect(page.locator('#reset-dialog')).to_be_visible()
            page.locator('#confirm-reset').click()
            expect(page.locator('#gallery img')).to_have_count(0)
            expect(page.locator('#photo-status')).to_contain_text('انمسحت الخطة')
            page.reload(wait_until='networkidle')
            expect(page.locator('#plan-output')).to_be_hidden()
            assert not errors, errors
            optional_asset_errors = [u for u in bad_responses if '/vendor/mediapipe/' in u]
            assert not [u for u in bad_responses if u not in optional_asset_errors], bad_responses
            assert not [u for u in network if not u.startswith(url) and not u.startswith('blob:')], network
            fixture_dir = os.environ.get('FIT_POSE_FIXTURE_DIR')
            if fixture_dir:
                for key, val in [('age','30'),('height','175'),('weight','76')]:
                    page.locator(f'#{key}').fill(val)
                page.locator('#open-photo-check').click()
                for direction in ('front','back','left','right'):
                    page.locator(f'[data-angle="{direction}"]').set_input_files(str(Path(fixture_dir)/(direction+'.jpg')))
                    expect(page.locator('#photo-status')).to_contain_text('الصورة ما انحفظت', timeout=30000)
                page.locator('#return-to-workout').click()
                page.locator('#submit-plan').click()
                expect(page.locator('#photo-summary')).to_contain_text('رصدنا نقاط الوقفة في 4')
                expect(page.locator('#week .form-cues').first).to_contain_text('رجوع الحوض')
                page.locator('#clear-keep-course').click()
                expect(page.locator('#photo-summary')).to_be_hidden()
                expect(page.locator('#week .form-cues').first).to_be_visible()
                page.reload(wait_until='networkidle')
                expect(page.locator('#plan-output')).to_be_visible()
                expect(page.locator('#week .form-cues')).to_have_count(0)
                assert not [u for u in network if not u.startswith(url) and not u.startswith('blob:')], network
                print('Pass: real offline CPU pose model, four adult test views, personalized cues, no image or cue persistence.')
            desktop = browser.new_page(viewport={'width': 1280, 'height': 900})
            desktop.goto(url, wait_until='networkidle')
            assert desktop.evaluate("document.documentElement.scrollWidth <= innerWidth")
            expect(desktop.get_by_role('heading', level=1)).to_contain_text('طريقتك')
            if os.environ.get('FIT_SCREENSHOT_DIR'):
                desktop.screenshot(path=str(Path(os.environ['FIT_SCREENSHOT_DIR'])/'fit-desktop.png'), full_page=True)
            browser.close()
    print('Pass: RTL layout (390px/1280px), goal confirmation, plan/food, Canvas quality review, deleting photos and keeping plan, privacy, offline reopen, persistence, deletion, reset.')

if __name__ == '__main__':
    run()

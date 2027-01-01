"""Optional end-to-end local HTTP test. Requires Playwright and Chromium."""
import os
from pathlib import Path
import sys
from unittest.mock import patch
from threading import Thread
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import serve

requests = []

def provider(path, body):
    if path == '/api/show':
        return {'capabilities':['embedding'],'details':{'format':'gguf'}}
    requests.append(body['input'])
    if body['input'] == 'ventanal':
        raise ConnectionError()
    return {'model':body['model'],'embeddings':[[0.8,0.6]]}

with serve.make_server(0, 'fixture') as app, patch('serve.ollama',side_effect=provider):
    Thread(target=app.serve_forever,daemon=True).start()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None, args=['--disable-gpu'])
        page = browser.new_page()
        page.set_default_timeout(4500)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto('http://127.0.0.1:'+str(app.server_port)+'/')
        expect(page.locator('#engine')).to_contain_text('fixture')
        page.click('#add')
        page.fill('#memo','Rincón de lectura junto al ventanal')
        page.click('#save')
        page.locator('.card').wait_for()
        page.fill('#q','biblioteca')
        page.click('#lookup button')
        expect(page.locator('.card')).to_contain_text('Frase similar')
        page.fill('#q','ventanal')
        page.click('#lookup button')
        expect(page.locator('#notice')).to_contain_text('conceptos')
        expect(page.locator('.card')).to_contain_text('ventanal')
        assert len(requests) == 3, requests
        assert not errors, errors
        print('PASS Local HTTP embeddings with a mocked provider and concept fallback.')
        browser.close()
    app.shutdown()

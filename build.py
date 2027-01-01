"""Empaqueta el cuaderno y sus scripts en un HTML autónomo."""
from pathlib import Path
src = Path(__file__).parent / "public"
s = (src / "index.html").read_text(encoding="utf-8")
s = s.replace('<html lang="es">', '<html lang="es" data-standalone="true">', 1)
s = s.replace('<link rel="stylesheet" href="style.css">', '<style>' + (src/'style.css').read_text(encoding="utf-8") + '</style>')
for name in ['examples.js','retrieve.js','book.js','bridge.js','app.js']:
    s = s.replace(f'<script src="{name}"></script>', '<script>'+(src / name).read_text(encoding="utf-8").replace('</script',r'<\/script')+'</script>')
notice = (src.parent / 'LICENSE.wearables-kit').read_text(encoding="utf-8")
if '--' in notice:
    raise ValueError('El aviso MIT no se puede incluir como comentario HTML.')
s = s.replace('</head>', '<!-- Wearables Kit · bridge.js\n' + notice + '-->\n</head>', 1)
out = src.parent/'dist'
out.mkdir(exist_ok=True)
(out/'memory.html').write_text(s,encoding="utf-8")

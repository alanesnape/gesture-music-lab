#!/usr/bin/env python3
"""Bundle the static Gesture Music Lab into a standalone guest preview.

Usage: python3 tools/pack-preview.py path/to/site path/to/preview.html
No dependencies beyond the Python standard library. The site is read only.
"""
import argparse
import base64
import json
import mimetypes
import re
from pathlib import Path
from urllib.parse import unquote, urlsplit

cli = argparse.ArgumentParser(description=__doc__)
cli.add_argument('source', type=Path)
cli.add_argument('output', type=Path)
opts = cli.parse_args()
root = opts.source.resolve(strict=True)
out = opts.output.resolve()
entry = root / 'index.html'
if out == entry or root in out.parents:
    cli.error('Choose a preview path outside the source folder.')
doc = entry.read_text(encoding='utf-8')


def find(path, parent=root):
    parts = urlsplit(path)
    if parts.scheme or parts.netloc or not parts.path:
        raise ValueError('Expected a local resource: ' + path)
    item = (parent / unquote(parts.path)).resolve(strict=True)
    item.relative_to(root)
    if not item.is_file():
        raise ValueError(f'Not a file: {item}')
    return item


def uri(data, mime):
    return 'data:' + mime + ';base64,' + base64.b64encode(data).decode('ascii')


def file_uri(item):
    mime = {'.svg':'image/svg+xml', '.webp':'image/webp'}.get(item.suffix)
    return uri(item.read_bytes(), mime or mimetypes.guess_type(item.name)[0] or 'application/octet-stream')


def as_json(obj):
    return json.dumps(obj, separators=(',', ':')).replace('<',r'\u003c')


# Avoid repeating large images, even when several stylesheets share a cover.
css_assets = {}
css_count = 0
css_url = re.compile(r"""url\(\s*(['"]?)([^\s'"()]+)\1\s*\)""", re.I)
def stylesheet(item):
    global css_count
    css_count += 1
    def replace_url(match):
        path = match[2]
        if path.startswith(('#', 'data:', '//', 'http:', 'https:')):
            return match[0]
        source = find(path, item.parent)
        key = css_assets.setdefault(source, '--gml-file-' + str(len(css_assets)))
        return 'var(' + key + ')'
    data = css_url.sub(replace_url, item.read_text(encoding='utf-8'))
    if re.search(r'</style', data, re.I):
        raise ValueError(f'Unexpected style end in {item}')
    return '<style>\n' + data + '\n</style>'


attr = re.compile(r'''\b([\w-]+)\s*=\s*(["'])(.*?)\2''', re.S)
def attributes(tag):
    return {name.lower(): value for name, _, value in attr.findall(tag)}


def inline_link(m):
    tag = m[0]
    attrs = attributes(tag)
    href = attrs.get('href', '')
    rel = attrs.get('rel', '')
    if rel in ('preload', 'modulepreload', 'prefetch'):
        return ''
    if rel == 'stylesheet':
        return stylesheet(find(href))
    if rel in ('icon', 'apple-touch-icon'):
        return tag.replace(href, file_uri(find(href)))
    return tag


doc = re.sub(r'<link\b[^>]*>', inline_link, doc, flags=re.I)
doc = re.sub(r"""(<img\b[^>]*?\bsrc=["'])(\.?/?(?:assets/|favicon\.)[^"']+)(["'])""",
             lambda m: m[1] + file_uri(find(m[2])) + m[3], doc, flags=re.I)
css_map = ''.join(f'{v}:url("{file_uri(k)}");' for k, v in css_assets.items())
doc = doc.replace('</head>', '<style>:root{' + css_map + '}</style>\n</head>', 1)

# The same hand diagrams are used by the editor and the performance view.
hands = {p.stem:file_uri(p) for p in sorted((root/'assets/guide').glob('*.svg'))}
mark = file_uri(find('favicon.svg'))
imports = {}
# Works with this site's multi-line named imports, re-exports and lazy imports.
specifier = re.compile(r"""(\b(?:from\s*|import\s*(?:\(\s*)?))(["'])(\.\.?/[^"'\n]+)\2""")
hand_url = re.compile(r"""new URL\(\s*`\.\./guide/\$\{([^}]+)\}\.svg`\s*,\s*import\.meta\.url\s*\)\.href""")
hand_src = re.compile(r'\./assets/guide/\$\{([^}]+)\}\.svg')
def bundle_js(item):
    module_name = 'gml/' + item.relative_to(root).as_posix()
    if module_name in imports:
        return module_name
    imports[module_name] = None
    if item == root / 'assets/lab/config.js':
        # An email sign-in callback cannot land at a file:// URL. Use the
        # app's built-in guest profile; leave the deployable package unchanged.
        js = 'export const config = Object.freeze({url:"",key:"",aiUrl:"",teamEmailOnly:true});'
    else:
        js = item.read_text(encoding='utf-8')
    def module_ref(m):
        child = find(m[3], item.parent)
        return m[1] + m[2] + bundle_js(child) + m[2]
    js = specifier.sub(module_ref, js)
    js = hand_url.sub(lambda m: 'globalThis.__gmlHands[' + m[1] + ']', js)
    js = hand_src.sub(lambda m: '${globalThis.__gmlHands[' + m[1] + ']}', js)
    js = re.sub(r'\./favicon\.svg(?:\?[\w=&-]+)?', lambda m: mark, js)
    js = re.sub(r'\./assets/guide/([\w-]+)\.svg', lambda m:hands[m[1]], js)
    if 'import.meta.url' in js or './assets/guide/' in js:
        raise ValueError('A new local asset reference needs a preview mapping: ' + str(item))
    imports[module_name] = uri(js.encode('utf-8'), 'text/javascript')
    return module_name


entries = []
def inline_script(m):
    attrs = attributes(m[0])
    if attrs.get('type') != 'module' or not attrs.get('src'):
        return m[0]
    entries.append(bundle_js(find(attrs['src'])))
    return ''


doc = re.sub(r'<script\b[^>]*\bsrc\s*=[^>]*>\s*</script>', inline_script, doc, flags=re.I)
if not entries or not all(imports.values()):
    raise ValueError('The page needs an ES module entry point.')
head = ('<script>globalThis.__gmlHands=Object.freeze(' + as_json(hands) + ');</script>\n'
        '<script type="importmap">' + as_json({'imports':imports}) + '</script>\n'
        '<script type="module">' + ''.join('import ' + as_json(x) + ';' for x in entries) + '</script>\n')
doc = doc.replace('</head>', head + '</head>', 1)

# Preserve both the software and icon notices in the single-file preview.
license_text = '\n\n'.join(p.read_text(encoding='utf-8') for p in
                         (root/'LICENSE', root/'assets/lab/LUCIDE-LICENSE.txt') if p.is_file())
doc = doc.replace('href="./LICENSE"', 'data-license href="#license"')
license_js = ('<script>{const a=document.querySelector("[data-license]");'
              'if(a)a.href=URL.createObjectURL(new Blob([' + as_json(license_text)
              + '],{type:"text/plain;charset=utf-8"}));}</script>')
doc = doc.replace('</body>', license_js + '\n</body>', 1)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(doc, encoding='utf-8')
print(f'{out.name} · {out.stat().st_size:,} bytes · {len(imports)} modules · '
      f'{css_count} stylesheets · {len(css_assets)} images · {len(hands)} hand diagrams')

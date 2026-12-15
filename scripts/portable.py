"""Build the offline play archive after pnpm build. No server or packages needed at play time."""
from base64 import b64encode
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import re

web = Path(__file__).resolve().parents[1] / "apps/web"
assets = web / "dist/assets"
script, = assets.glob("index-*.js")
styles, = assets.glob("index-*.css")
js = script.read_text(encoding="utf8")
css = styles.read_text(encoding="utf8")
for asset in assets.iterdir():
    if asset.suffix in (".woff", ".woff2"):
        css = css.replace("./" + asset.name, "data:font/" + asset.suffix[1:] + ";base64," + b64encode(asset.read_bytes()).decode())
    if asset.suffix == ".webp":
        js = js.replace("`" + asset.name + "`", "`data:image/webp;base64," + b64encode(asset.read_bytes()).decode() + "`")
assert not re.search(r"url\(\./", css) and js.count("data:image/webp;base64,") == 2
html = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>The Bell Under the Chapel</title><style>""" + css + """</style></head>
<body><div id="root"></div><script type="module">""" + js.replace("</script",r"<\/script") + "</script></body></html>"
with ZipFile(web.parents[1] / "Chapel-Play.zip", "w", ZIP_DEFLATED, compresslevel=9) as pack:
    pack.writestr("Chapel.html",html)
    for family in ("cormorant-sc","eb-garamond","im-fell-english"):
        pack.write(web / "node_modules/@fontsource" / family / "LICENSE", "Licences/"+family+".txt")
    pack.writestr("Readme.txt","Extract the folder and open Chapel.html in a current desktop browser. Keep the file in place to continue a local save. Browser storage policies can vary for local files. Written routes and in-person DM work offline. Speech depends on your browser. Local AI requires the separate pnpm play host. See the Library in the game for SRD credits.")

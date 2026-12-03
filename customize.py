from pathlib import Path
import shutil,json,re
root=Path(__file__).resolve().parent
src=root/'upstream';out=root/'custom';out.mkdir(exist_ok=True)
for p in src.iterdir():
 if p.is_file():shutil.copy2(p,out/p.name)
b=(src/'backend.cjs').read_text()
old='await downloadFromDrive(config2.installer.sources.noobzvpnConfig, configPath);'
assert b.count(old)==1
b=b.replace(old, old+'\n        fs2.writeFileSync(configPath, fs2.readFileSync(configPath, "utf8").replace(/^identifier\\s*=\\s*"[^"\\n]*"/m, \'identifier = "xd_pay"\'));')
(out/'backend.cjs').write_text(b)
h=(src/'index.html').read_text().replace('D33MzVPNs','XD.VPNS').replace('NoobzVPN Manager','XD.VPNS').replace('Professional Management Dashboard','VPN Management Panel')
h=h.replace('<div class="sidebar" id="sidebar">','<nav class="sidebar" id="sidebar" aria-label="Navigasi utama">').replace('    </div>\n    <div class="main">','    </nav>\n    <div class="main">',1)
h=h.replace('<div class="nav-item', '<button type="button" class="nav-item')
h=re.sub(r'(<button type="button" class="nav-item[^\n]+)</div>',r'\1</button>',h)
h=h.replace('>Create User</button>','>Buat akun</button>').replace('>Log Server</button>','>Log server</button>').replace('>System</button>','>Sistem</button>').replace('>Settings</button>','>Pengaturan</button>')
# Put disconnect in the header, outside the five navigation items.
logout='<button type="button" class="nav-item disconnect" onclick="disconnectAPI()">Disconnect</button>'
assert logout in h
h=h.replace(logout,'').replace('<div class="connection-status" id="currentApi">Connected</div>','<div class="xd-header-actions"><div class="connection-status" id="currentApi">Connected</div><button type="button" class="btn-sm btn-secondary" onclick="disconnectAPI()">Keluar</button></div>')
css='''
/* XD.VPNS compact layout */
:root{--primary:#45cdb5;--primary-hover:#2cb09a;--bg:#0a101c;--sidebar-width:0px}
#particles-js{display:none}.glass{backdrop-filter:none}.dashboard{padding-bottom:calc(90px + env(safe-area-inset-bottom))}
.sidebar,.sidebar.open{position:fixed;top:auto;bottom:0;left:0;right:0;width:100%;height:auto;padding:8px 8px calc(8px + env(safe-area-inset-bottom));display:flex;justify-content:center;gap:5px;background:#101827f5;border:0;border-top:1px solid var(--border);transform:none!important;overflow:visible;z-index:50}
.sidebar-title,.mobile-toggle{display:none!important}.sidebar .nav-item{font-family:inherit;flex:1;max-width:180px;margin:0;border:0;border-radius:10px;padding:14px 3px;font-size:12px;text-align:center;background:transparent;min-height:46px;line-height:1.3;white-space:nowrap}
.sidebar .nav-item.active-nav{border:0;background:#1b3738;color:#74e5d0}.nav-item:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
.main{margin:0 auto!important;padding:20px 18px!important;max-width:1200px}.header{margin-bottom:18px;gap:10px;flex-direction:row;align-items:center}.header:before{content:'XD.VPNS';font-size:17px;font-weight:700;color:var(--primary)}.page-title{font-size:18px}.xd-header-actions{display:flex;align-items:center;gap:8px}.connection-status{padding:6px 9px;font-size:11px;width:auto}
.cards{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:15px}.card{padding:14px;border-radius:12px}.card-label{font-size:11px;margin-bottom:6px;letter-spacing:.2px}.card-value{font-size:25px}.card-breakdown{font-size:10px;gap:4px;margin-top:5px}.panel-card{padding:15px;border-radius:12px;margin-bottom:14px}.section-label{font-size:11px;margin:0 0 9px}.form-grid{gap:12px;margin-bottom:12px}.service-selector{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:12px}.detail-grid{gap:10px;margin:12px 0}.sys-info-grid{gap:10px}.vnstat-item{padding:11px;border-radius:10px}.table-container{border-radius:10px}.table-header{gap:10px;padding:12px}th,td{padding:10px 9px!important}.input{height:42px;font-size:13px}.btn{height:42px;font-size:13px}.setup-card{max-width:760px;padding:20px}.connect-card{padding:28px}.modal-content{padding:20px;border-radius:16px}.terminal-output{max-height:300px}.xd-traffic{grid-template-columns:repeat(4,minmax(0,1fr))}.xd-system{grid-template-columns:repeat(4,minmax(0,1fr))}
@media(max-width:600px){.main{padding:14px 10px!important}.header{flex-wrap:wrap}.header:before{flex:1}.header>div:first-of-type{order:3;flex-basis:100%}.page-title{font-size:18px}.cards{gap:7px}.card{padding:11px 9px}.card-value{font-size:23px}.card-label{font-size:10px}.card-breakdown{font-size:10px}.xd-traffic,.xd-system{grid-template-columns:repeat(2,minmax(0,1fr))}.form-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.panel-card{padding:12px}.detail-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.table-header{flex-direction:column;align-items:stretch}.search,.custom-dropdown{max-width:100%;width:100%}.setup-card{padding:16px}.sidebar .nav-item{font-size:11px}.connection-status{max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}}
@media(max-width:350px){.form-grid{grid-template-columns:1fr}.card-value{font-size:20px}.sidebar .nav-item{font-size:10px}}
'''
h=h.replace('</style>',css+'\n</style>',1)
# Compact traffic/system grids retain every data binding and original JS event.
h=h.replace('<div class="cards" style="margin-bottom: 0;">', '<div class="cards xd-traffic" style="margin-bottom: 0;">')
h=h.replace('<div class="cards">\n          <div class="card card-cpu','<div class="cards xd-system">\n          <div class="card card-cpu')
(out/'index.html').write_text(h)
j=(src/'app.js').read_text().replace('D33MzVPNs','XD.VPNS')
(out/'app.js').write_text(j)
conf={'main':'custom/backend.cjs','output':'xd-vpns.blob','disableExperimentalSEAWarning':True,'useSnapshot':False,'useCodeCache':False,'assets':{p.name:'custom/'+p.name for p in out.iterdir() if p.name!='backend.cjs'}}
(root/'sea-config.json').write_text(json.dumps(conf,indent=2)+'\n')
# This payload is retained only as a reference, never run as panel code.
p=root/'payload/noobz.toml'
if p.exists():p.write_text(re.sub(r'^identifier\s*=\s*"[^"]*"','identifier = "xd_pay"',p.read_text(),flags=re.M))
print('XD.VPNS custom source generated; new install identifier: xd_pay')

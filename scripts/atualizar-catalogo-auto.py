"""Atualiza a cópia local de marcas/modelos; somente manutenção, nunca no navegador."""
import json,time,concurrent.futures
from pathlib import Path
from urllib.request import urlopen
from datetime import datetime,timezone
ROOT=Path(__file__).resolve().parents[1]/'automotivo/catalogo'
BASE='https://parallelum.com.br/fipe/api/v1/carros/marcas'

def get(url):
 for attempt in range(3):
  try:
   with urlopen(url,timeout=25) as response:return json.load(response)
  except Exception:
   if attempt==2:raise
   time.sleep(2*(attempt+1))

brands=get(BASE)
assert isinstance(brands,list) and len(brands)>50
brands=sorted([{'codigo':str(b['codigo']),'nome':'Volkswagen' if b['codigo']=='59' else b['nome']} for b in brands],key=lambda b:b['nome'].casefold())
ROOT.mkdir(parents=True,exist_ok=True)
(ROOT/'modelos').mkdir(exist_ok=True)

def fetch(brand):
 path=ROOT/'modelos'/(brand['codigo']+'.json')
 rows=get(BASE+'/'+brand['codigo']+'/modelos')['modelos']
 assert isinstance(rows,list)
 rows=sorted([{'codigo':str(r['codigo']),'nome':r['nome']} for r in rows],key=lambda r:r['nome'].casefold())
 path.write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')))
 return len(rows),max([len(r['nome']) for r in rows] or [0])

with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
 results=list(pool.map(fetch,brands))
(ROOT/'marcas.json').write_text(json.dumps(brands,ensure_ascii=False,separators=(',',':')))
(ROOT/'origem.json').write_text(json.dumps({'fonte':BASE,'documentacao':'https://deividfortuna.github.io/fipe/','atualizado_em':datetime.now(timezone.utc).isoformat(),'marcas':len(brands),'modelos':sum(r[0] for r in results)},ensure_ascii=False,indent=2))
print(json.dumps({'marcas':len(brands),'modelos':sum(r[0] for r in results),'maior_nome_modelo':max(r[1] for r in results)}))

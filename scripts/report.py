"""Render the two handouts with ReportLab and system DejaVu fonts."""
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import simpleSplit
import json
for f,n in [('R','DejaVuSans'),('B','DejaVuSans-Bold'),('T','DejaVuSerif')]:
 pdfmetrics.registerFont(TTFont(f,'/usr/share/fonts/truetype/dejavu/'+n+'.ttf'))
def read(n):return json.load(open('evidence/'+n+'.json'))
ink='#122B38';teal='#006C66';light='#E7F4F2'
def text(x,y,s,size=10,font='R',color=ink):
 c.setFillColor(HexColor(color));c.setFont(font,size);c.drawString(x,y,str(s))
def start(title,kind,num):
 global y
 text(42,791,'PARALLAX    /    '+kind.upper(),10,'B',teal)
 text(462,791,'CS 301 L    /    C',10,'B',teal)
 text(42,742,title,25,'T')
 c.setStrokeColor(HexColor(teal));c.line(42,720,553,720)
 text(42,31,'241889     /     Festival-v1                                      Air University     •     Fall 2026',9,'R',teal)
 text(534,31,str(num),9,'B',teal)
 y=695
def para(s):
 global y
 for line in simpleSplit(s,'R',10,506):
  text(42,y,line);y-=15
 y-=9
def head(s):
 global y
 y-=5;text(42,y,s,13,'B',teal);y-=21
def table(rows,xs):
 global y
 for i,row in enumerate(rows):
  c.setFillColor(HexColor(ink if not i else light if i%2 else '#F5F8FA'));c.rect(42,y-7,511,21,fill=1,stroke=0)
  for x,v in zip(xs,row):text(x,y,v,9,'R' if i else 'B',ink if i else '#FFFFFF')
  y-=21
 y-=9
def end():
 assert y>35,y
 c.showPage()
c=Canvas('241889.pdf',pagesize=(595,842));c.setTitle('Parallax • implementation and findings')
start('The fourth shadow','Engineering report',1)
para('The director chooses a complete target. The operator reports what moved. The critic can then reconstruct the exposure from two labelled poses and check whether the decision protected every possible continuation.')
head('Why a receipt matters')
para('In the caretaker studio the opening marks are 0, 2 and 8. Moving A to cell 3 changes mark 0 to 1. The wall still remembers 0, so the photograph contains all of 0, 1 and 2. If A stalls, 1 never appears. The instruction alone describes both possible photographs.')
head('Choosing a target')
para('The planner indexes ordered placements by three bitmasks. It checks every full target and every permitted stall. A collision, seal exposure or missed cue defeats that target. While a stall remains, the uninterrupted branch must be home one beat early. Otherwise a final stall can prevent closure.')
para('For each receipt, add requested energy and realised loss to that successor’s best pair. Take the largest pair across receipts, then the smallest across targets. Energy has priority. Numerical label order settles ties. After validation, the current pose determines the wall needed on the next beat.')
table([['Opening','Geometric','Guaranteed','Target','Worst','Full'],['Twins','35','1','3, 5, 16','14 / 2044','12 / 1963'],['Ferryman','42','1','1, 7, 13','14 / 1568','12 / 1679']],[49,149,224,308,390,472])
head('Challenging the result')
para('At beat 1 the revised Twins still has one occupied set and six assignments. A perfect run costs (12, 1731). A moving label can miss the cue. The minimum shared repair toggles West 0 and 1 plus Roof 0, 2, 3 and 5. Independent first-beat enumeration proves the lower bound. The repaired policy attains it with worst pair (14, 2151).')
para('Adding East 0 at beat 2 of Ferryman defeats the guarantee. The independent checker accepts the loss proof and rejects a missing opening branch in a different, corrupted certificate. The small probe completes 9 of 9 adaptive traces versus 5 of 9 fixed traces. The earliest decision change is beat 2.')
para('See docs/PLANNER.md and evidence/proofs for certificates, receipt traces and the separate optimality check. The exact repair search can be expensive on dense replacement scores.')
end()
start('Visibility and operation','Engineering report',2)
head('Selecting a probability model')
para('All 140 sessions remain intact. Fit on 1–75, choose by mean squared probability error on 76–90 and evaluate once on 91–140. The logit uses a bias, contrast and focus divided by 100, and haze divided by 25. Training uses 1,500 deterministic full-batch updates. The stump splits haze at 13.')
table([['Method','Selection  •  300','Evaluation  •  1,000'],['Training prevalence','0.24324','0.24644'],['Logistic regression','0.15643','0.16519'],['Haze stump','0.23572','0.23479']],[50,266,403])
report=read('models')
table([['Logit band','Rows','Predicted','Observed']]+[[b['interval'],b['n'],'%.3f'%b['predicted'],'%.3f'%b['observed']] for b in report['evaluation']['logistic']['bands']],[50,203,308,438])
para('Session 98 has MSE 0.2831. In its lowest band five of nine viewers recognised the image despite a mean prediction of 0.111. That small subgroup warns against treating a probability as certainty. Full tables mark empty bands with zero rows and null means.')
para('A constant prior changes Twins worst loss from 2044 to 4424. The guarantee and minimum worst energy stay fixed. Predictions on the recorded receipts agreed within 1e−12. Each receipt charges requested energy and rounds its own loss before summation.')
head('Operating evidence')
h,l=[read(k)['summary'] for k in ['healthy','loss']]
table([['Run','Ops/s','Read p50','Read p95','Unexpected']]+[[n,round(d['opsPerSecond'],1),'%.1f ms'%d['live']['p50'],'%.1f ms'%d['live']['p95'],d['all']['fail']] for n,d in [('Healthy',h),('West stopped',l)]],[49,180,260,366,466])
para('Each run used 20 clients, 100 warm reads and 1,000 measured requests. Each reconciled 100 new keys and 20 deliberate conflicts. A separate backup recovered Pending v4 and resumed on the copy. See RELEASE.md for the local release boundaries, AI assistance, scans and unverified external gates.')
end();c.save()
c=Canvas('Critic.pdf',pagesize=(595,842));c.setTitle('Parallax • publication receipts')
for i,n in enumerate(['premiere','encore','preferred']):
 r=read(n+'-report');q=r['score'];m=r['model'];events=read(n);p=read(n+'-policy')
 start(q['title']+'  /  '+n.capitalize(),'Critic record',i+1)
 para(r['id']+'   •   '+r['release']+'   •   '+m['version']+'   •   Published v19')
 para('Home '+str(q['home'])+'     Blocked '+str(q['blocked'])+'     Seal '+str(q['seal'])+'     Haze '+str(q['haze']))
 table([['Cue','East','West','Roof']]+[[a['tick']]+[str(b) for b in a['masks']] for a in q['cues']],[49,120,265,405])
 rows=[['Beat / v','Target A B C','Receipt','Realised','Wall union','Total E / L']]
 for e in events:
  if e['command']['action']!='record':continue
  v=e['version'];s=r['frames'][v-1];stall=e['command']['stall']
  rows.append([str(s['tick'])+' / '+str(v),str(s['planned']),'full' if stall<0 else chr(65+stall)+' stalled',str(s['cells']),str(s['wall']['visible']),str(s['energy'])+' / '+str(s['loss'])])
 table(rows,[49,105,201,278,371,479])
 head('Publication finding')
 para('Opening worst pair '+str(p['plan']['cost'])+'. Independent certificate check covered '+str(r['proof']['verified'])+' nodes. The recorded performance returned every label home. The director submitted v18 and the critic published v19 after replay and guarantee checks.')
 para(['All decisions followed the preferred policy. Version 2 reserved the first frame. Version 5 completed the first cue. The closing receipt at v17 still owed a seal check.','B stalled at beat 1. Poses rejoined at beat 2 but only the uninterrupted history still owed a possible stall. At v6 the director chose [10, 16, 13] over [1, 16, 13]. The alternative was safe.','B stalled at beat 5. Both requested descents were charged. The extra descent at beat 6 brings the total to the worst pair. At beat 7 the policy sends only A home, leaving B for the last beat.'][i])
 para('Evidence in evidence/'+n+'.json and '+n+'-policy.json. Publication request '+events[-1]['request']+'.')
 end()
c.save()

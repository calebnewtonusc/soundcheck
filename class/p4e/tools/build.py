import json, re
from pptx import Presentation
from pptx.util import Emu, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
W=1456; E=12192000/W
prs=Presentation(); prs.slide_width=Emu(12192000); prs.slide_height=Emu(6858000)
data=json.load(open("out/text.json"))
notes=json.load(open("notes.json")) if __import__("os").path.exists("notes.json") else {}
def font(f):
    f=f.lower()
    if "bowlby" in f: return "Bowlby One"
    if "mono" in f or "menlo" in f: return "Space Mono"
    return "Archivo"
def color(c):
    m=re.findall(r"[\d.]+",c); 
    if len(m)<3: return RGBColor(0x1f,0x1d,0x1d)
    return RGBColor(int(float(m[0])),int(float(m[1])),int(float(m[2])))
AL={"center":PP_ALIGN.CENTER,"right":PP_ALIGN.RIGHT,"end":PP_ALIGN.RIGHT}
for i,items in enumerate(data,1):
    s=prs.slides.add_slide(prs.slide_layouts[6])
    s.shapes.add_picture(f"out/bg-{i:02d}.png",0,0,width=prs.slide_width,height=prs.slide_height)
    for it in items:
        x=it["x"]+it["pl"]; y=it["y"]+it["pt"]; w=it["w"]-it["pl"]-it["pr"]; h=it["h"]-it["pt"]-it["pb"]
        if w<4 or h<4: continue
        slack=max(4,w*0.03)
        b=s.shapes.add_textbox(Emu(int(x*E)),Emu(int(y*E)),Emu(int((w+slack)*E)),Emu(int(h*E)))
        tf=b.text_frame; tf.word_wrap=True; tf.auto_size=None
        tf.margin_left=tf.margin_right=tf.margin_top=tf.margin_bottom=0
        tf.vertical_anchor=MSO_ANCHOR.MIDDLE if it.get("va")=="center" else MSO_ANCHOR.TOP
        if it.get("rot"): b.rotation=it["rot"]
        p=tf.paragraphs[0]; p.alignment=AL.get(it["align"],PP_ALIGN.LEFT)
        if it.get("lh") and it["z"]: p.line_spacing=max(0.8,min(1.6,it["lh"]/it["z"]*0.92))
        runs=it["runs"]
        # trim leading/trailing spaces
        txt="".join(r.get("t","") for r in runs)
        first=True
        for r in runs:
            t=r.get("t","")
            if t=="\n":
                p=tf.add_paragraph(); p.alignment=AL.get(it["align"],PP_ALIGN.LEFT); continue
            if first: t=t.lstrip(); first=False if t else True
            if not t: continue
            run=p.add_run(); run.text=t.upper() if r.get("u")=="uppercase" else t
            run.font.size=Pt(r["z"]*960/W*0.95); run.font.name=font(r["f"]); run.font.bold=r["w"]>=600 and "bowlby" not in r["f"].lower()
            run.font.color.rgb=color(r["c"])
        if p.runs: p.runs[-1].text=p.runs[-1].text.rstrip()
    if str(i) in notes: s.notes_slide.notes_text_frame.text=notes[str(i)]
prs.save("SoundCheck P4e (editable).pptx"); print("saved", len(prs.slides.__iter__.__self__._sldIdLst))

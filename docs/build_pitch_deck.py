#!/usr/bin/env python3
"""Build the editable SmartDine pitch deck. Requires python-pptx and LibreOffice for PDF export."""
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
r = Presentation(); r.slide_width = Inches(13.333); r.slide_height = Inches(7.5)
cream='FAF5EE'; dark='271B15'; muted='665445'; terra='A94F32'; gold='D6AA63'; green='526B45'; white='FFFDF9'; sand='EEE1CE'
def rgb(h): return RGBColor.from_string(h)
def rect(s,x,y,w,h,color, radius=False):
    sh=s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE if radius else MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h)); sh.fill.solid(); sh.fill.fore_color.rgb=rgb(color); sh.line.fill.background(); return sh
def txt(s,text,x,y,w,h,size=18,color=dark,bold=False,font='Arial',align=None):
    box=s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)); tf=box.text_frame; tf.clear(); tf.word_wrap=True
    tf.margin_left=Pt(0); tf.margin_right=Pt(0); tf.margin_top=Pt(1); tf.margin_bottom=Pt(0)
    p=tf.paragraphs[0]; p.text=text; p.font.name=font; p.font.size=Pt(size); p.font.bold=bold; p.font.color.rgb=rgb(color)
    if align is not None: p.alignment=align
    return box
def base(kicker,title,n):
    s=r.slides.add_slide(r.slide_layouts[6]); s.background.fill.solid(); s.background.fill.fore_color.rgb=rgb(cream)
    for i,c in enumerate([terra,gold,green,sand]*14): rect(s,i*.24,0,.24,.055,c)
    txt(s,kicker.upper(),.65,.35,11,.25,10,terra,True)
    txt(s,title,.65,.78,12,1.05,32,dark,True,'Georgia')
    rect(s,.65,7.02,12,.012,'DACBB8'); txt(s,'SMARTDINE VOICE  /  NAMMA MANE TIFFINS',.65,7.12,9,.18,9,muted,True); txt(s,f'{n:02}',12.1,7.1,.55,.22,10,terra,True,align=PP_ALIGN.RIGHT)
    return s
def card(s,x,y,w,h,label,body):
    rect(s,x,y,w,h,white,True); txt(s,label,x+.25,y+.25,w-.5,.5,20,terra,True,'Georgia'); txt(s,body,x+.25,y+.9,w-.5,h-1.05,17,dark)
def cover():
    s=r.slides.add_slide(r.slide_layouts[6]); s.background.fill.solid(); s.background.fill.fore_color.rgb=rgb(dark)
    s.shapes.add_picture(str(ROOT/'client/public/dishes/masala-dosa.jpg'), Inches(7.55),0,width=Inches(5.78),height=Inches(7.5))
    rect(s,0,0,7.7,7.5,dark); rect(s,.7,.7,.65,.06,gold)
    txt(s,'NAMASKARA  /  A SMARTER TABLE',.7,1.02,6.3,.3,11,gold,True)
    txt(s,'SmartDine\nVoice',.7,1.55,6.6,2.05,48,cream,True,'Georgia')
    txt(s,'Your restaurant. Your language.\nJust speak.',.72,4.0,6.1,.9,23,cream)
    txt(s,'MOUSIN ALI  ·  ASTITVA SINGH  ·  SARTHAK SIDHANT',.72,6.75,6.3,.35,10,gold,True)
cover()
s=base('The problem','An unfamiliar menu should not be a barrier.',2)
card(s,.65,2.15,3.85,2.65,'For diners','Unfamiliar dish names make ingredients, spice and dietary choices hard to understand.')
card(s,4.74,2.15,3.85,2.65,'For restaurants','Busy staff repeat the same explanations while managing orders at the table.')
card(s,8.83,2.15,3.85,2.65,'The opportunity','Make regional food easier to discover through a simple conversation.')
txt(s,'Built for tourists, students, migrants and families dining across languages.',.7,5.4,11.8,.6,20,green,True)
s=base('The experience','Scan. Speak. Discover. Order.',3)
for i,(a,b) in enumerate([('01  SCAN','Open the table assistant. No app or account.'),('02  ASK','Speak or type in your preferred language.'),('03  CHOOSE','Explore available dishes and build your cart.'),('04  CONFIRM','Review the total, then send the order.')]): card(s,.65+i*3.13,2.15,2.91,2.9,a,b)
txt(s,'English  ·  Hindi  ·  Kannada  ·  Tamil  ·  Telugu',.7,5.65,12,.5,21,green,True)
s=base('Prototype in action','From a question to the kitchen.',4)
rect(s,.65,2.05,7.3,3.85,white,True)
txt(s,'“Suggest a vegetarian meal under ₹200.”',.98,2.42,6.65,.8,24,dark,True,'Georgia')
txt(s,'The assistant checks the menu, answers aloud and shows matching dishes.',.98,3.48,6.55,.85,19,muted)
txt(s,'Cart  →  explicit confirmation  →  live table order',.98,4.85,6.55,.55,16,terra,True)
s.shapes.add_picture(str(ROOT/'client/public/dishes/bisi-bele-bath.jpg'), Inches(8.4), Inches(2.05),width=Inches(4.25),height=Inches(3.85))
s=base('Built for trust','The menu and cart are the source of truth.',5)
card(s,.65,2.1,3.85,3.1,'Available only','Sold-out dishes cannot be added; alternatives can be suggested.')
card(s,4.74,2.1,3.85,3.1,'Dietary context','Preferences carry through the session; unknown details prompt a waiter request.')
card(s,8.83,2.1,3.85,3.1,'You confirm','The server calculates totals. An order is sent only after explicit confirmation.')
txt(s,'Prototype data must be verified by the restaurant, especially for allergens.',.7,5.75,11.8,.55,17,muted)
s=base('Who & how many','A large market. A focused first step.',6)
txt(s,'500,000+',.7,2.15,5,.8,42,terra,True,'Georgia'); txt(s,'restaurants represented by the National Restaurant Association of India',.72,3.05,5.1,1.15,19,dark)
txt(s,'121',7,2.15,4,.8,42,green,True,'Georgia'); txt(s,'languages in India’s 2011 Census classification',7.02,3.05,5.1,1.15,19,dark)
txt(s,'First customers: independent Bengaluru tiffin rooms and regional restaurants.\nThese figures describe context, not our addressable market or customer count.',.72,5.02,11.9,.8,16,muted)
txt(s,'Sources: nrai.org  |  censusindia.gov.in/nada/index.php/catalog/42458/download/46089/C-16_25062018.pdf',.72,6.48,12,.32,9,muted)
s=base('Launch plan','Start local. Learn at the table.',7)
card(s,.65,2.15,3.85,3.0,'01  Pilot','Invite Bengaluru restaurants to trial table QR ordering with real diners.')
card(s,4.74,2.15,3.85,3.0,'02  Learn','Measure order completion, staff feedback and where voice fails.')
card(s,8.83,2.15,3.85,3.0,'03  Grow','Improve onboarding and approach regional restaurants and POS partners.')
txt(s,'Pilot and expansion are proposed next steps, not existing traction.',.7,5.7,11.8,.45,17,muted)
s=base('Dependencies & resilience','Voice first, with a reliable way to continue.',8)
card(s,.65,2.15,3.85,3.2,'Optional cloud','Gemini or Sarvam can provide AI and speech; usage may incur costs.')
card(s,4.74,2.15,3.85,3.2,'Keyless fallback','Built-in intent handling and browser speech are available without API keys; capabilities vary.')
card(s,8.83,2.15,3.85,3.2,'Always a path','If speech is unavailable, diners can type, browse and order by touch.')
txt(s,'Browser speech depends on browser, device and network. The prototype is not a production POS.',.7,5.8,12,.65,16,muted)
s=base('The team','Let every guest feel at home.',9)
txt(s,'SmartDine Voice',.7,2.08,8,1,36,terra,True,'Georgia')
txt(s,'Your restaurant. Your language. Just speak.',.72,3.14,10,.6,22,dark)
txt(s,'Mousin Ali  /  Team Leader\nAstitva Singh  /  Team Member\nSarthak Sidhant  /  Team Member',.72,4.15,9,1.4,19,muted)
txt(s,'WORKING PROTOTYPE  ·  20 DISHES  ·  LIVE KITCHEN DASHBOARD',.72,6.4,11,.35,11,green,True)
r.save(str(ROOT/'docs/SmartDine-Voice-Pitch-Deck.pptx'))

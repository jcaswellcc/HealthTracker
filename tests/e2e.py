# End-to-end test in demo mode. Run: python3 -m http.server 8765 (in the repo), then python3 tests/e2e.py
import sys, json
from playwright.sync_api import sync_playwright
BASE='http://localhost:8765/'
errors=[]
with sync_playwright() as p:
    b=p.chromium.launch()
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, geolocation={'latitude':42.903,'longitude':-79.617}, permissions=['geolocation'])
    pg=ctx.new_page()
    pg.on('console', lambda m: errors.append(f'{m.type}: {m.text}') if m.type in ('error','warning') else None)
    pg.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    pg.on('dialog', lambda d: d.accept('School') if d.type=='prompt' else d.accept())
    pg.goto(BASE); pg.wait_for_selector('#fname')
    pg.fill('#fname','Test Family'); pg.click('#create')
    pg.wait_for_selector('#addperson')
    for n in ['Dad','Mom','Kid 1','Kid 2']:
        pg.fill('#addperson input[name=n]', n); pg.click('#addperson button'); pg.wait_for_timeout(250)
    pg.click('#placeme'); pg.wait_for_timeout(600)
    pg.screenshot(path='/tmp/s_setup.png', full_page=True)
    pg.click('text=Start logging'); pg.wait_for_selector('.weather-card')
    # quick log fever for Kid 1
    pg.click('a.chip:has-text("Fever")'); pg.wait_for_selector('#evform')
    pg.click('#who [data-person]:has-text("Kid 1")')
    pg.click('#sev [data-v="3"]')
    pg.fill('input[name=tempC]','101.5')
    pg.select_option('select[name=episodeId]','new'); pg.fill('input[name=newEpisodeTitle]','Cold')
    pg.select_option('select[name=caughtFrom]', label='Kid 2')
    pg.click('#tags [data-v="Poor sleep"]')
    pg.fill('textarea[name=notes]','Home from school')
    pg.click('button[type=submit]'); pg.wait_for_timeout(800)
    # meds
    pg.goto(BASE+'#/add?quick=Gave%20meds'); pg.wait_for_selector('#evform')
    pg.click('#who [data-person]:has-text("Kid 1")'); pg.fill('input[name=medication]','Children’s ibuprofen')
    pg.click('button[type=submit]'); pg.wait_for_timeout(800)
    # older event for Kid 2 joining same illness
    pg.goto(BASE+'#/add?quick=Cough'); pg.wait_for_selector('#evform')
    pg.click('#who [data-person]:has-text("Kid 2")')
    pg.fill('input[name=at]','2026-12-17T08:30')
    pg.click('button[type=submit]'); pg.wait_for_timeout(800)
    shots={}
    for name,h in [('home','#/home'),('timeline','#/timeline'),('calendar','#/calendar'),('weather','#/weather'),('insights','#/insights'),('settings','#/settings'),('data','#/data')]:
        pg.goto(BASE+h); pg.wait_for_timeout(900); pg.screenshot(path=f'/tmp/s_{name}.png', full_page=True)
    # person timeline + summary
    pg.goto(BASE+'#/home'); pg.wait_for_timeout(400)
    pg.click('a.card:has-text("Kid 1")'); pg.wait_for_timeout(600); pg.screenshot(path='/tmp/s_person.png', full_page=True)
    pg.click('text=Doctor summary'); pg.wait_for_timeout(600); pg.screenshot(path='/tmp/s_summary.png', full_page=True)
    # insights prepare
    pg.goto(BASE+'#/insights'); pg.wait_for_timeout(300); pg.click('#prep'); pg.wait_for_selector('#copy', timeout=20000); pg.screenshot(path='/tmp/s_insights2.png', full_page=True)
    # CSV import
    csv='Date,Kid,What happened,Temp,Meds\n2025-03-03,E,fever and cough,101.2,\nlast tues,Kid 1,cough,,\n2025-10-12,Kid 1 & Kid 2,stomach bug vomiting,,\n2025-11-02,Mom,headache,,Tylenol\n'
    open('/tmp/sick.csv','w').write(csv)
    pg.goto(BASE+'#/data'); pg.wait_for_timeout(300)
    pg.set_input_files('#csvin','/tmp/sick.csv'); pg.wait_for_selector('text=Review import'); pg.wait_for_timeout(300)
    pg.screenshot(path='/tmp/s_import.png', full_page=True)
    pg.select_option('select[data-name="E"]', label='Kid 1'); pg.wait_for_timeout(300)
    pg.click('[data-skip]'); pg.wait_for_timeout(300)
    txt=pg.inner_text('#go'); print('import button:',txt)
    pg.click('#go'); pg.wait_for_timeout(1500)
    pg.goto(BASE+'#/data'); pg.wait_for_timeout(500); pg.screenshot(path='/tmp/s_data2.png', full_page=True)
    # backup export
    with pg.expect_download() as d: pg.click('#json')
    path=d.value.path(); j=json.load(open(path)); print('backup events',len(j['events']),'people',len(j['people']),'episodes',len(j['episodes']))
    # edit + delete flow
    pg.goto(BASE+'#/timeline'); pg.wait_for_timeout(400)
    print('timeline cards', pg.locator('a.card').count())
    b.close()
print('ERRORS:'); print('\n'.join(e for e in errors if 'fonts.g' not in e and 'open-meteo' not in e and 'ERR_' not in e) or 'none')
print('all errors count', len(errors))

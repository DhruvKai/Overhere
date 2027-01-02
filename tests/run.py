"""Tests for the website, in a real browser, against a pretend database (backend.py). No real account or server is used:
the browser can't reach any address except this computer.

    python tests/run.py              every test, several at a time (about half a minute)
    python tests/run.py chat join    only tests with "chat" or "join" in the name

Needs Python with Playwright and its Chromium (pip install playwright, then playwright install chromium).
Each test is a function named test_...; it gets a page that is signed in as Asha, and the pretend database as `db`.
"""
import functools, http.server, json, multiprocessing, os, re, sys, threading, time, traceback
from playwright.sync_api import sync_playwright, expect

sys.dont_write_bytecode = True
sys.path[:0] = [os.path.dirname(__file__), os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools')]
from backend import *
import serve

KEY = 'sb-tzjdikyijtsyoqzdsbxk-auth-token'   # the test project's login, in localStorage (config.js picks that project on localhost)
TURNSTILE = "window.turnstile={render:(b,o)=>{setTimeout(()=>o.callback('token'),0);return 1},remove(){}}"
# Supabase Realtime, pretended: joins work, and window.__ping() is the database saying "something changed for you"
SOCKET = """(()=>{const all=[];window.WebSocket=class{constructor(){this.readyState=0;this.topics=[];all.push(this);setTimeout(()=>{this.readyState=1;this.onopen&&this.onopen({})},0)}
 send(raw){const m=JSON.parse(raw),arr=Array.isArray(m),[jr,ref,topic,event,payload]=arr?m:[m.join_ref,m.ref,m.topic,m.event,m.payload];
  const out=(t,e,p,r)=>this.onmessage&&this.onmessage({data:JSON.stringify(arr?[jr,r,t,e,p]:{topic:t,event:e,payload:p,ref:r,join_ref:jr})});this.out=out;
  if(event==='phx_join'){const pc=(payload.config.postgres_changes||[]).map((c,i)=>({id:i+1,...c}));this.topics.push([topic,pc]);setTimeout(()=>out(topic,'phx_reply',{status:'ok',response:{postgres_changes:pc}},ref),0)}
  else setTimeout(()=>out(topic,'phx_reply',{status:'ok',response:{}},ref),0)}
 close(){this.readyState=3;this.onclose&&this.onclose({})}};Object.assign(window.WebSocket,{CONNECTING:0,OPEN:1,CLOSING:2,CLOSED:3});
 window.__ping=()=>all.forEach(s=>s.topics.forEach(([t,pc])=>s.out(t,'postgres_changes',{ids:pc.map(c=>c.id),data:{type:'UPDATE',schema:'public',table:'pings',commit_timestamp:'2026-01-01T00:00:00Z',columns:[],record:{},old_record:{},errors:null}},null)))})()"""


class Site:
    """One browser; open() gives a fresh tab with its own pretend database."""
    def __init__(self, pw, port):
        self.port = port
        self.browser = pw.chromium.launch(args=['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost'])

    def open(self, path='app', db=None, signed_in=True, **opts):
        self.errors = []
        ctx = self.browser.new_context(viewport={'width': 1100, 'height': 800}, reduced_motion='reduce', timezone_id='Asia/Kolkata', locale='en-IN', service_workers='block', **opts)
        ctx.set_default_timeout(8000)
        ctx.route('**/*.supabase.co/**', (db or Backend()).handle)
        ctx.route('https://challenges.cloudflare.com/**', lambda r: r.fulfill(content_type='text/javascript', body=TURNSTILE))
        ctx.add_init_script(SOCKET)
        if signed_in:
            ctx.add_init_script(f"if(!sessionStorage.t_in){{sessionStorage.t_in=1;localStorage.setItem({json.dumps(KEY)},{json.dumps(json.dumps(session()))})}}")
        page = ctx.new_page()
        page.on('pageerror', lambda e: self.errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{self.port}/{path}')
        return page


def app(site, db, **opts):
    page = site.open(db=db, **opts)
    expect(page.locator('main')).to_be_visible()
    return page


act_btn = lambda page, a, **d: page.locator(f'[data-a="{a}"]' + ''.join(f'[data-{k}="{v}"]' for k, v in d.items())).first
toast = lambda page, text: expect(page.locator('#toast')).to_contain_text(text)
close = lambda page: page.locator('#screen .ov [data-a="close"]').first.click()


def wait(check, what, secs=5):
    end = time.time() + secs
    while not check():
        assert time.time() < end, 'waited for: ' + what
        time.sleep(.03)


def refreshed(page, db, trigger='__ping()'):
    """Something changed on the server: wait until the page has read it."""
    n = db.count('app_state')
    page.evaluate(trigger)
    for _ in range(200):
        if db.count('app_state') > n:
            break
        page.wait_for_timeout(25)
    else:
        raise AssertionError('the page never read the new data')
    page.wait_for_timeout(150)


# ---------- a plan card grows into its plan and back ----------
def test_card_opens_and_closes(site):
    page = app(site, Backend())
    page.emulate_media(reduced_motion='no-preference')
    for tab in ('discover', 'swipe'):
        act_btn(page, 'tab', t=tab).evaluate('e=>e.click()')
        card = page.locator('#screen main [data-a="detail"]').first
        before = card.bounding_box()
        card.click(position={'x': 120, 'y': 40})
        expect(page.locator('.pgrow')).to_have_count(0)
        expect(page.locator('#screen .ov .sheet')).to_contain_text('Filter coffee and a walk')
        assert card.evaluate('e=>e.style.visibility') == ''
        # stop the closing just before it lands: the copy is where the card is, with the card's words, fully showing
        page.evaluate("()=>{closeModal();window.an=document.querySelector('.ov.growing').getAnimations({subtree:true});an.forEach(a=>{a.pause();a.currentTime=299.9})}")
        copy = page.locator('.pgrow .pgc')
        assert copy.inner_text() and copy.evaluate('e=>getComputedStyle(e).opacity') == '1'
        assert all(abs(copy.bounding_box()[k] - before[k]) < 1.5 for k in before), (tab, before, copy.bounding_box())
        page.evaluate('()=>an.forEach(a=>a.finish())')
        expect(page.locator('#screen .ov')).to_have_count(0)
        expect(card).to_be_visible()
    assert not site.errors, site.errors


# ---------- signing in and up ----------
def test_signin_wrong_then_right(site):
    db = Backend()
    page = site.open('app?signin', db, signed_in=False)
    page.fill('#a_email', 'asha@example.com'); page.fill('#a_pw', 'wrong-pass-1'); page.click('#a_go')
    expect(page.locator('#a_formerr')).to_contain_text('Wrong email or password')
    page.fill('#a_pw', 'Right-horse-9'); page.click('#a_go')
    expect(page.locator('main')).to_contain_text("What's happening this week?")
    assert db.args('token')['email'] == 'asha@example.com'


def test_home_page_hands_over_to_signin(site):
    page = site.open('', signed_in=False)
    page.click('#tab_in'); page.fill('#au_email', 'not-an-email'); page.click('#au_f button[type=submit]')
    expect(page.locator('#au_email_err')).not_to_be_empty()
    page.fill('#au_email', 'asha@example.com'); page.click('#au_f button[type=submit]')
    page.wait_for_url(re.compile('/app'))
    expect(page.locator('#a_email')).to_have_value('asha@example.com')


def test_signup_questions_then_profile(site):
    db = Backend(new=True)
    page = site.open(db=db)
    for i in range(3):
        page.locator('input[name=s_int]').nth(i).check(force=True)
    act_btn(page, 'sunext').click()
    page.locator('input[name=s_avail]').first.check(force=True); act_btn(page, 'sunext').click()
    page.fill('#s_dob', '2015-01-01'); act_btn(page, 'sunext').click()
    expect(page.locator('#screen')).to_contain_text('Overhere is for adults'); close(page)
    page.fill('#s_dob', '1998-04-02'); act_btn(page, 'sunext').click()
    page.locator('input[name=s_gender][value=Woman]').check(force=True); act_btn(page, 'sunext').click()
    page.fill('#o_name', 'Asha'); page.fill('#o_last', 'Rao'); page.fill('#o_hood', 'Sector 17, Chandigarh')
    act_btn(page, 'ob2').click()
    expect(page.locator('#screen')).to_contain_text('Add two photos of you')
    p = db.args('save_profile')['p']
    assert p['dob'] == '1998-04-02' and p['gender'] == 'Woman' and len(p['ints']) == 3 and p['hood'] == 'Sector 17, Chandigarh', p


def test_signout(site):
    page = app(site, Backend())
    act_btn(page, 'tab', t='profile').click(); act_btn(page, 'settings').click(); act_btn(page, 'signout').click()
    expect(page.locator('#a_email')).to_be_visible()


# ---------- plans ----------
def test_post_a_plan(site):
    db = Backend()
    page = app(site, db)
    act_btn(page, 'newpost').click()
    page.fill('#f_desc', 'porn night'); page.fill('#f_venue', VENUE); act_btn(page, 'submitpost').click(force=True)
    toast(page, "isn't allowed"); assert db.count('post_activity') == 0
    page.select_option('#f_cat', 'cafe'); page.fill('#f_desc', 'Chai at the lake'); page.locator('[name=f_cap][value="5"]').check(force=True)
    page.fill('#f_total', '600'); act_btn(page, 'submitpost').click()
    expect(page.locator('main')).to_contain_text('My Activities'); expect(page.locator('main')).to_contain_text('Chai at the lake')
    p = db.args('post_activity')['p']
    assert (p['cat'], p['cap'], p['total'], p['aud'], p['venue']) == ('cafe', 5, 600, None, VENUE), p


def test_post_fails_and_can_be_sent_again(site):
    db = Backend(); db.fail['post_activity'] = 'You have too many plans up'
    page = app(site, db)
    act_btn(page, 'newpost').click(); page.fill('#f_desc', 'Chai at the lake'); page.fill('#f_venue', VENUE); act_btn(page, 'submitpost').click()
    toast(page, 'too many plans'); expect(act_btn(page, 'submitpost')).to_be_enabled(); expect(page.locator('#f_desc')).to_have_value('Chai at the lake')
    db.fail.clear(); act_btn(page, 'submitpost').click(); expect(page.locator('main')).to_contain_text('Chai at the lake')


def test_edit_and_cancel_a_plan(site):
    db = Backend()
    page = app(site, db)
    act_btn(page, 'tab', t='acts').click(); act_btn(page, 'hostview', id=MINE).click(); act_btn(page, 'editact').click()
    page.fill('#f_desc', 'Board games, new time'); act_btn(page, 'submitpost').click(); toast(page, 'Changes saved')
    act_btn(page, 'cancelact').click(); act_btn(page, 'docancel').click()
    expect(page.locator('main')).to_contain_text('No plans yet'); assert db.args('cancel_activity') == {'p_act': MINE}


def test_join_from_discover_then_withdraw(site):
    db = Backend()
    page = app(site, db)
    act_btn(page, 'tab', t='discover').click(); act_btn(page, 'askreq', id=COFFEE).click()
    page.fill('#r_note', 'Hello!'); act_btn(page, 'request').click(); toast(page, 'Request sent to Rohan')
    assert db.args('request_join') == {'p_act': COFFEE, 'p_note': 'Hello!'}
    act_btn(page, 'tab', t='reqs').click(); page.locator(f'.li[data-id="{COFFEE}"]').click(); expect(page.locator('.sheet')).to_contain_text('Your request: Pending')
    act_btn(page, 'withdraw').click(); toast(page, 'Request withdrawn')
    expect(act_btn(page, 'askreq', id=COFFEE)).to_be_visible()


def test_swipe_right_asks_to_join(site):
    db = Backend()
    page = app(site, db)
    expect(page.locator('.card.top')).to_contain_text('Filter coffee')
    page.keyboard.press('ArrowRight'); act_btn(page, 'request').click(); toast(page, 'Request sent')
    expect(page.locator('.card.top')).to_contain_text('Easy morning trek')
    page.keyboard.press('ArrowLeft'); expect(page.locator('main')).to_contain_text('All upcoming plans')
    wait(lambda: db.count('save_state') and TREK in db.args('save_state')['s']['dismissed'] or page.wait_for_timeout(50), 'the skip to be saved')


def test_full_plan(site):
    db = Backend(); p = db.find(COFFEE); p.update(status='full', mcount=4)
    db.state['reqs'].append({'id': req(9), 'act': COFFEE, 'user': ME, 'note': '', 'status': 'waitlist', 'at': NOW()})   # from before the waitlist ended
    page = app(site, db)
    act_btn(page, 'tab', t='discover').click(); expect(page.locator('main')).not_to_contain_text('Filter coffee')
    act_btn(page, 'tab', t='reqs').click(); page.locator(f'.li[data-id="{COFFEE}"]').click()
    expect(page.locator('.sheet')).to_contain_text('Your request: Closed'); expect(page.locator('.sheet')).to_contain_text('Full'); expect(page.locator('#screen')).not_to_contain_text(re.compile('waitlist', re.I))


def test_host_accepts_and_removes(site):
    db = Backend()
    page = app(site, db)
    act_btn(page, 'tab', t='acts').click(); act_btn(page, 'hostview', id=MINE).click()
    expect(page.locator('.sheet')).to_contain_text('Can I bring Catan?')
    act_btn(page, 'acc').click(); toast(page, 'Accepted'); expect(page.locator('.sheet')).to_contain_text('2/4 accepted')
    act_btn(page, 'chat').click(); act_btn(page, 'members').click(); act_btn(page, 'rmmember', u=MEERA).click()
    act_btn(page, 'doremove').click(); toast(page, 'Pick a reason')
    page.locator('input[name=rm_r]').first.check(); act_btn(page, 'doremove').click(); toast(page, 'Meera was removed')
    assert db.args('remove_member') == {'p_act': MINE, 'p_user': MEERA, 'p_reason': 'They asked to be removed'}


def test_leave_a_plan(site):
    db = Backend()
    page = app(site, db)
    act_btn(page, 'tab', t='reqs').click(); page.locator(f'.li[data-id="{GOING}"]').click(); act_btn(page, 'leave').click()
    page.locator('input[name=lv_r][value=Other]').check(); act_btn(page, 'doleave').click(); toast(page, 'Say why in your own words')
    page.fill('#lv_other', 'Exam moved'); act_btn(page, 'doleave').click(); toast(page, 'You left')
    assert db.args('leave_activity') == {'p_act': GOING, 'p_reason': 'Exam moved'}


def test_rate_a_meetup(site):
    db = Backend()
    page = app(site, db)
    act_btn(page, 'tab', t='reqs').click(); act_btn(page, 'rate', id=DONE).click(); act_btn(page, 'dorate').click(); toast(page, 'Tap the stars')
    page.locator('input[name=rt_star][value="5"]').check(force=True); page.locator('input[name=rt_host][value="4"]').check(force=True); act_btn(page, 'dorate').click()
    expect(page.locator('.sheet')).to_contain_text('And Overhere itself?'); assert db.args('rate_activity')['p_stars'] == 5


def test_discover_filters_sort_save_and_map(site):
    db = Backend()
    page = app(site, db)
    act_btn(page, 'tab', t='discover').click(); expect(page.locator('.ac')).to_have_count(3)
    act_btn(page, 'filters').click(); act_btn(page, 'fcat', k='theatre').click(); close(page); expect(page.locator('.ac')).to_have_count(1)
    act_btn(page, 'freset').click(); act_btn(page, 'sortmenu').click(); act_btn(page, 'fsort', k='soon').click(); expect(page.locator('.ac').first).to_contain_text('Filter coffee')
    act_btn(page, 'save', id=LATER).click(); toast(page, 'Saved'); act_btn(page, 'fview', k='map').click(); expect(page.locator('.lpin, .lclu').first).to_be_visible()
    act_btn(page, 'tab', t='reqs').click(); expect(page.locator('main')).to_contain_text('Saved for later')


# ---------- chat ----------
def open_chat(page, a=GOING):
    act_btn(page, 'chats').click(); act_btn(page, 'chat', id=a).click(); expect(page.locator('#msgs')).to_be_visible()


gap = "(()=>{const m=document.getElementById('msgs');return Math.round(m.scrollHeight-m.scrollTop-m.clientHeight)})()"


def test_chat_send_receive_and_vote(site):
    db = Backend()
    page = app(site, db); open_chat(page)
    expect(page.locator('#msgs')).to_contain_text('Message number 40'); assert page.evaluate(gap) < 5, 'opens at the newest message'
    page.fill('#c_in', 'See you there <3'); page.keyboard.press('Enter'); expect(page.locator('.msg.me').last).to_have_text('See you there <3')
    expect(page.locator('#c_in')).to_have_value(''); assert page.evaluate(gap) < 5
    page.fill('#c_in', 'half a sent'); db.say(GOING, ZOYA, 'Great!'); refreshed(page, db)
    expect(page.locator('#msgs')).to_contain_text('Great!'); expect(page.locator('#c_in')).to_have_value('half a sent'); assert page.evaluate(gap) < 5
    assert page.evaluate("document.activeElement.id") == 'c_in'
    page.locator('.po').nth(1).click(); expect(page.locator('.po').nth(1)).to_have_attribute('aria-pressed', 'true')


def test_chat_send_fails_gives_the_text_back(site):
    db = Backend(); db.fail['send_message'] = 'Slow down a little'
    page = app(site, db); open_chat(page)
    page.fill('#c_in', 'Hello all'); act_btn(page, 'send').click(); toast(page, 'Slow down'); expect(page.locator('#c_in')).to_have_value('Hello all')


def test_chat_keeps_your_place_when_reading_back(site):
    db = Backend()
    page = app(site, db); open_chat(page)
    page.evaluate("document.getElementById('msgs').scrollTop=100"); page.wait_for_timeout(50)
    db.say(GOING, ZOYA, 'New one'); refreshed(page, db)
    expect(page.locator('#msgs')).to_contain_text('New one'); assert page.evaluate("document.getElementById('msgs').scrollTop") == 100
    page.fill('#c_in', 'Mine'); page.keyboard.press('Enter'); expect(page.locator('.msg.me').last).to_have_text('Mine'); page.wait_for_timeout(100)
    assert page.evaluate(gap) < 5, 'your own message is scrolled to'


# ---------- speed ----------
def test_nothing_new_draws_nothing(site):
    db = Backend()
    page = app(site, db); act_btn(page, 'tab', t='discover').click(); page.wait_for_timeout(1000)
    page.evaluate("document.querySelector('.ac').dataset.same=1"); refreshed(page, db); refreshed(page, db, "document.dispatchEvent(new Event('visibilitychange'))")
    assert page.evaluate("document.querySelector('.ac').dataset.same") == '1', 'the page was drawn again though nothing changed'
    db.find(COFFEE)['desc'] = 'Filter coffee, new spot'; refreshed(page, db); expect(page.locator('main')).to_contain_text('new spot')


def test_map_stays_when_nothing_new(site):
    db = Backend()
    page = app(site, db); act_btn(page, 'tab', t='discover').click(); act_btn(page, 'fview', k='map').click(); expect(page.locator('.lpin, .lclu').first).to_be_visible()
    page.wait_for_timeout(1000); page.evaluate("document.getElementById('lmap').dataset.same=1"); refreshed(page, db)
    assert page.evaluate("document.getElementById('lmap').dataset.same") == '1'


def test_change_undone_on_the_server_is_shown(site):
    """An action always draws the server's answer, even when it matches what was drawn before."""
    db = Backend(); db.fail['block_user'] = 'Try later'
    page = app(site, db); act_btn(page, 'tab', t='discover').click(); page.locator('.ac [data-a="user"]').first.click()
    act_btn(page, 'block').click(); toast(page, 'Try later'); expect(act_btn(page, 'block')).to_be_enabled()
    db.fail.clear(); act_btn(page, 'block').click(); expect(page.locator('.sheet')).to_contain_text('Unblock')


def test_offline_copy_works(site):
    """The service worker: after one visit, the app's own files all load with no connection."""
    ctx = site.browser.new_context()
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(f'http://localhost:{site.port}/'); page.evaluate('navigator.serviceWorker.ready'); page.wait_for_timeout(500)
    ctx.set_offline(True); page.goto(f'http://localhost:{site.port}/app.html')
    expect(page.locator('#a_email')).to_be_visible(); assert not errs, errs


# ---------- everything else opens ----------
def test_every_screen_opens(site):
    db = Backend()
    page = app(site, db)
    for t in ('discover', 'acts', 'reqs', 'profile', 'swipe'):
        act_btn(page, 'tab', t=t).click()
    act_btn(page, 'bell').click(); expect(page.locator('main')).to_contain_text('Meera wants to join'); act_btn(page, 'readall').click()
    act_btn(page, 'fb').click(); expect(page.locator('.sheet')).to_contain_text('Send feedback'); close(page)
    act_btn(page, 'tab', t='profile').click(); act_btn(page, 'editprofile').click(); page.fill('#p_job', 'Pilot'); act_btn(page, 'saveprofile').click(); toast(page, 'Profile saved')
    assert db.args('save_profile')['p']['job'] == 'Pilot'
    act_btn(page, 'settings').click(); act_btn(page, 'delacct').click(); expect(page.locator('.sheet')).to_contain_text('Delete your account'); close(page)
    act_btn(page, 'tab', t='discover').click(); act_btn(page, 'citymenu').click(); expect(page.locator('.sheet')).to_contain_text('Bengaluru'); close(page)
    page.locator(f'.ac[data-id="{COFFEE}"] h4').click(); act_btn(page, 'share').click(); expect(page.locator('#sh_txt')).to_have_value(re.compile('#act=' + COFFEE)); close(page); close(page)
    open_chat(page); act_btn(page, 'sos').click(); expect(page.locator('.sheet')).to_contain_text('112')


def test_invite_link(site):
    db = Backend()
    page = site.open('app.html#act=' + TREK, db)
    expect(page.locator('.sheet')).to_contain_text('Easy morning trek'); assert db.args('app_state') == {'p_act': TREK}


def test_add_phone_number(site):
    db = Backend(job='')
    page = app(site, db)
    act_btn(page, 'tab', t='profile').click(); act_btn(page, 'addphone').click(); page.fill('#ap_phone', '+91 98765 43210'); act_btn(page, 'apsend').click()
    page.fill('#ap_code', '123456'); act_btn(page, 'apconfirm').click(); toast(page, 'Phone number added')
    assert db.args('update_user')['phone'] == '+919876543210'


def test_other_pages_load(site):
    for path in ('', 'waitlist', 'addmin/', 'privacy', 'terms', 'credits'):
        page = site.open(path, signed_in=False); page.wait_for_timeout(150)
        assert not site.errors, (path, site.errors)
        page.context.close()


def test_feedback_and_waitlist_send(site):
    db = Backend()
    page = site.open('#feedback', db, signed_in=False)
    page.locator('#stars button').nth(3).click(); page.check('#c_store'); page.click('#go'); expect(page.locator('#main')).to_contain_text('Thank you'); assert db.args('send_feedback')['p']['rating'] == 4
    page = site.open('addmin/', db, signed_in=False); page.locator('input[type=password]').fill('x'); page.keyboard.press('Enter'); wait(lambda: db.count('admin_stats') or page.wait_for_timeout(30), 'the dashboard to ask')


# ---------- running them ----------
def work(names, port, out):
    with sync_playwright() as pw:
        for name in iter(names.get, None):
            site, t = Site(pw, port), time.time()
            try:
                globals()[name](site)
                bad = f'page errors: {site.errors}' if getattr(site, 'errors', None) else ''
            except BaseException:
                bad = traceback.format_exc(limit=-3)
            site.browser.close()
            out.put((name, bad, time.time() - t))


if __name__ == '__main__':
    todo = [n for n in globals().copy() if n.startswith('test_') and (len(sys.argv) < 2 or any(w in n for w in sys.argv[1:]))]

    class Quiet(serve.Pages):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=serve.WEB))
    srv.handle_error = lambda *a: None   # a page that closes mid-download isn't a problem
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    names, out, n = multiprocessing.Queue(), multiprocessing.Queue(), min(4, len(todo))
    for x in todo + [None] * n:
        names.put(x)
    ps = [multiprocessing.Process(target=work, args=(names, srv.server_port, out), daemon=True) for _ in range(n)]
    t0 = time.time(); [p.start() for p in ps]; failed = 0
    for _ in todo:
        name, bad, secs = out.get(timeout=120)
        failed += bool(bad); print(f"{'FAIL' if bad else 'ok  '} {name} ({secs:.1f}s)" + ('\n' + bad if bad else ''), flush=True)
    print(f'{len(todo) - failed} passed, {failed} failed in {time.time() - t0:.0f}s')
    sys.exit(bool(failed))

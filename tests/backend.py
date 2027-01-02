"""A pretend Overhere database for the tests: answers the same calls as Supabase, from memory, for one browser tab.
Nothing here reaches the internet. The shapes match app_state in schema-app.sql."""
import base64, json, time

NOW = lambda: int(time.time() * 1000)
HOUR, DAY = 3600_000, 86400_000
ME, ROHAN, MEERA, ZOYA = (f'{n}0000000-0000-4000-8000-000000000000' for n in '1234')
act = lambda n: f'aaaaaaaa-0000-4000-8000-{n:012d}'
req = lambda n: f'bbbbbbbb-0000-4000-8000-{n:012d}'
COFFEE, TREK, MINE, GOING, DONE, LATER = (act(n) for n in range(1, 7))
INTS = ['Coffee', 'Trekking', 'Live music']
VENUE = 'Blue Tokai, Sector 7, Chandigarh'
USER = {'id': ME, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'asha@example.com', 'email_confirmed_at': '2026-01-01T00:00:00Z',
        'phone': '', 'app_metadata': {'welcomed_at': '2026-01-01'}, 'user_metadata': {'terms_ok': True, 'pw_set': True}, 'identities': [{'id': '1'}]}


def jwt():
    enc = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
    return f"{enc({'alg': 'HS256', 'typ': 'JWT'})}.{enc({'sub': ME, 'role': 'authenticated', 'exp': int(time.time()) + 36000})}.c2ln"


def session(user=USER):
    return {'access_token': jwt(), 'token_type': 'bearer', 'expires_in': 36000, 'expires_at': int(time.time()) + 36000, 'refresh_token': 'r', 'user': user}


def person(i, name, gender, **k):
    return {'id': i, 'name': name, 'gender': gender, 'age': 27, 'job': 'Designer', 'bio': f'Hi, I am {name}', 'photo': None, 'photo2': None, 'face': True,
            'sample': False, 'ints': INTS[:1], 'avail': ['Weekend days'], 'hist': [], 'met': 4, 'shows': 4, 'noshows': 0, **k}


class Backend:
    def __init__(self, new=False, **me):
        t = NOW()
        t0 = t - t % HOUR
        self.calls, self.fail, self.msg_id = [], {}, 100
        plan = lambda i, host, cat, desc, when, **k: {'id': i, 'host': host, 'cat': cat, 'desc': desc, 'cap': 4, 'when': when, 'aud': None, 'venue': VENUE, 'cost': 'split',
            'total': None, 'hood': 'Sector 7, Chandigarh', 'lat': 30.7359, 'lng': 76.8043, 'repeat': '', 'status': 'open', 'created': t0 - DAY, 'mcount': 0,
            'dur': 2, 'relist': 0, 'att_done': False, 'my_att': None, 'my_reply': False, 'members': [], **k}
        msg = lambda n, a, who, text: {'id': n, 'act': a, 'from': who, 'sys': who is None, 'text': text, 'at': t0 - DAY + n * 60_000, 'poll': None, 'votes': None}
        poll = {**msg(41, GOING, ROHAN, None), 'poll': {'q': 'What time?', 'opts': ['5 pm', '6 pm']}, 'votes': [{'u': ROHAN, 'o': 0}]}
        note = lambda n, kind, title, text, a, **k: {'id': f'cccccccc-0000-4000-8000-{n:012d}', 'kind': kind, 'title': title, 'tag': '', 'tone': '', 'act': a, 'text': text,
            'flags': [], 'read': False, 'key': None, 'at': t0 - n * HOUR, **k}
        self.state = {
            'me': ME, 'email': USER['email'], 'mode': {'face': 'simulated', 'kyc': 'simulated'},
            'verify': {k: {'fails': 0, 'attempts': 0, 'max': 5, 'review': False} for k in ('face', 'kyc')},
            'profile': None if new else {'id': ME, 'name': 'Asha', 'last_name': 'Rao', 'dob': '1998-04-02', 'gender': 'Woman', 'hood': 'Sector 17, Chandigarh', 'lat': 30.74, 'lng': 76.78,
                'job': 'Teacher', 'bio': 'Tea person', 'ints': INTS, 'avail': ['Weekend days'], 'usage_ok': False, 'face': True, 'kyc': False, 'onboarded': True,
                'consent_version': 'app-v2', 'photo': None, 'photo2': None,
                'state': {'tips': {'safety1': True, 'swipe_left': True}, 'seenPost': t0, 'asked': {'request': True, 'post': True, 'swipe': True, 'rating': True}, 'noteSeen': 0,
                          'trusted': {'name': 'Mum', 'phone': '+91 98765 00000'}, 'actf': {}}, **me},
            'people': [person(ME, 'Asha', 'Woman'), person(ROHAN, 'Rohan', 'Man'), person(MEERA, 'Meera', 'Woman'), person(ZOYA, 'Zoya', 'Woman', noshows=3, met=7)],
            'acts': [
                plan(COFFEE, ROHAN, 'cafe', 'Filter coffee and a walk', t0 + 30 * HOUR),
                plan(TREK, MEERA, 'adventure', 'Easy morning trek', t0 + 3 * DAY, cost='own', aud=['Woman']),
                plan(MINE, ME, 'hangout', 'Board games at mine <b>', t0 + 2 * DAY, members=[ROHAN], mcount=1),
                plan(GOING, ROHAN, 'concerts', 'Indie gig night', t0 + 4 * DAY, members=[ME, ZOYA], mcount=2),
                plan(DONE, MEERA, 'movies', 'Old film screening', t0 - 2 * DAY, members=[ME], mcount=1, my_att='show'),
                plan(LATER, ZOYA, 'theatre', 'Street play', t0 + 12 * DAY, cap=2, cost='host'),
            ],
            'reqs': [{'id': req(1), 'act': MINE, 'user': MEERA, 'note': 'Can I bring Catan?', 'status': 'pending', 'at': t0 - 5 * HOUR},
                     {'id': req(2), 'act': MINE, 'user': ROHAN, 'note': '', 'status': 'accepted', 'at': t0 - 9 * HOUR},
                     {'id': req(3), 'act': GOING, 'user': ME, 'note': '', 'status': 'accepted', 'at': t0 - 9 * HOUR},
                     {'id': req(4), 'act': DONE, 'user': ME, 'note': '', 'status': 'accepted', 'at': t0 - 5 * DAY}],
            'msgs': [msg(1, GOING, None, 'Asha joined the plan')] + [msg(n, GOING, ROHAN if n % 2 else ZOYA, f'Message number {n}') for n in range(2, 41)] + [poll, msg(42, MINE, ROHAN, 'I will bring snacks')],
            'notes': [note(1, 'req', 'New request', 'Meera wants to join', MINE), note(2, 'update', 'New message', 'Zoya: Message number 40', GOING, flags=['chat'], key='chat:' + GOING),
                      note(3, 'remind', 'Coming up', 'Old reminder', GOING, read=True)],
            'ratings': [], 'reported': [], 'blocked': [], 'locked': 0, 'due': [], 'tpls': [], 'cities': [['chd', 'Chandigarh', 30.74, 76.78], ['blr', 'Bengaluru', 12.97, 77.59]],
            'city': None, 'city_auto': False, 'terms_v': 'app-v2'}
        if new:
            self.state.update(people=[], acts=[], reqs=[], msgs=[], notes=[])

    # ---- what the database functions do, as far as the tests need ----
    def find(self, i): return next(a for a in self.state['acts'] if a['id'] == i)
    def count(self, fn): return sum(1 for f, _ in self.calls if f == fn)
    def args(self, fn): return [a for f, a in self.calls if f == fn][-1]

    def say(self, a, who, text, poll=None):
        self.msg_id += 1
        self.state['msgs'].append({'id': self.msg_id, 'act': a, 'from': who, 'sys': False, 'text': text, 'at': NOW(), 'poll': poll, 'votes': [] if poll else None})

    def rpc(self, fn, a):
        self.calls.append((fn, a))
        if fn in self.fail:
            return 400, {'message': self.fail[fn]}
        s = self.state
        if fn == 'app_state':
            s['now'] = NOW()
            return 200, s
        if fn == 'save_state':
            s['profile']['state'] = a['s']
        elif fn == 'save_profile':
            if s['profile'] is None:
                s['profile'] = {'id': ME, 'face': False, 'kyc': False, 'onboarded': False, 'consent_version': 'app-v2', 'photo': None, 'photo2': None, 'state': {}}
            s['profile'].update(a['p'])
        elif fn == 'send_message':
            self.say(a['p_act'], ME, a['p_body'], a['p_poll'])
        elif fn == 'vote':
            m = next(x for x in s['msgs'] if x['id'] == a['p_msg'])
            m['votes'] = [v for v in m['votes'] if v['u'] != ME] + [{'u': ME, 'o': a['p_opt']}]
        elif fn == 'request_join':
            s['reqs'].append({'id': req(50), 'act': a['p_act'], 'user': ME, 'note': a['p_note'], 'status': 'pending', 'at': NOW()})
            return 200, 'pending'
        elif fn == 'withdraw_request':
            s['reqs'] = [r for r in s['reqs'] if not (r['act'] == a['p_act'] and r['user'] == ME)]
        elif fn == 'decide_request':
            r = next(r for r in s['reqs'] if r['id'] == a['p_req'])
            r['status'] = 'accepted' if a['p_accept'] else 'rejected'
            if a['p_accept']:
                p = self.find(r['act']); p['members'].append(r['user']); p['mcount'] += 1
        elif fn == 'leave_activity':
            p = self.find(a['p_act']); p['members'].remove(ME); p['mcount'] -= 1
            next(r for r in s['reqs'] if r['act'] == a['p_act'] and r['user'] == ME)['status'] = 'left'
        elif fn == 'remove_member':
            p = self.find(a['p_act']); p['members'].remove(a['p_user']); p['mcount'] -= 1
            next(r for r in s['reqs'] if r['act'] == a['p_act'] and r['user'] == a['p_user'])['status'] = 'removed'
        elif fn == 'post_activity':
            p = a['p']
            s['acts'].append({**self.find(MINE), **{k: p[k] for k in ('cat', 'desc', 'cap', 'when', 'dur', 'aud', 'venue', 'lat', 'lng', 'cost', 'total', 'repeat')},
                              'id': act(50), 'members': [], 'mcount': 0, 'created': NOW()})
            return 200, act(50)
        elif fn == 'edit_activity':
            self.find(a['p_act']).update({k: a['p'][k] for k in ('desc', 'cap', 'when', 'cost')})
        elif fn == 'cancel_activity':
            s['acts'] = [x for x in s['acts'] if x['id'] != a['p_act']]
        elif fn == 'rate_activity':
            s['ratings'].append({'act': a['p_act'], 'ok': a['p_ok'], 'stars': a['p_stars'], 'people': {}, 'at': NOW()})
        elif fn == 'block_user':
            s['blocked'].append(a['p_user'])
        elif fn == 'read_notifications':
            for n in s['notes']:
                if a['p_ids'] is None or n['id'] in a['p_ids']:
                    n['read'] = True
        return 200, None

    # ---- the web side ----
    def handle(self, route):
        r = route.request
        path = r.url.split('.supabase.co')[1].split('?')[0]
        body = json.loads(r.post_data) if r.post_data and r.post_data.startswith('{') else {}
        code, out = 200, {}
        if path.startswith('/rest/v1/rpc/'):
            code, out = self.rpc(path.rsplit('/', 1)[1], body)
        elif path == '/auth/v1/token':
            self.calls.append(('token', body))
            code, out = (200, session()) if body.get('password') == 'Right-horse-9' else (400, {'error_code': 'invalid_credentials', 'msg': 'Invalid login credentials'})
        elif path == '/auth/v1/user':
            if r.method == 'PUT':
                self.calls.append(('update_user', body))
            out = USER
        elif path == '/auth/v1/verify':
            self.calls.append(('verify', body))
            out = session({**USER, 'phone': '919876543210', 'phone_confirmed_at': '2026-01-01T00:00:00Z'})
        else:
            self.calls.append((path, body))
        route.fulfill(status=code, content_type='application/json', body=json.dumps(out),
                      headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*'})

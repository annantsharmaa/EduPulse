"""Disposable CI stack only: verify actual TLS, SPA routing, admin auth, revocation."""
import json
import os
import ssl
import subprocess
import sys
import urllib.error
import urllib.request

base = 'https://localhost'
context = ssl.create_default_context(cafile=sys.argv[1])
password = os.environ['SMOKE_ADMIN_PASSWORD']

def request(path, *, method='GET', body=None, headers=None, expected=200):
    hdrs = dict(headers or {})
    if body is not None:
        hdrs['Content-Type'] = 'application/json'
        body = json.dumps(body).encode()
    req = urllib.request.Request(base + path, method=method, data=body, headers=hdrs)
    try:
        res = urllib.request.urlopen(req, context=context, timeout=15)
    except urllib.error.HTTPError as exc:
        res = exc
    with res:
        if res.status != expected:
            raise RuntimeError(f'{method} {path}: expected HTTP {expected}, received {res.status}')
        return res.read(), res.headers

root, rh = request('/')
dashboard, dh = request('/dashboard')
assert b'id="root"' in root and dashboard == root, 'SPA entry/fallback is broken'
assert rh.get('Content-Security-Policy'), 'Missing CSP for frontend'
assert 'no-cache' in dh.get('Cache-Control', ''), 'SPA must not receive permanent cache headers'
ready, _ = request('/ready')
assert json.loads(ready)['status'] == 'ready'
request('/api/v1/auth/profile', expected=401)
auth = {'email': 'admin@edupulse.invalid', 'password': password}
request('/api/v1/auth/login', method='POST', body=auth, headers={'Origin': 'https://wrong.invalid'}, expected=403)
body, h = request('/api/v1/auth/login', method='POST', body=auth, headers={'Origin': base})
data = json.loads(body)['data']
assert data['user']['role'] == 'ADMIN' and 'refreshToken' not in data
assert data['user'].get('mfaRequired') is True, 'Production ADMIN enrollment must be required'
cookie = h.get('Set-Cookie', '')
for attribute in ('secure', 'httponly', 'samesite=strict'):
    assert attribute in cookie.lower(), f'Missing {attribute} in production refresh cookie'
token = data['accessToken']
headers = {'Origin': base, 'Authorization': 'Bearer ' + token}
profile, _ = request('/api/v1/auth/profile', headers=headers)
assert json.loads(profile)['data']['email'] == 'admin@edupulse.invalid'
request('/api/v1/dashboard', headers=headers, expected=403)

# The non-network operator CLI must revoke existing sessions and replace the
# password without disabling MFA unless its reset flag is explicitly given.
new_password = os.environ['SMOKE_RECOVERED_PASSWORD']
subprocess.run(
    ['docker', 'compose', '--env-file', 'deploy/.env', '-f', 'deploy/compose.production.yml',
     'exec', '-T', 'api', 'node', 'scripts/recover-admin.cjs',
     'admin@edupulse.invalid', '--confirm-recovery'],
    input=new_password + '\n', text=True, check=True,
)
request('/api/v1/auth/profile', headers=headers, expected=401)
request('/api/v1/auth/login', method='POST', body=auth, headers={'Origin': base}, expected=401)
body, _ = request('/api/v1/auth/login', method='POST',
                  body={'email': auth['email'], 'password': new_password}, headers={'Origin': base})
new_data = json.loads(body)['data']
assert new_data['user'].get('mfaRequired') is True, 'Recovery may not bypass required enrollment'
headers = {'Origin': base, 'Authorization': 'Bearer ' + new_data['accessToken']}
request('/api/v1/auth/logout', method='POST', body={}, headers=headers)
request('/api/v1/auth/profile', headers=headers, expected=401)
print('Production smoke passed: verified TLS, SPA routing, liveness, auth cookie flags, origin check, MFA enrollment gate, recovery and revocation.')

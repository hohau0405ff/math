import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractAuthError,
  loginTargets,
  normalizeEduUser,
} from '../../server/lib/edushare.js';

test('auth targets fall back to the local EduShare only for the default cloud URL', () => {
  const previous = process.env.EDUSHARE_AUTH_URL;
  delete process.env.EDUSHARE_AUTH_URL;
  try {
    const targets = loginTargets();
    assert.equal(targets[0], 'https://edushare.vn-ai.cloud/api/login');
    assert.equal(targets[1], 'http://127.0.0.1:5500/api/login');
    process.env.EDUSHARE_AUTH_URL = 'http://mock.local/api/login';
    assert.deepEqual(loginTargets(), ['http://mock.local/api/login']);
  } finally {
    if (previous === undefined) delete process.env.EDUSHARE_AUTH_URL;
    else process.env.EDUSHARE_AUTH_URL = previous;
  }
});

test('maps an EduShare user and prefers detail over a generic error', () => {
  const user = normalizeEduUser({
    status: 'success',
    user: {
      id: 'usr_951842abcdef1234',
      email: 'User@Gmail.com',
      name: 'Hồ Trần Trung Hậu',
      role: 'user',
      isSystemAdmin: false,
      roleTitle: 'Thành viên học tập',
      subInfo: 'Lớp 12A1',
      avatar: 'https://example.com/a.png',
    },
  });
  assert.equal(user.email, 'user@gmail.com');
  assert.equal(user.subInfo, 'Lớp 12A1');
  assert.equal(extractAuthError({ detail: 'Sai mật khẩu', message: 'khác' }), 'Sai mật khẩu');
  assert.equal(normalizeEduUser({ user: { id: 'bad id', email: 'a@b.c' } }), null);
});

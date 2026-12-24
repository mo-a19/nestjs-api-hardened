import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { readdirSync } from 'fs';
import * as request from 'supertest';
import { AppModule } from '@/app.module';
import { PrismaService } from '@/database/prisma.service';
import { setupApp } from '@/setup';

const PASSWORD = 'Correct-horse-1';
const PNG = Buffer.from('89504e470d0a1a0a0000', 'hex');

let app: INestApplication;
let prisma: PrismaService;
let count = 0;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = module.createNestApplication({ logger: false });
  setupApp(app);
  await app.init();
  prisma = app.get(PrismaService);
});
afterAll(() => app.close());

type Method = 'get' | 'post' | 'patch' | 'delete';
/** Every call comes from its own address, so the rate limit stays out of the way. */
function call(method: Method, path: string, token?: string, ip?: string) {
  const req = request(app.getHttpServer())
    [method](`/api/v1${path}`)
    .set('x-forwarded-for', ip ?? `10.0.${++count >> 8}.${count & 255}`);
  return token ? req.set('authorization', `Bearer ${token}`) : req;
}

const cookieOf = (res: request.Response) =>
  (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

function person() {
  const name = `user${++count}`;
  return {
    email: `${name}@example.com`,
    username: name,
    password: PASSWORD,
    firstName: 'Zoë',
    lastName: '李',
  };
}

async function signUp(role?: 'ADMIN') {
  const dto = person();
  const res = await call('post', '/auth/register').send(dto).expect(201);
  const { accessToken, user } = res.body.data;
  if (role)
    await prisma.user.update({ where: { id: user.id }, data: { role } });
  return {
    ...dto,
    id: user.id as string,
    token: accessToken as string,
    cookie: cookieOf(res),
  };
}
const refresh = (cookie: string) =>
  call('post', '/auth/refresh').set('cookie', cookie);

describe('sign in', () => {
  it('gives an account without secret fields', async () => {
    const ann = await signUp();
    const me = await call('get', '/auth/me', ann.token).expect(200);
    expect(me.body.data.username).toBe(ann.username);
    expect(JSON.stringify(me.body)).not.toMatch(/password|hash/i);
  });

  it('treats Ann@ and ann@ as the same person', async () => {
    const ann = await signUp();
    const again = { ...person(), email: ann.email.toUpperCase() };
    await call('post', '/auth/register').send(again).expect(409);
    await call('post', '/auth/login')
      .send({ username: ann.email.toUpperCase(), password: PASSWORD })
      .expect(200);
  });

  it('lets only one of two people take a name at the same moment', async () => {
    const dto = person();
    const results = await Promise.all([
      call('post', '/auth/register').send(dto),
      call('post', '/auth/register').send(dto),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('gives the same answer for a wrong password and an unknown name', async () => {
    const ann = await signUp();
    const wrong = await call('post', '/auth/login').send({
      username: ann.username,
      password: 'x',
    });
    const unknown = await call('post', '/auth/login').send({
      username: 'nobody',
      password: 'x',
    });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body.error).toEqual(unknown.body.error);
  });

  it('refuses a password that bcrypt would cut, and extra fields', async () => {
    const long = { ...person(), password: `Aa1-${'x'.repeat(80)}` };
    await call('post', '/auth/register').send(long).expect(400);
    await call('post', '/auth/register')
      .send({ ...person(), role: 'ADMIN' })
      .expect(400);
  });

  it('slows down password guessing', async () => {
    const tries: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await call('post', '/auth/login', undefined, '10.9.9.9').send(
        { username: 'a', password: 'b' },
      );
      tries.push(res.status);
    }
    expect(tries).toEqual([401, 401, 401, 401, 401, 429]);
  });
});

describe('sessions', () => {
  it('uses every refresh token once', async () => {
    const ann = await signUp();
    const next = cookieOf(await refresh(ann.cookie).expect(200));
    expect(next).not.toBe(ann.cookie);
    await refresh(ann.cookie).expect(401);
    await refresh(next).expect(200);
  });

  it('ends the session when an old token comes back later', async () => {
    const ann = await signUp();
    const next = cookieOf(await refresh(ann.cookie).expect(200));
    await prisma.session.updateMany({
      where: { userId: ann.id },
      data: { rotatedAt: new Date(Date.now() - 60_000) },
    });
    await refresh(ann.cookie).expect(401);
    await refresh(next).expect(401);
    await call('get', '/auth/me', ann.token).expect(401);
  });

  it('gives one new token when two tabs refresh together', async () => {
    const ann = await signUp();
    const results = await Promise.all([
      refresh(ann.cookie),
      refresh(ann.cookie),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    await call('get', '/auth/me', ann.token).expect(200);
  });

  it('signs out one device and leaves the other', async () => {
    const ann = await signUp();
    const phone = await call('post', '/auth/login')
      .send({ username: ann.username, password: PASSWORD })
      .expect(200);
    await call('post', '/auth/logout').set('cookie', ann.cookie).expect(200);
    await call('get', '/auth/me', ann.token).expect(401);
    await refresh(ann.cookie).expect(401);
    await call('get', '/auth/me', phone.body.data.accessToken).expect(200);
  });

  it('a new password signs out the other devices', async () => {
    const ann = await signUp();
    const phone = await call('post', '/auth/login').send({
      username: ann.username,
      password: PASSWORD,
    });
    const change = (currentPassword: string) =>
      call('post', '/auth/change-password', ann.token).send({
        currentPassword,
        newPassword: 'Another-horse-2',
      });
    await change('wrong').expect(400);
    await change(PASSWORD).expect(200);
    await call('get', '/auth/me', ann.token).expect(200);
    await call('get', '/auth/me', phone.body.data.accessToken).expect(401);
    await call('post', '/auth/login')
      .send({ username: ann.username, password: PASSWORD })
      .expect(401);
  });
});

describe('admins', () => {
  it('are the only ones who see users', async () => {
    const ann = await signUp();
    for (const path of ['/users', '/users/cursor', `/users/${ann.id}`]) {
      await call('get', path, ann.token).expect(403);
      await call('get', path).expect(401);
    }
    await call('patch', `/users/${ann.id}`, ann.token)
      .send({ role: 'ADMIN' })
      .expect(403);
  });

  it('can block and remove people, who are out at once', async () => {
    const boss = await signUp('ADMIN');
    const ann = await signUp();
    await call('patch', `/users/${ann.id}`, boss.token)
      .send({ isActive: false })
      .expect(200);
    await call('get', '/auth/me', ann.token).expect(401);
    await call('patch', `/users/${ann.id}`, boss.token)
      .send({ isActive: true })
      .expect(200);
    await call('delete', `/users/${ann.id}`, boss.token).expect(200);
    await call('post', '/auth/login')
      .send({ username: ann.username, password: PASSWORD })
      .expect(401);
    await call('get', `/users/${ann.id}`, boss.token).expect(404);
  });

  it('cannot remove the last admin', async () => {
    await prisma.user.updateMany({ data: { role: 'CUSTOMER' } });
    const boss = await signUp('ADMIN');
    await call('patch', `/users/${boss.id}`, boss.token)
      .send({ role: 'CUSTOMER' })
      .expect(409);
    await call('delete', `/users/${boss.id}`, boss.token).expect(409);
    await call('get', '/users', boss.token).expect(200);
  });

  it('walk through all pages forward and back without losing a person', async () => {
    const boss = await signUp('ADMIN');
    const all = (
      await prisma.user.findMany({
        where: { deletedAt: null },
        orderBy: { id: 'asc' },
      })
    ).map((u) => u.id);
    const get = async (query: string) =>
      (
        await call('get', `/users/cursor?limit=3${query}`, boss.token).expect(
          200,
        )
      ).body;
    const ids = (body: any) => body.data.map((u: any) => u.id);

    const pages: string[][] = [];
    let page = await get('');
    pages.push(ids(page));
    while (page.meta.cursorPagination.hasNext) {
      page = await get(`&cursor=${page.meta.cursorPagination.nextCursor}`);
      pages.push(ids(page));
    }
    expect(pages.flat()).toEqual(all);

    for (let i = pages.length - 2; i >= 0; i--) {
      page = await get(`&prevCursor=${page.meta.cursorPagination.prevCursor}`);
      expect(ids(page)).toEqual(pages[i]);
      expect(page.meta.cursorPagination.hasNext).toBe(true);
    }
    expect(page.meta.cursorPagination.hasPrev).toBe(false);
  });

  it('get a clear answer for a broken cursor or id', async () => {
    const boss = await signUp('ADMIN');
    for (const path of [
      '/users/cursor?cursor=abc',
      '/users/abc',
      '/users?limit=1000',
      '/users?page=x',
    ]) {
      await call('get', path, boss.token).expect(400);
    }
  });
});

describe('files', () => {
  const upload = (token: string, data: Buffer, name = 'cat.png') =>
    call('post', '/files', token).attach('files', data, {
      filename: name,
      contentType: 'image/png',
    });

  it('belong to one person', async () => {
    const ann = await signUp();
    const bob = await signUp();
    const [file] = (await upload(ann.token, PNG, 'Übung.png').expect(201)).body
      .data;
    expect(file).toMatchObject({
      name: 'Übung.png',
      mimetype: 'image/png',
      size: PNG.length,
    });

    await call('get', `/files/${file.id}/content`, bob.token).expect(404);
    await call('delete', `/files/${file.id}`, bob.token).expect(404);
    expect((await call('get', '/files', bob.token)).body.data).toEqual([]);

    const mine = await call(
      'get',
      `/files/${file.id}/content`,
      ann.token,
    ).expect(200);
    expect(mine.body).toEqual(PNG);
    expect(mine.headers['content-disposition']).toContain('attachment');

    await call('delete', `/files/${file.id}`, ann.token).expect(200);
    await call('get', `/files/${file.id}/content`, ann.token).expect(404);
    expect(readdirSync(`${process.env.LOCAL_STORAGE_PATH}/${ann.id}`)).toEqual(
      [],
    );
  });

  it('are checked by content, size and number', async () => {
    const ann = await signUp();
    await upload(ann.token, Buffer.from('<script>alert(1)</script>')).expect(
      400,
    );
    await upload(
      ann.token,
      Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]),
    ).expect(413);
    await call('post', '/files', ann.token).expect(400);
    // One bad file: the good one is not saved either
    await upload(ann.token, PNG)
      .attach('files', Buffer.from('bad'), 'bad.png')
      .expect(400);
    expect(
      (await call('get', '/files', ann.token)).body.meta.pagination.total,
    ).toBe(0);
  });
});

describe('answers', () => {
  it('health looks at the database', async () => {
    const res = await call('get', '/health').expect(200);
    expect(res.body.data).toEqual({ status: 'ok' });
  });

  it('broken JSON is a mistake of the sender, not of the server', async () => {
    const res = await call('post', '/auth/login')
      .set('content-type', 'application/json')
      .send('{oops');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('a very large request gets 413', async () => {
    await call('post', '/auth/login')
      .send({ username: 'x'.repeat(200_000), password: 'x' })
      .expect(413);
  });

  it('one id in the header and in the answer', async () => {
    const res = await call('get', '/health').set('x-request-id', '<bad>');
    expect(res.body.meta.requestId).toBe(res.headers['x-request-id']);
    expect(res.headers['x-request-id']).not.toContain('bad');
  });
});

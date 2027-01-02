import { Helpers, Hero } from '@stag-org/hero-testing';
import { createPromise } from '@stag-org/commons/lib/utils';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';

let koaServer: Helpers.ITestKoaServer;
beforeAll(async () => {
  koaServer = await Helpers.runKoaServer();
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

function trackUploadDirs(): () => Promise<string[]> {
  const mkdtemp = vi.spyOn(Fs.promises, 'mkdtemp');
  Helpers.onClose(() => mkdtemp.mockRestore());
  return () =>
    Promise.all(
      mkdtemp.mock.calls
        .map((args, i) => ({ prefix: String(args[0]), dir: mkdtemp.mock.results[i].value }))
        .filter(x => Path.basename(x.prefix) === 'hero-upload')
        .map(x => x.dir as Promise<string>),
    );
}

describe('Filechooser tests', () => {
  it('can upload a file', async () => {
    const didSubmit = createPromise<{ originalname: string; mimetype: string }>();
    koaServer.post('/upload', koaServer.upload.single('file'), ctx => {
      ctx.body = 'Ok';
      didSubmit.resolve(ctx.file);
    });
    koaServer.get('/get-upload', ctx => {
      ctx.body = `<html>
<body>
<h1>Upload form</h1>
<form name="upload" action="/upload" method="post" enctype="multipart/form-data">
  <input type="file" name="file" id="files"  />
  <input type="submit" name="Go" id="submitter">
</body>
</html>`;
    });

    const hero = new Hero();
    Helpers.needsClosing.push(hero);

    await hero.goto(`${koaServer.baseUrl}/get-upload`);
    await hero.waitForPaintingStable();
    const input = await hero.document.querySelector('#files');
    await hero.click(input);
    const chooser = await hero.waitForFileChooser();
    const buffer = await Fs.promises.readFile(`${__dirname}/html/test.js`);
    await chooser.chooseFiles({ data: buffer, name: 'test.js' });

    await expect(input.files.length).resolves.toBe(1);
    const body = await input.files.item(0).text();
    const actualText = await Fs.promises.readFile(`${__dirname}/html/test.js`, 'utf8');

    expect(body).toBe(actualText);
    await expect(input.files.item(0).type).resolves.toBe('text/javascript');

    await hero.click(hero.document.querySelector('#submitter'));
    const uploaded = await didSubmit.promise;
    expect(uploaded).toBeTruthy();
    expect(uploaded.originalname).toBe('test.js');
    expect(uploaded.mimetype).toBe('text/javascript');
  });

  it('can trigger file upload when a user profile is set', async () => {
    koaServer.get('/get-upload-profile', ctx => {
      ctx.body = `<html>
<body>
<h1>Upload form</h1>
<form name="upload" action="/upload" method="post" enctype="multipart/form-data">
  <input type="file" name="file" id="files"  />
  <input type="submit" name="Go" id="submitter">
</body>
</html>`;
    });

    const hero = new Hero({
      userProfile: {
        cookies: [],
        storage: {
          // reserved .test names (RFC 2606): the proxy can't reach a real site while it installs the profile (#119)
          'https://domain1.test': {
            indexedDB: [],
            localStorage: [],
            sessionStorage: [['2', '1']],
          },
          'https://domain2.test': {
            indexedDB: [],
            localStorage: [],
            sessionStorage: [['1', '2']],
          },
        },
      },
    });
    Helpers.needsClosing.push(hero);

    await hero.goto(`${koaServer.baseUrl}/get-upload-profile`);
    await hero.waitForPaintingStable();
    const input = await hero.document.querySelector('#files');
    await hero.click(input);
    const chooser = await hero.waitForFileChooser();
    expect(chooser).toBeTruthy();
  });

  it('can upload multiple files', async () => {
    const didSubmit = createPromise<{ originalname: string; mimetype: string }[]>();
    koaServer.post('/upload-multi', koaServer.upload.array('sourcefiles'), ctx => {
      ctx.body = 'Ok';
      didSubmit.resolve(Array.isArray(ctx.files) ? ctx.files : []);
    });
    koaServer.get('/get-upload-multi', ctx => {
      ctx.body = `<html>
<body>
<h1>Upload form</h1>
<form name="upload" action="/upload-multi" method="post" enctype="multipart/form-data">
  <input type="file" name="sourcefiles" id="sourcefiles" multiple="multiple"  />
  <input type="submit" >
</body>
</html>`;
    });

    const hero = new Hero();
    Helpers.needsClosing.push(hero);

    const file1 = await Fs.promises.readFile(`${__dirname}/filechooser.test.js`);
    const file2 = await Fs.promises.readFile(`${__dirname}/filechooser.test.js.map`);

    await hero.goto(`${koaServer.baseUrl}/get-upload-multi`);
    await hero.waitForPaintingStable();
    const input = await hero.document.querySelector('#sourcefiles');
    await hero.click(input);
    const chooser = await hero.waitForFileChooser();
    await chooser.chooseFiles(
      { data: file1, name: 'filechooser.test.js' },
      { data: file2, name: 'filechooser.test.js.map' },
    );

    await expect(input.files.length).resolves.toBe(2);
    const body = await input.files.item(0).arrayBuffer();

    expect(body).toBeInstanceOf(ArrayBuffer);
    expect(Buffer.from(body)).toStrictEqual(file1);
    await expect(input.files.item(0).type).resolves.toBe('text/javascript');

    await hero.click(hero.document.querySelector('input[type=submit]'));
    const files = await didSubmit.promise;
    expect(files).toHaveLength(2);
    expect(files[0].originalname).toBe('filechooser.test.js');
    expect(files[0].mimetype).toBe('text/javascript');
  });

  it('keeps uploaded file names inside the temp directory', async () => {
    koaServer.get('/get-upload-names', ctx => {
      ctx.body = `<html><body><input type="file" id="files" /></body></html>`;
    });
    const name = `hero-upload-name-${process.pid}-${Date.now()}`;
    const outside = await Fs.promises.mkdtemp(Path.join(Os.tmpdir(), 'hero-outside-'));
    Helpers.onClose(async () => {
      await Fs.promises.rm(outside, { recursive: true, force: true });
      await Fs.promises.rm(Path.join(Os.tmpdir(), name), { force: true });
    });
    const uploadDirs = trackUploadDirs();

    const hero = new Hero();
    Helpers.needsClosing.push(hero);
    await hero.goto(`${koaServer.baseUrl}/get-upload-names`);
    await hero.waitForPaintingStable();
    const input = await hero.document.querySelector('#files');

    for (const fileName of [`../${name}`, Path.join(outside, name), `nested/dir/${name}`]) {
      await hero.click(input);
      const chooser = await hero.waitForFileChooser();
      await chooser.chooseFiles({ data: Buffer.from('upload'), name: fileName });
      expect(Fs.existsSync(Path.join(Os.tmpdir(), name))).toBe(false);
      expect(Fs.readdirSync(outside)).toHaveLength(0);
      await expect(input.files.item(0).name).resolves.toBe(name);
      await expect(input.files.item(0).text()).resolves.toBe('upload');
    }
    const dirs = await uploadDirs();
    expect(dirs).toHaveLength(3);
    for (const dir of dirs) {
      expect(Fs.readdirSync(dir)).toEqual([name]);
    }

    for (const fileName of ['..', '.', '']) {
      await hero.click(input);
      const chooser = await hero.waitForFileChooser();
      await expect(
        chooser.chooseFiles({ data: Buffer.from('upload'), name: fileName }),
      ).rejects.toThrow('Invalid file name');
    }
  });

  it('removes uploaded files when the session closes', async () => {
    koaServer.get('/get-upload-cleanup', ctx => {
      ctx.body = `<html><body><input type="file" id="files" /></body></html>`;
    });
    const uploadDirs = trackUploadDirs();

    const hero = new Hero();
    Helpers.needsClosing.push(hero);
    await hero.goto(`${koaServer.baseUrl}/get-upload-cleanup`);
    await hero.waitForPaintingStable();
    const input = await hero.document.querySelector('#files');

    await hero.click(input);
    let chooser = await hero.waitForFileChooser();
    await chooser.chooseFiles({ data: Buffer.from('upload'), name: 'test.txt' });
    await hero.click(input);
    chooser = await hero.waitForFileChooser();
    await expect(chooser.chooseFiles({ data: Buffer.from('upload'), name: '..' })).rejects.toThrow(
      'Invalid file name',
    );

    const dirs = await uploadDirs();
    expect(dirs).toHaveLength(2);
    expect(dirs.filter(x => Fs.existsSync(x))).toEqual(dirs);

    await hero.close();
    for (let i = 0; i < 50 && dirs.some(x => Fs.existsSync(x)); i += 1) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(dirs.filter(x => Fs.existsSync(x))).toEqual([]);
  });
});
